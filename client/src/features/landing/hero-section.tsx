import { type JSX } from 'react';
import { Link } from 'react-router';

import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** Bars for the decorative barcode on the shoebox label (widths in px). */
const BARCODE_BARS = [3, 1, 2, 1, 4, 1, 1, 3, 2, 1, 1, 2, 4, 1, 2, 1, 3, 1, 1, 2];

export function HeroSection(): JSX.Element {
  return (
    <section className="overflow-hidden bg-danfo">
      <div className="mx-auto grid max-w-7xl items-center gap-10 px-5 py-12 md:px-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-16 lg:py-16">
        <div className="flex flex-col items-start gap-6">
          <h1 className="text-5xl leading-[0.92] text-ink sm:text-7xl">
            Fresh pairs, priced in naira.
          </h1>
          <p className="max-w-md text-xl text-ink/80">
            Running, lifestyle, basketball and training shoes, picked for everyday wear.
          </p>
          <Link
            to="/products"
            className={cn(buttonVariants({ size: 'lg' }), 'mt-2 h-12 px-8 text-base focus-ring')}
          >
            Shop Now
          </Link>
        </div>

        <div className="relative">
          {/* Photo: Unsplash, photo-1560769629-975ec94e6a86 (Unsplash License). */}
          <img
            src="/images/hero-sneakers.jpg"
            alt="A pair of colourful chunky sneakers stepping off a white plinth"
            width={1400}
            height={1750}
            fetchPriority="high"
            className="aspect-[4/5] w-full rounded object-cover object-[50%_62%] shadow-[0_30px_60px_-30px_rgb(30_36_48/0.55)] sm:aspect-[5/4] lg:aspect-[6/7]"
          />
          <ShoeboxLabel />
        </div>
      </div>
    </section>
  );
}

/** Supporting brand element: the store's key facts printed like a label on a Danfo-yellow shoebox. */
function ShoeboxLabel(): JSX.Element {
  return (
    <div className="absolute bottom-3 left-3 w-44 -rotate-2 rounded bg-paper p-2.5 text-ink shadow-[0_10px_30px_-12px_rgb(30_36_48/0.45)] sm:bottom-6 sm:left-6 sm:w-60 sm:p-4 lg:-left-8">
      <p className="border-b-2 border-ink pb-1.5 font-display text-base leading-none font-extrabold [font-stretch:75%] sm:pb-2 sm:text-xl">
        Kicks
      </p>
      <dl className="grid grid-cols-2 border-b-2 border-ink text-xs">
        <div className="border-r border-ink py-2 pr-2">
          <dt>Prices in</dt>
          <dd className="mt-0.5 text-xs font-semibold sm:text-sm">Naira (₦)</dd>
        </div>
        <div className="py-2 pl-3">
          <dt>Pay with</dt>
          <dd className="mt-0.5 text-xs leading-tight font-semibold sm:text-sm">
            Card or cash on delivery
          </dd>
        </div>
      </dl>
      <div className="mt-2 flex h-6 items-stretch gap-[2px]" aria-hidden="true">
        {BARCODE_BARS.map((width, index) => (
          <span key={index} className="bg-ink" style={{ width: `${width * 1.5}px` }} />
        ))}
      </div>
    </div>
  );
}
