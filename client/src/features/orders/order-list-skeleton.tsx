import { type JSX } from 'react';

const PULSE = 'animate-pulse rounded bg-shelf motion-reduce:animate-none';

/** Placeholder rows in the shape of the order list while it loads. */
export function OrderListSkeleton(): JSX.Element {
  return (
    <div aria-hidden="true" className="border-t border-border">
      {Array.from({ length: 4 }, (_, index) => (
        <div key={index} className="flex flex-col gap-2 border-b border-border py-5">
          <div className="flex justify-between gap-4">
            <div className={`h-5 w-36 ${PULSE}`} />
            <div className={`h-5 w-20 ${PULSE}`} />
          </div>
          <div className={`h-4 w-48 ${PULSE}`} />
          <div className="flex justify-between gap-4">
            <div className={`h-4 w-32 ${PULSE}`} />
            <div className={`h-7 w-20 ${PULSE}`} />
          </div>
        </div>
      ))}
    </div>
  );
}
