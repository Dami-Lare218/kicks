import { Footprints } from 'lucide-react';
import { useState, type JSX } from 'react';

import { cn } from '@/lib/utils';

interface ProductGalleryProps {
  name: string;
  /** Local image paths, main photo first. */
  images: string[];
}

/** The main product photo, with thumbnails to switch photos when there is more than one. */
export function ProductGallery({ name, images }: ProductGalleryProps): JSX.Element {
  const [activeIndex, setActiveIndex] = useState(0);
  const activeImage = images[activeIndex] ?? images[0];

  return (
    <div className="flex flex-col gap-3">
      <div className="aspect-square overflow-hidden rounded bg-shelf">
        {activeImage ? (
          <img
            src={activeImage}
            alt={images.length > 1 ? `${name}, photo ${activeIndex + 1} of ${images.length}` : name}
            width={900}
            height={900}
            className="size-full object-cover"
          />
        ) : (
          <div className="flex size-full items-center justify-center text-slate/40">
            <Footprints className="size-16" strokeWidth={1.25} aria-hidden="true" />
            <span className="sr-only">Photo coming soon</span>
          </div>
        )}
      </div>

      {images.length > 1 ? (
        <ul className="grid grid-cols-4 gap-3 sm:grid-cols-5" aria-label="Product photos">
          {images.map((image, index) => (
            <li key={image}>
              <button
                type="button"
                aria-pressed={index === activeIndex}
                aria-label={`Show photo ${index + 1} of ${images.length}`}
                onClick={() => {
                  setActiveIndex(index);
                }}
                className={cn(
                  'block aspect-square w-full overflow-hidden rounded bg-shelf focus-ring',
                  index === activeIndex
                    ? 'outline-2 outline-offset-2 outline-ink'
                    : 'opacity-70 hover:opacity-100',
                )}
              >
                <img
                  src={image}
                  alt=""
                  width={900}
                  height={900}
                  loading="lazy"
                  className="size-full object-cover"
                />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
