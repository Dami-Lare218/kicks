import { type JSX } from 'react';

const PULSE = 'animate-pulse rounded bg-shelf motion-reduce:animate-none';

/** Placeholder in the shape of the product detail layout while it loads. */
export function ProductDetailSkeleton(): JSX.Element {
  return (
    <div className="grid gap-10 md:grid-cols-2 md:gap-12 lg:gap-16" aria-hidden="true">
      <div className={`aspect-square ${PULSE}`} />
      <div className="flex flex-col gap-4">
        <div className={`h-4 w-24 ${PULSE}`} />
        <div className={`h-12 w-3/4 ${PULSE}`} />
        <div className={`h-6 w-28 ${PULSE}`} />
        <div className={`mt-4 h-4 w-full ${PULSE}`} />
        <div className={`h-4 w-5/6 ${PULSE}`} />
        <div className="mt-6 grid grid-cols-4 gap-2 sm:grid-cols-5">
          {Array.from({ length: 7 }, (_, index) => (
            <div key={index} className={`h-12 ${PULSE}`} />
          ))}
        </div>
        <div className={`mt-4 h-12 w-full sm:w-64 ${PULSE}`} />
      </div>
    </div>
  );
}
