import { type JSX } from 'react';

import type { ProductDetailSize } from '@kicks/shared';

import { cn } from '@/lib/utils';

interface SizePickerProps {
  sizes: ProductDetailSize[];
  selectedSize: number | null;
  onSelect: (size: number) => void;
  /** Id of the message that describes the current problem, e.g. "Choose a size first". */
  errorId?: string;
}

/**
 * EU size tiles as a radio group. Sold-out sizes are disabled and struck through;
 * sizes with only a few pairs left carry a Danfo marker and say so.
 */
export function SizePicker({
  sizes,
  selectedSize,
  onSelect,
  errorId,
}: SizePickerProps): JSX.Element {
  const hasLowStock = sizes.some((option) => option.inStock && option.lowStock);

  return (
    <fieldset aria-describedby={errorId} className="flex flex-col gap-3">
      <legend className="mb-3 text-sm font-semibold text-ink">Select EU size</legend>

      <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
        {sizes.map(({ size, inStock, lowStock }) => {
          const isSelected = size === selectedSize;
          const isLow = inStock && lowStock;
          return (
            <label
              key={size}
              className={cn(
                'relative flex h-12 items-center justify-center rounded border text-base font-medium tabular-nums transition-colors has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-danfo motion-reduce:transition-none',
                !inStock && 'cursor-not-allowed border-shelf bg-shelf text-slate line-through',
                inStock && !isSelected && 'cursor-pointer border-ink/25 text-ink hover:border-ink',
                isSelected && 'cursor-pointer border-ink bg-ink text-paper',
              )}
            >
              <input
                type="radio"
                name="size"
                value={size}
                checked={isSelected}
                disabled={!inStock}
                onChange={() => {
                  onSelect(size);
                }}
                className="sr-only"
              />
              <span aria-hidden="true">{size}</span>
              <span className="sr-only">
                {`EU ${size}`}
                {inStock ? '' : ', sold out'}
                {isLow ? ', only a few left' : ''}
              </span>
              {isLow ? (
                <span
                  aria-hidden="true"
                  className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-danfo"
                />
              ) : null}
            </label>
          );
        })}
      </div>

      {hasLowStock ? (
        <p className="flex items-center gap-2 text-sm text-slate" aria-hidden="true">
          <span className="size-1.5 rounded-full bg-danfo" />
          Only a few left
        </p>
      ) : null}
    </fieldset>
  );
}
