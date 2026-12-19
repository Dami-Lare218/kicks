import { Plus, X } from 'lucide-react';
import { useEffect, useState, type ChangeEvent, type JSX } from 'react';

import { MAX_PRODUCT_VARIANTS, type AdminHeldSize } from '@kicks/shared';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { pairsLabel } from '@/features/orders/order-labels';
import { cn } from '@/lib/utils';

import { newVariantRow, type ProductFormErrors, type VariantRowValue } from './product-form-values';

/** The usual adult range, added in one go. */
const COMMON_SIZES = [39, 40, 41, 42, 43, 44, 45];

const ROW_COLUMNS = 'grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2.5rem] gap-3';

const NUMBER_INPUT =
  'h-11 px-3 text-base text-ink tabular-nums focus-ring aria-invalid:border-destructive md:text-base';

interface VariantRowsProps {
  rows: VariantRowValue[];
  /** Pairs held by checkouts in progress (edit only). */
  heldBySize: AdminHeldSize[];
  errors: ProductFormErrors;
  disabled: boolean;
  onChange: (update: (rows: VariantRowValue[]) => VariantRowValue[]) => void;
}

/**
 * One row per EU size with its pairs in stock. Stock is what can still be
 * bought; pairs on hold belong to checkouts in progress and are shown, never
 * edited. Errors from the shared schema arrive as `variants.N.size` / `.stock`.
 */
export function VariantRows({
  rows,
  heldBySize,
  errors,
  disabled,
  onChange,
}: VariantRowsProps): JSX.Element {
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const isFull = rows.length >= MAX_PRODUCT_VARIANTS;
  const listedSizes = new Set(rows.map((row) => Number(row.size.trim())));
  const missingCommon = COMMON_SIZES.filter((size) => !listedSizes.has(size));
  const heldFor = new Map(heldBySize.map((hold) => [hold.size, hold.held]));
  const listError = errors.variants;

  // A row added with "Add size" gets the keyboard focus, so typing can start at once.
  useEffect(() => {
    if (focusKey) {
      document.getElementById(`${focusKey}-size`)?.focus();
    }
  }, [focusKey]);

  function setRow(key: string, field: 'size' | 'stock', value: string): void {
    onChange((current) =>
      current.map((row) => (row.key === key ? { ...row, [field]: value } : row)),
    );
  }

  function removeRow(key: string): void {
    onChange((current) => current.filter((row) => row.key !== key));
  }

  function addRow(): void {
    const row = newVariantRow();
    onChange((current) => [...current, row]);
    setFocusKey(row.key);
  }

  function addCommonSizes(): void {
    onChange((current) => {
      const present = new Set(current.map((row) => Number(row.size.trim())));
      const room = MAX_PRODUCT_VARIANTS - current.length;
      const added = COMMON_SIZES.filter((size) => !present.has(size))
        .slice(0, Math.max(room, 0))
        .map((size) => newVariantRow(String(size)));
      return [...current, ...added];
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {rows.length > 0 ? (
        <div className="flex flex-col gap-3">
          <div aria-hidden="true" className={cn(ROW_COLUMNS, 'text-sm text-slate')}>
            <span>EU size</span>
            <span>Pairs in stock</span>
            <span />
          </div>
          <ul className="flex flex-col gap-3">
            {rows.map((row, index) => {
              const sizeError = errors[`variants.${String(index)}.size`];
              const stockError = errors[`variants.${String(index)}.stock`];
              const held = heldFor.get(Number(row.size.trim()));
              const sizeLabel = row.size.trim()
                ? `EU ${row.size.trim()}`
                : `row ${String(index + 1)}`;
              const messageId = `${row.key}-messages`;
              const hasMessages = Boolean(sizeError ?? stockError ?? held);

              return (
                <li key={row.key} className="flex flex-col gap-1.5">
                  <div className={ROW_COLUMNS}>
                    <div>
                      <Label htmlFor={`${row.key}-size`} className="sr-only">
                        EU size, {sizeLabel}
                      </Label>
                      <Input
                        id={`${row.key}-size`}
                        inputMode="numeric"
                        autoComplete="off"
                        value={row.size}
                        disabled={disabled}
                        aria-invalid={sizeError ? true : undefined}
                        aria-describedby={hasMessages ? messageId : undefined}
                        onChange={(event: ChangeEvent<HTMLInputElement>) => {
                          setRow(row.key, 'size', event.target.value);
                        }}
                        className={NUMBER_INPUT}
                      />
                    </div>
                    <div>
                      <Label htmlFor={`${row.key}-stock`} className="sr-only">
                        Pairs in stock, {sizeLabel}
                      </Label>
                      <Input
                        id={`${row.key}-stock`}
                        inputMode="numeric"
                        autoComplete="off"
                        value={row.stock}
                        disabled={disabled}
                        aria-invalid={stockError ? true : undefined}
                        aria-describedby={hasMessages ? messageId : undefined}
                        onChange={(event: ChangeEvent<HTMLInputElement>) => {
                          setRow(row.key, 'stock', event.target.value);
                        }}
                        className={NUMBER_INPUT}
                      />
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      disabled={disabled}
                      onClick={() => {
                        removeRow(row.key);
                      }}
                      aria-label={`Remove ${sizeLabel}`}
                      className="size-11 p-0 text-ink focus-ring"
                    >
                      <X aria-hidden="true" className="size-5" />
                    </Button>
                  </div>
                  {hasMessages ? (
                    <div id={messageId} className="flex flex-col gap-1 text-sm">
                      {held ? (
                        <p className="text-slate">{pairsLabel(held)} on hold for checkouts</p>
                      ) : null}
                      {sizeError ? <p className="text-destructive">{sizeError}</p> : null}
                      {stockError ? <p className="text-destructive">{stockError}</p> : null}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        <p className="text-base text-slate">No sizes yet. Add each EU size you stock.</p>
      )}

      {listError ? (
        <p role="alert" className="text-sm text-destructive">
          {listError}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-3">
        <Button
          type="button"
          variant="outline"
          size="lg"
          disabled={disabled || isFull}
          onClick={addRow}
          className="h-11 gap-2 px-4 text-base focus-ring"
        >
          <Plus aria-hidden="true" className="size-4" />
          Add size
        </Button>
        <Button
          type="button"
          variant="outline"
          size="lg"
          disabled={disabled || isFull || missingCommon.length === 0}
          onClick={addCommonSizes}
          className="h-11 px-4 text-base focus-ring"
        >
          Add EU 39–45
        </Button>
      </div>
      {isFull ? (
        <p className="text-sm text-slate">A product can have up to {MAX_PRODUCT_VARIANTS} sizes.</p>
      ) : null}
    </div>
  );
}
