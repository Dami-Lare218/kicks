import { productSortSchema, type ProductSort } from '@kicks/shared';
import { ChevronDown } from 'lucide-react';
import { type ChangeEvent, type JSX } from 'react';

const SORT_LABELS: Record<ProductSort, string> = {
  newest: 'Newest',
  'price-asc': 'Price: low to high',
  'price-desc': 'Price: high to low',
};

interface SortSelectProps {
  value: ProductSort;
  onChange: (sort: ProductSort) => void;
}

/** A native select: accessible and comfortable on mobile without a new UI primitive. */
export function SortSelect({ value, onChange }: SortSelectProps): JSX.Element {
  function handleChange(event: ChangeEvent<HTMLSelectElement>): void {
    const parsed = productSortSchema.safeParse(event.target.value);
    if (parsed.success) {
      onChange(parsed.data);
    }
  }

  return (
    <div className="flex items-center gap-3">
      <label htmlFor="catalog-sort" className="shrink-0 text-sm text-slate">
        Sort by
      </label>
      <div className="relative">
        <select
          id="catalog-sort"
          value={value}
          onChange={handleChange}
          className="h-10 cursor-pointer appearance-none rounded border border-border bg-paper py-2 pr-9 pl-3 text-base font-medium text-ink focus-ring"
        >
          {productSortSchema.options.map((sort) => (
            <option key={sort} value={sort}>
              {SORT_LABELS[sort]}
            </option>
          ))}
        </select>
        <ChevronDown
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-slate"
        />
      </div>
    </div>
  );
}
