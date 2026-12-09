import { Footprints } from 'lucide-react';
import { type JSX, type ReactNode } from 'react';

import { formatPrice } from '@/lib/format-price';

export interface SummaryLine {
  key: string;
  name: string;
  imageUrl?: string | undefined;
  size: number;
  quantity: number;
  lineTotal: number;
}

interface CheckoutSummaryProps {
  title: string;
  lines: SummaryLine[];
  subtotal: number;
  deliveryFee: number;
  total: number;
  /** For example the Place order button. */
  children?: ReactNode;
}

function pairsLabel(count: number): string {
  return count === 1 ? '1 pair' : `${String(count)} pairs`;
}

/** The lines and totals of an order, with prices from the server. */
export function CheckoutSummary({
  title,
  lines,
  subtotal,
  deliveryFee,
  total,
  children,
}: CheckoutSummaryProps): JSX.Element {
  const pairs = lines.reduce((sum, line) => sum + line.quantity, 0);

  return (
    <section
      aria-labelledby="summary-title"
      className="flex flex-col gap-5 rounded bg-shelf p-5 md:p-6"
    >
      <h2 id="summary-title" className="text-4xl leading-none text-ink">
        {title}
      </h2>
      <ul aria-label="Items" className="flex flex-col gap-4">
        {lines.map((line) => (
          <li key={line.key} className="flex gap-4">
            <div className="size-16 shrink-0 overflow-hidden rounded bg-paper">
              {line.imageUrl ? (
                <img
                  src={line.imageUrl}
                  alt=""
                  width={128}
                  height={128}
                  className="size-full object-cover"
                />
              ) : (
                <div className="flex size-full items-center justify-center text-slate/40">
                  <Footprints aria-hidden="true" className="size-6" strokeWidth={1.25} />
                </div>
              )}
            </div>
            <div className="flex min-w-0 flex-1 items-start justify-between gap-3">
              <div className="flex min-w-0 flex-col gap-0.5">
                <p className="truncate text-base font-semibold text-ink">{line.name}</p>
                <p className="text-sm text-slate tabular-nums">
                  EU {line.size}, {pairsLabel(line.quantity)}
                </p>
              </div>
              <p className="shrink-0 text-base font-semibold text-ink tabular-nums">
                {formatPrice(line.lineTotal)}
              </p>
            </div>
          </li>
        ))}
      </ul>

      <dl className="flex flex-col gap-2 border-t border-border pt-5 text-base">
        <div className="flex justify-between gap-3">
          <dt className="text-slate">Subtotal ({pairsLabel(pairs)})</dt>
          <dd className="text-ink tabular-nums">{formatPrice(subtotal)}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-slate">Delivery</dt>
          <dd className="text-ink">{deliveryFee === 0 ? 'Free' : formatPrice(deliveryFee)}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-3 border-t border-border pt-3">
          <dt className="font-semibold text-ink">Total</dt>
          <dd className="text-xl font-semibold text-ink tabular-nums">{formatPrice(total)}</dd>
        </div>
      </dl>

      {children}
    </section>
  );
}
