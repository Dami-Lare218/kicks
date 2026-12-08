import { useEffect, type JSX } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';

import type { ProductDetail } from '@kicks/shared';

import { Button } from '@/components/ui/button';
import { AddToCartPanel } from '@/features/products/add-to-cart-panel';
import { getCategoryLabel } from '@/features/products/category-label';
import { ProductDetailSkeleton } from '@/features/products/product-detail-skeleton';
import { ProductGallery } from '@/features/products/product-gallery';
import { ProductNotFound } from '@/features/products/product-not-found';
import { getRestorableSize, SIZE_PARAM } from '@/features/products/restorable-size';
import { useProduct } from '@/features/products/use-product';
import { formatPrice } from '@/lib/format-price';

interface ProductViewProps {
  product: ProductDetail;
  initialSize: number | null;
}

function ProductView({ product, initialSize }: ProductViewProps): JSX.Element {
  const categoryLabel = getCategoryLabel(product.category);

  return (
    <article className="grid gap-10 md:grid-cols-2 md:gap-12 lg:gap-16">
      <ProductGallery key={product.slug} name={product.name} images={product.images} />

      <div className="flex flex-col gap-8">
        <div className="flex flex-col gap-3">
          <Link
            to={`/products?category=${product.category}`}
            className="self-start rounded text-sm font-medium text-slate underline-offset-4 focus-ring hover:text-ink hover:underline"
          >
            {categoryLabel}
          </Link>
          <h1 className="text-5xl leading-[0.95] text-ink lg:text-7xl">{product.name}</h1>
          <p className="text-xl font-semibold text-ink tabular-nums">
            {formatPrice(product.price)}
          </p>
        </div>

        {product.description ? (
          <p className="max-w-prose text-base text-slate">{product.description}</p>
        ) : null}

        <AddToCartPanel key={product.slug} product={product} initialSize={initialSize} />
      </div>
    </article>
  );
}

/** The public product detail page at `/products/:slug`. */
export function ProductDetailPage(): JSX.Element {
  const { slug = '' } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { status, product, retry } = useProduct(slug);

  // `?size=` (from the login return path) is untrusted: it is checked against the loaded product.
  const initialSize = product ? getRestorableSize(searchParams, product.sizes) : null;
  const hasSizeParam = searchParams.has(SIZE_PARAM);

  // Once the product has loaded, the size (if valid) is in the panel's state, so tidy the URL.
  useEffect(() => {
    if (status === 'success' && hasSizeParam) {
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current);
          next.delete(SIZE_PARAM);
          return next;
        },
        { replace: true },
      );
    }
  }, [status, hasSizeParam, setSearchParams]);

  return (
    <section className="mx-auto max-w-7xl px-5 py-16 md:px-8 lg:py-24">
      {status === 'loading' ? <ProductDetailSkeleton /> : null}

      {status === 'not-found' ? <ProductNotFound /> : null}

      {status === 'error' ? (
        <div role="alert" className="flex flex-col items-start gap-4 py-6">
          <h1 className="text-4xl text-ink">We couldn&apos;t load this shoe.</h1>
          <p className="max-w-md text-base text-slate">Check your connection, then try again.</p>
          <Button variant="outline" size="lg" onClick={retry} className="focus-ring">
            Try again
          </Button>
        </div>
      ) : null}

      {status === 'success' && product ? (
        <ProductView product={product} initialSize={initialSize} />
      ) : null}
    </section>
  );
}
