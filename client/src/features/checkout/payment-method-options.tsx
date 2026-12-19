import { type JSX } from 'react';

import type { PaymentMethod } from '@kicks/shared';

import { cn } from '@/lib/utils';

interface PaymentOption {
  value: PaymentMethod;
  title: string;
  note: string;
}

const OPTIONS: PaymentOption[] = [
  {
    value: 'flutterwave',
    title: 'Pay online with Flutterwave',
    note: "You'll pay securely on Flutterwave. Your bank statement may show our registered business name, Damsotech Technology.",
  },
  {
    value: 'cod',
    title: 'Cash on delivery',
    note: 'Pay in cash when your order arrives.',
  },
];

/** Shown on the Flutterwave card when it can't be used for this order. */
const ZERO_TOTAL_NOTE = 'Not available for a ₦0 order. Choose cash on delivery.';

interface PaymentMethodOptionsProps {
  value: PaymentMethod;
  disabled: boolean;
  /** True when the order total is ₦0: Flutterwave can't charge it. */
  flutterwaveDisabled?: boolean;
  onChange: (method: PaymentMethod) => void;
}

/** Two radio cards with native radios; the chosen card gets an Ink border. */
export function PaymentMethodOptions({
  value,
  disabled,
  flutterwaveDisabled = false,
  onChange,
}: PaymentMethodOptionsProps): JSX.Element {
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-5 text-xl font-semibold text-ink">Payment</legend>
      {OPTIONS.map((option) => {
        const id = `payment-${option.value}`;
        const checked = value === option.value;
        const unavailable = option.value === 'flutterwave' && flutterwaveDisabled;
        const isDisabled = disabled || unavailable;
        return (
          <label
            key={option.value}
            htmlFor={id}
            className={cn(
              'flex cursor-pointer gap-3 rounded border p-4 transition-colors',
              checked ? 'border-ink' : 'border-border',
              !checked && !isDisabled && 'hover:border-slate',
              isDisabled && 'cursor-not-allowed opacity-60',
            )}
          >
            <input
              id={id}
              type="radio"
              name="paymentMethod"
              value={option.value}
              checked={checked}
              disabled={isDisabled}
              aria-describedby={`${id}-note`}
              onChange={() => {
                onChange(option.value);
              }}
              className="mt-0.5 size-5 shrink-0 accent-ink focus-ring"
            />
            <span className="flex flex-col gap-1">
              <span className="text-base font-semibold text-ink">{option.title}</span>
              <span id={`${id}-note`} className="text-sm text-slate">
                {unavailable ? ZERO_TOTAL_NOTE : option.note}
              </span>
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}
