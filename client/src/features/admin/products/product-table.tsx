import { Footprints } from 'lucide-react';
import { type JSX, type RefObject } from 'react';
import { Link } from 'react-router';

import type { AdminProduct, AdminProductRow } from '@kicks/shared';

import { buttonVariants } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { OrderStatusBadge } from '@/features/orders/order-status-badge';
import { getCategoryLabel } from '@/features/products/category-label';
import { formatPrice } from '@/lib/format-price';
import { cn } from '@/lib/utils';

import { getAdminEditProductPath } from '../admin-paths';
import { ArchiveRestoreButton } from './archive-restore-button';
import { productStatusLabel, stockSummary } from './product-row-labels';

/** The main photo on a Shelf tile. Archived products are dimmed. */
function ProductThumb({ product, className }: { product: AdminProductRow; className: string }) {
  return (
    <div
      className={cn(
        'shrink-0 overflow-hidden rounded bg-shelf',
        product.archived && 'opacity-60',
        className,
      )}
    >
      {product.imageUrl ? (
        // The product name is next to the photo, so it needs no alt text.
        <img
          src={product.imageUrl}
          alt=""
          width={128}
          height={128}
          loading="lazy"
          className="size-full object-cover"
        />
      ) : (
        <div className="flex size-full items-center justify-center text-slate/40">
          <Footprints aria-hidden="true" className="size-6" strokeWidth={1.25} />
        </div>
      )}
    </div>
  );
}

/** What the list does after a product is archived or restored. */
export interface RowActionHandlers {
  onArchiveChange: (product: AdminProduct, action: 'archived' | 'restored') => void;
  /** Where focus goes when the dialog closes (the row may leave the list). */
  focusAfterAction: RefObject<HTMLElement | null>;
}

type RowsProps = { products: AdminProductRow[] } & RowActionHandlers;

/** Edit, and Archive or Restore (confirmed in a dialog), for one product. */
function ProductRowActions({
  product,
  onArchiveChange,
  focusAfterAction,
}: { product: AdminProductRow } & RowActionHandlers): JSX.Element {
  return (
    <div className="flex items-center gap-2 lg:justify-end">
      <Link
        to={getAdminEditProductPath(product.id)}
        className={cn(buttonVariants({ variant: 'outline' }), 'h-10 px-4 text-base focus-ring')}
      >
        Edit<span className="sr-only"> {product.name}</span>
      </Link>
      <ArchiveRestoreButton
        product={product}
        onDone={onArchiveChange}
        finalFocus={focusAfterAction}
      />
    </div>
  );
}

function StockCell({ product }: { product: AdminProductRow }): JSX.Element {
  const { total, soldOut } = stockSummary(product);
  return (
    <span className="flex flex-col">
      <span className="text-ink tabular-nums">{total}</span>
      {soldOut ? <span className="text-sm text-slate">{soldOut}</span> : null}
    </span>
  );
}

/** From `lg`: one table row per product. */
function DesktopTable({ products, ...handlers }: RowsProps): JSX.Element {
  return (
    <Table className="text-base">
      <TableHeader>
        <TableRow className="border-border hover:bg-transparent">
          <TableHead className="w-16 px-3 text-sm font-normal text-slate">
            <span className="sr-only">Photo</span>
          </TableHead>
          <TableHead className="px-3 text-sm font-normal text-slate">Product</TableHead>
          <TableHead className="px-3 text-sm font-normal text-slate">Category</TableHead>
          <TableHead className="px-3 text-right text-sm font-normal text-slate">Price</TableHead>
          <TableHead className="px-3 text-sm font-normal text-slate">Stock</TableHead>
          <TableHead className="px-3 text-sm font-normal text-slate">Status</TableHead>
          <TableHead className="px-3 text-sm font-normal text-slate">
            <span className="sr-only">Actions</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {products.map((product) => (
          <TableRow key={product.id} className="border-border">
            <TableCell className="px-3 py-3">
              <ProductThumb product={product} className="size-12" />
            </TableCell>
            <TableCell className="max-w-xs px-3 py-3 whitespace-normal">
              <span className="flex flex-col">
                <span className="font-medium break-words text-ink">{product.name}</span>
                <span className="text-sm break-all text-slate">{product.slug}</span>
              </span>
            </TableCell>
            <TableCell className="px-3 py-3 text-ink">
              {getCategoryLabel(product.category)}
            </TableCell>
            <TableCell className="px-3 py-3 text-right text-ink tabular-nums">
              {formatPrice(product.price)}
            </TableCell>
            <TableCell className="px-3 py-3">
              <StockCell product={product} />
            </TableCell>
            <TableCell className="px-3 py-3">
              <OrderStatusBadge {...productStatusLabel(product.archived)} />
            </TableCell>
            <TableCell className="px-3 py-3">
              <ProductRowActions product={product} {...handlers} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/** Below `lg`: stacked rows separated by dividers, like the orders list. */
function StackedRows({ products, ...handlers }: RowsProps): JSX.Element {
  return (
    <ul aria-label="Products" className="border-t border-border">
      {products.map((product) => {
        const { total, soldOut } = stockSummary(product);
        return (
          <li key={product.id} className="flex gap-4 border-b border-border py-5">
            <ProductThumb product={product} className="size-16" />
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <div className="flex items-start justify-between gap-3">
                <span className="min-w-0 text-base font-semibold break-words text-ink">
                  {product.name}
                </span>
                <span className="shrink-0">
                  <span className="sr-only">Status: </span>
                  <OrderStatusBadge {...productStatusLabel(product.archived)} />
                </span>
              </div>
              <p className="text-sm text-slate">
                {getCategoryLabel(product.category)},{' '}
                <span className="text-ink tabular-nums">{formatPrice(product.price)}</span>
              </p>
              <p className="text-sm text-slate tabular-nums">
                <span className="sr-only">Stock: </span>
                {total}
                {soldOut ? `, ${soldOut.charAt(0).toLowerCase()}${soldOut.slice(1)}` : null}
              </p>
              <div className="mt-2">
                <ProductRowActions product={product} {...handlers} />
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** The admin product list: a table from `lg`, stacked rows below it. */
export function ProductTable({ products, ...handlers }: RowsProps): JSX.Element {
  return (
    <>
      <div className="hidden lg:block">
        <DesktopTable products={products} {...handlers} />
      </div>
      <div className="lg:hidden">
        <StackedRows products={products} {...handlers} />
      </div>
    </>
  );
}
