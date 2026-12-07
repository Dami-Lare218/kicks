import { type JSX } from 'react';

const PLACEHOLDER_COUNT = 8;

/** Placeholder cards shaped like the grid while products load. */
export function ProductGridSkeleton(): JSX.Element {
  return (
    <div aria-busy="true">
      <p role="status" className="sr-only">
        Loading shoes
      </p>
      <ul
        aria-hidden="true"
        className="grid grid-cols-2 gap-x-4 gap-y-10 md:grid-cols-3 md:gap-x-6 lg:grid-cols-4"
      >
        {Array.from({ length: PLACEHOLDER_COUNT }, (_, index) => (
          <li key={index} className="flex flex-col gap-4">
            <div className="aspect-square animate-pulse rounded bg-shelf motion-reduce:animate-none" />
            <div className="flex flex-col gap-2">
              <div className="h-4 w-3/4 animate-pulse rounded bg-shelf motion-reduce:animate-none" />
              <div className="h-4 w-1/2 animate-pulse rounded bg-shelf motion-reduce:animate-none" />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
