import { type JSX } from 'react';

const PULSE = 'animate-pulse rounded bg-shelf motion-reduce:animate-none';

/** Placeholder rows in the shape of the product table while it loads. */
export function ProductTableSkeleton(): JSX.Element {
  return (
    <div aria-hidden="true" className="border-t border-border">
      {Array.from({ length: 5 }, (_, index) => (
        <div key={index} className="flex items-center gap-4 border-b border-border py-4 lg:px-3">
          <div className={`size-16 shrink-0 lg:size-12 ${PULSE}`} />
          <div className="flex flex-1 flex-col gap-2">
            <div className={`h-5 w-40 ${PULSE}`} />
            <div className={`h-4 w-28 ${PULSE}`} />
          </div>
          <div className={`hidden h-5 w-20 lg:block ${PULSE}`} />
          <div className={`hidden h-5 w-20 lg:block ${PULSE}`} />
          <div className={`h-7 w-20 ${PULSE}`} />
        </div>
      ))}
    </div>
  );
}
