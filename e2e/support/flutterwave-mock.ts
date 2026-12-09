/**
 * A local stand-in for the Flutterwave v3 API, used only by the E2E suite
 * (docs/testing.md). Playwright starts it on FLUTTERWAVE_MOCK_PORT and the test
 * API reaches it through FLW_API_BASE_URL, so no request ever goes to Flutterwave.
 *
 * It serves what the Kicks server calls:
 * - `POST /v3/payments`: creates a hosted checkout link;
 * - `GET /v3/transactions/:id/verify` and `GET /v3/transactions/verify_by_reference`;
 * - `POST /v3/payments/link/disable`.
 *
 * And a fake hosted checkout page (`/pay/:txRef`) whose buttons pay or cancel,
 * then redirect back the way Flutterwave does (`status`, `tx_ref`, `transaction_id`).
 *
 * Tests set outcomes through `/__control/*`: record a transaction with any
 * status, amount and currency, and read what the server asked for (links
 * created and disabled). State lives in memory for one run.
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';

import { FLUTTERWAVE_MOCK_PORT, FLUTTERWAVE_MOCK_URL } from './test-env.ts';

interface Payment {
  txRef: string;
  amount: number;
  currency: string;
  redirectUrl: string;
  link: string;
  disabled: boolean;
}

interface Transaction {
  id: number;
  txRef: string;
  status: string;
  amount: number;
  currency: string;
}

const payments = new Map<string, Payment>();
/** The latest transaction recorded for each reference. */
const transactionsByRef = new Map<string, Transaction>();
const transactionsById = new Map<number, Transaction>();
/** Unique across runs, because kicks-test keeps transaction IDs between runs. */
let nextTransactionId = Date.now() * 10;

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

function notFound(res: ServerResponse): void {
  send(res, 404, { status: 'error', message: 'No transaction was found for this id', data: null });
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(chunk as Buffer);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  return text ? (JSON.parse(text) as Record<string, unknown>) : {};
}

/** Only dummy Test Mode keys are accepted, as a last guard against a real key. */
function isAuthorised(req: IncomingMessage): boolean {
  const header = req.headers.authorization ?? '';
  return header.startsWith('Bearer ') && header.includes('_TEST');
}

function recordTransaction(input: {
  txRef: string;
  status: string;
  amount?: number;
  currency?: string;
}): Transaction {
  const payment = payments.get(input.txRef);
  nextTransactionId += 1;
  const transaction: Transaction = {
    id: nextTransactionId,
    txRef: input.txRef,
    status: input.status,
    amount: input.amount ?? payment?.amount ?? 0,
    currency: input.currency ?? payment?.currency ?? 'NGN',
  };
  transactionsByRef.set(transaction.txRef, transaction);
  transactionsById.set(transaction.id, transaction);
  return transaction;
}

function verified(res: ServerResponse, transaction: Transaction | undefined): void {
  if (!transaction) {
    notFound(res);
    return;
  }
  send(res, 200, {
    status: 'success',
    message: 'Transaction fetched successfully',
    data: {
      id: transaction.id,
      tx_ref: transaction.txRef,
      status: transaction.status,
      amount: transaction.amount,
      currency: transaction.currency,
    },
  });
}

function redirectBack(res: ServerResponse, payment: Payment, params: Record<string, string>): void {
  const target = new URL(payment.redirectUrl);
  for (const [key, value] of Object.entries(params)) {
    target.searchParams.set(key, value);
  }
  res.writeHead(302, { Location: target.toString() });
  res.end();
}

function hostedPage(res: ServerResponse, payment: Payment): void {
  const ref = encodeURIComponent(payment.txRef);
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Mock Flutterwave checkout</title></head>
<body>
  <main>
    <h1>Mock Flutterwave checkout</h1>
    <p>Reference ${payment.txRef}: ${payment.currency} ${String(payment.amount)}</p>
    ${payment.disabled ? '<p>This payment link is disabled.</p>' : `<a href="/pay/${ref}/complete?result=successful">Pay now</a>`}
    <a href="/pay/${ref}/complete?result=cancelled">Cancel payment</a>
  </main>
</body></html>`);
}

async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url ?? '/', FLUTTERWAVE_MOCK_URL);
  const path = url.pathname;
  const method = req.method ?? 'GET';

  if (method === 'GET' && path === '/__control/health') {
    send(res, 200, { ok: true });
    return;
  }

  // --- Test controls -------------------------------------------------------
  if (method === 'POST' && path === '/__control/transactions') {
    const body = await readJson(req);
    const transaction = recordTransaction({
      txRef: String(body.txRef),
      status: String(body.status),
      ...(typeof body.amount === 'number' ? { amount: body.amount } : {}),
      ...(typeof body.currency === 'string' ? { currency: body.currency } : {}),
    });
    send(res, 200, transaction);
    return;
  }
  const controlPayment = /^\/__control\/payments\/([^/]+)$/.exec(path);
  if (method === 'GET' && controlPayment?.[1]) {
    const payment = payments.get(decodeURIComponent(controlPayment[1]));
    send(res, payment ? 200 : 404, payment ?? { error: 'unknown payment' });
    return;
  }

  // --- Hosted checkout page -----------------------------------------------
  const pay = /^\/pay\/([^/]+)(\/complete)?$/.exec(path);
  if (method === 'GET' && pay?.[1]) {
    const payment = payments.get(decodeURIComponent(pay[1]));
    if (!payment) {
      res.writeHead(404);
      res.end('Unknown payment');
      return;
    }
    if (!pay[2]) {
      hostedPage(res, payment);
      return;
    }
    if (url.searchParams.get('result') === 'successful' && !payment.disabled) {
      const transaction = recordTransaction({ txRef: payment.txRef, status: 'successful' });
      redirectBack(res, payment, {
        status: 'successful',
        tx_ref: payment.txRef,
        transaction_id: String(transaction.id),
      });
      return;
    }
    redirectBack(res, payment, { status: 'cancelled', tx_ref: payment.txRef });
    return;
  }

  // --- Flutterwave v3 API --------------------------------------------------
  if (path.startsWith('/v3/') && !isAuthorised(req)) {
    send(res, 401, { status: 'error', message: 'Invalid authorization key', data: null });
    return;
  }

  if (method === 'POST' && path === '/v3/payments') {
    const body = await readJson(req);
    const txRef = String(body.tx_ref);
    const payment: Payment = {
      txRef,
      amount: Number(body.amount),
      currency: String(body.currency),
      redirectUrl: String(body.redirect_url),
      link: `${FLUTTERWAVE_MOCK_URL}/pay/${encodeURIComponent(txRef)}`,
      disabled: false,
    };
    payments.set(txRef, payment);
    send(res, 200, { status: 'success', message: 'Hosted Link', data: { link: payment.link } });
    return;
  }

  if (method === 'POST' && path === '/v3/payments/link/disable') {
    const body = await readJson(req);
    const payment = [...payments.values()].find((candidate) => candidate.link === body.link);
    if (payment) {
      payment.disabled = true;
    }
    send(res, 200, { status: 'success', message: 'Link disabled', data: null });
    return;
  }

  if (method === 'GET' && path === '/v3/transactions/verify_by_reference') {
    verified(res, transactionsByRef.get(url.searchParams.get('tx_ref') ?? ''));
    return;
  }

  const verify = /^\/v3\/transactions\/(\d+)\/verify$/.exec(path);
  if (method === 'GET' && verify?.[1]) {
    verified(res, transactionsById.get(Number(verify[1])));
    return;
  }

  send(res, 404, { status: 'error', message: 'Not found', data: null });
}

createServer((req, res) => {
  handle(req, res).catch(() => {
    send(res, 500, { status: 'error', message: 'Mock failure', data: null });
  });
}).listen(FLUTTERWAVE_MOCK_PORT, 'localhost', () => {
  console.log(`[flutterwave-mock] listening on ${FLUTTERWAVE_MOCK_URL}`);
});
