import { Minus, Plus } from 'lucide-react';
import { type JSX } from 'react';

interface QuantityStepperProps {
  quantity: number;
  /** Names the line in button labels, for example "Stride Runner 2, EU 42". */
  itemLabel: string;
  canDecrease: boolean;
  canIncrease: boolean;
  disabled: boolean;
  onChange: (quantity: number) => void;
}

const STEP_BUTTON =
  'inline-flex size-10 items-center justify-center rounded text-ink hover:bg-shelf focus-ring disabled:pointer-events-none disabled:text-slate/50';

/** A − / quantity / + control for one cart line. */
export function QuantityStepper({
  quantity,
  itemLabel,
  canDecrease,
  canIncrease,
  disabled,
  onChange,
}: QuantityStepperProps): JSX.Element {
  return (
    <div
      role="group"
      aria-label={`Quantity of ${itemLabel}`}
      className="inline-flex items-center rounded border border-border"
    >
      <button
        type="button"
        aria-label={`Decrease quantity of ${itemLabel}`}
        disabled={disabled || !canDecrease}
        onClick={() => {
          onChange(quantity - 1);
        }}
        className={STEP_BUTTON}
      >
        <Minus aria-hidden="true" className="size-4" />
      </button>
      <output aria-live="polite" className="w-8 text-center text-base font-semibold tabular-nums">
        {quantity}
      </output>
      <button
        type="button"
        aria-label={`Increase quantity of ${itemLabel}`}
        disabled={disabled || !canIncrease}
        onClick={() => {
          onChange(quantity + 1);
        }}
        className={STEP_BUTTON}
      >
        <Plus aria-hidden="true" className="size-4" />
      </button>
    </div>
  );
}
