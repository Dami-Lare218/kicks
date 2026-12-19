import { type JSX } from 'react';
import { Link, Navigate } from 'react-router';

import type { Cart } from '@kicks/shared';

import { Button } from '@/components/ui/button';
import { useAuth } from '@/features/auth/use-auth';
import { useCart } from '@/features/cart/use-cart';
import { CheckoutSummary } from '@/features/checkout/checkout-summary';
import { PaymentMethodOptions } from '@/features/checkout/payment-method-options';
import { ShippingAddressForm } from '@/features/checkout/shipping-address-form';
import { usePlaceOrder } from '@/features/checkout/use-place-order';

const FORM_ID = 'checkout-form';
const PULSE = 'animate-pulse rounded bg-shelf motion-reduce:animate-none';

function CheckoutSkeleton(): JSX.Element {
  return (
    <div aria-hidden="true" className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_26rem] lg:gap-16">
      <div className="flex flex-col gap-5">
        {Array.from({ length: 5 }, (_, index) => (
          <div key={index} className={`h-11 ${PULSE}`} />
        ))}
      </div>
      <div className={`h-80 ${PULSE}`} />
    </div>
  );
}

/** A full-width message with one next step, for states where checkout can't continue. */
function CheckoutNotice({
  title,
  body,
  children,
}: {
  title: string;
  body: string;
  children: JSX.Element;
}): JSX.Element {
  return (
    <div className="flex flex-col items-start gap-4 border-t border-border pt-10">
      <h2 className="text-4xl text-ink">{title}</h2>
      <p className="max-w-md text-base text-slate">{body}</p>
      {children}
    </div>
  );
}

function CheckoutForm({ cart }: { cart: Cart }): JSX.Element {
  const {
    address,
    addressErrors,
    paymentMethod,
    formError,
    isSubmitting,
    setAddressField,
    setPaymentMethod,
    handleSubmit,
  } = usePlaceOrder({ onlinePaymentAvailable: cart.subtotal > 0 });

  const submitLabel = paymentMethod === 'flutterwave' ? 'Continue to payment' : 'Place order';

  return (
    <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_26rem] lg:gap-16">
      <form
        id={FORM_ID}
        noValidate
        aria-busy={isSubmitting}
        className="flex max-w-2xl flex-col gap-12"
        onSubmit={(event) => {
          void handleSubmit(event);
        }}
      >
        <ShippingAddressForm values={address} errors={addressErrors} onChange={setAddressField} />
        <PaymentMethodOptions
          value={paymentMethod}
          disabled={isSubmitting}
          flutterwaveDisabled={cart.subtotal === 0}
          onChange={setPaymentMethod}
        />
      </form>

      <div className="lg:sticky lg:top-8">
        <CheckoutSummary
          title="Your order"
          lines={cart.items.map((item) => ({
            key: `${item.productId}:${String(item.size)}`,
            name: item.product?.name ?? 'Unavailable shoe',
            imageUrl: item.product?.imageUrl,
            size: item.size,
            quantity: item.quantity,
            lineTotal: item.lineTotal,
          }))}
          subtotal={cart.subtotal}
          deliveryFee={0}
          total={cart.subtotal}
        >
          <div role="alert" aria-live="assertive" className="empty:hidden">
            {formError ? (
              <p className="text-sm font-medium text-destructive">
                {formError.message}{' '}
                {formError.orderId ? (
                  <Link
                    to={`/checkout/confirmation/${encodeURIComponent(formError.orderId)}`}
                    className="rounded text-ink underline underline-offset-4 focus-ring hover:no-underline"
                  >
                    View that order
                  </Link>
                ) : null}
              </p>
            ) : null}
          </div>
          <Button
            type="submit"
            form={FORM_ID}
            size="lg"
            disabled={isSubmitting}
            className="h-12 w-full text-base focus-ring"
          >
            {isSubmitting ? 'Placing your order…' : submitLabel}
          </Button>
          <p className="text-sm text-slate">
            {paymentMethod === 'flutterwave'
              ? "You'll finish paying on Flutterwave and come back here."
              : 'You pay the rider in cash when your order arrives.'}
          </p>
        </CheckoutSummary>
      </div>
    </div>
  );
}

/** `/checkout`: delivery address, payment choice and the order summary, for signed-in customers. */
export function CheckoutPage(): JSX.Element {
  const { status: authStatus } = useAuth();
  const { status, cart, retry, setOpen } = useCart();

  if (authStatus === 'anonymous') {
    return <Navigate to="/login" state={{ from: '/checkout' }} replace />;
  }

  const heldItem = cart?.items.find((item) => item.heldQuantity > 0);

  return (
    <section className="mx-auto max-w-7xl px-5 py-16 md:px-8 lg:py-24">
      <h1 className="mb-10 text-5xl leading-[0.95] text-ink lg:mb-12 lg:text-7xl">Checkout</h1>

      {authStatus === 'loading' || status === 'loading' || status === 'idle' ? (
        <CheckoutSkeleton />
      ) : null}

      {status === 'error' ? (
        <div role="alert">
          <CheckoutNotice
            title="We couldn't load your cart."
            body="Check your connection, then try again."
          >
            <Button variant="outline" size="lg" onClick={retry} className="focus-ring">
              Try again
            </Button>
          </CheckoutNotice>
        </div>
      ) : null}

      {status === 'ready' && cart && cart.items.length === 0 ? (
        <CheckoutNotice
          title="Your cart is empty"
          body="Pick a shoe and a size, then come back here to check out."
        >
          <Link
            to="/products"
            className="inline-flex h-12 items-center rounded bg-ink px-6 text-base font-medium text-paper focus-ring hover:bg-ink/85"
          >
            Shop shoes
          </Link>
        </CheckoutNotice>
      ) : null}

      {status === 'ready' && cart && cart.items.length > 0 && cart.hasIssues ? (
        <CheckoutNotice
          title="Your cart needs a change"
          body="Some items can't be bought as they are. Update or remove them, then check out."
        >
          <Button
            size="lg"
            onClick={() => {
              setOpen(true);
            }}
            className="h-12 px-6 text-base focus-ring"
          >
            Open your cart
          </Button>
        </CheckoutNotice>
      ) : null}

      {status === 'ready' && cart && cart.items.length > 0 && !cart.hasIssues ? (
        <>
          {heldItem?.heldOrderId ? (
            <p className="mb-10 max-w-2xl rounded border border-border p-4 text-base text-ink">
              An earlier order with these pairs is still waiting for payment. If you paid, check
              that order first. Placing a new order cancels it if it wasn't paid.{' '}
              <Link
                to={`/checkout/confirmation/${encodeURIComponent(heldItem.heldOrderId)}`}
                className="rounded font-medium underline underline-offset-4 focus-ring hover:no-underline"
              >
                Check that order
              </Link>
            </p>
          ) : null}
          <CheckoutForm cart={cart} />
        </>
      ) : null}
    </section>
  );
}
