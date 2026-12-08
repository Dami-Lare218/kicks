import { type JSX } from 'react';

const PULSE = 'animate-pulse rounded bg-shelf motion-reduce:animate-none';

/** Placeholder lines in the shape of the cart while it loads. */
export function CartDrawerSkeleton(): JSX.Element {
  return (
    <div aria-hidden="true" className="flex flex-col gap-5">
      {Array.from({ length: 3 }, (_, index) => (
        <div key={index} className="flex gap-4">
          <div className={`size-20 shrink-0 ${PULSE}`} />
          <div className="flex flex-1 flex-col gap-2">
            <div className={`h-4 w-3/4 ${PULSE}`} />
            <div className={`h-4 w-16 ${PULSE}`} />
            <div className={`mt-2 h-10 w-28 ${PULSE}`} />
          </div>
        </div>
      ))}
    </div>
  );
}
