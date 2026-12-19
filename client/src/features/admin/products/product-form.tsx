import { ChevronDown, RotateCw } from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent, type JSX, type ReactNode } from 'react';
import { Link } from 'react-router';

import {
  PRODUCT_CATEGORIES,
  PRODUCT_DESCRIPTION_MAX_LENGTH,
  type AdminProduct,
  type ProductCategory,
} from '@kicks/shared';

import { Button, buttonVariants } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { FormField } from '@/features/auth/form-field';
import { getCategoryLabel } from '@/features/products/category-label';
import { cn } from '@/lib/utils';

import { ADMIN_PRODUCTS_PATH } from '../admin-paths';
import { ImagePicker } from './image-picker';
import { useProductForm } from './use-product-form';
import { VariantRows } from './variant-rows';

const FIELD_ERROR = 'text-sm text-destructive';

/** The same look as the inputs (`h-11`, `border-input`), like the checkout's state select. */
const CONTROL =
  'w-full rounded border border-input bg-paper px-3 text-base text-ink focus-ring aria-invalid:border-destructive disabled:opacity-50';

interface ProductFormProps {
  /** The loaded product when editing; null for a new product. */
  product: AdminProduct | null;
  onSaved: (saved: AdminProduct) => void;
  /** Edit only: loads the latest version after a save conflict. */
  onReload?: () => void;
}

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}): JSX.Element {
  return (
    <fieldset className="flex flex-col gap-5 border-t border-border pt-8">
      <legend className="float-left w-full text-xl font-semibold text-ink">{title}</legend>
      {description ? <p className="-mt-2 text-sm text-slate">{description}</p> : null}
      {children}
    </fieldset>
  );
}

/**
 * The one form for adding and editing a product. On a new product the web
 * address follows the name until it is edited; on an existing one it is shown
 * read-only, because slugs never change after creation.
 */
export function ProductForm({ product, onSaved, onReload }: ProductFormProps): JSX.Element {
  const form = useProductForm(product, onSaved);
  const { values, errors } = form;
  const [isUploading, setIsUploading] = useState(false);
  const conflictRef = useRef<HTMLDivElement>(null);
  const busy = form.isSaving;
  const isEdit = product !== null;

  // A save conflict is announced and focused, so it can't be missed below the fold.
  useEffect(() => {
    if (form.conflict) {
      conflictRef.current?.focus();
    }
  }, [form.conflict]);

  const photoError = errors.imageUrl ?? errors.images ?? firstImageError(errors);
  const descriptionLength = values.description.length;

  return (
    <form
      noValidate
      className="flex max-w-3xl flex-col gap-10"
      onSubmit={(event) => {
        void form.handleSubmit(event);
      }}
    >
      {form.conflict ? (
        <div
          ref={conflictRef}
          tabIndex={-1}
          role="alert"
          className="flex flex-col items-start gap-3 rounded border border-ink bg-paper p-5 outline-none"
        >
          <p className="text-base font-semibold text-ink">{form.conflict}</p>
          <p className="text-sm text-slate">
            Nothing was saved. Reloading shows the latest version and replaces the changes on this
            page.
          </p>
          {onReload ? (
            <Button
              type="button"
              variant="outline"
              size="lg"
              onClick={onReload}
              className="h-11 gap-2 px-4 text-base focus-ring"
            >
              <RotateCw aria-hidden="true" className="size-4" />
              Reload
            </Button>
          ) : null}
        </div>
      ) : null}

      <Section title="Details">
        <FormField
          id="product-name"
          label="Name"
          type="text"
          autoComplete="off"
          value={values.name}
          error={errors.name}
          onChange={form.setName}
        />

        {isEdit ? (
          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium text-ink">Web address</p>
            <p className="text-base break-all text-ink">/products/{values.slug}</p>
            <p className="text-sm text-slate">
              The web address can&apos;t be changed after a product is created.
            </p>
          </div>
        ) : (
          <FormField
            id="product-slug"
            label="Web address"
            type="text"
            autoComplete="off"
            value={values.slug}
            error={errors.slug}
            hint={`/products/${values.slug || 'lagos-pacer'}. It can't be changed after the product is created.`}
            onChange={form.setSlug}
          />
        )}

        <div className="grid gap-5 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <Label htmlFor="product-category" className="text-sm text-ink">
              Category
            </Label>
            <div className="relative">
              <select
                id="product-category"
                name="category"
                value={values.category}
                aria-invalid={errors.category ? true : undefined}
                aria-describedby={errors.category ? 'product-category-error' : undefined}
                onChange={(event: ChangeEvent<HTMLSelectElement>) => {
                  form.setCategory(event.target.value as ProductCategory | '');
                }}
                className={cn(CONTROL, 'h-11 cursor-pointer appearance-none py-2 pr-9')}
              >
                <option value="" disabled>
                  Choose a category
                </option>
                {PRODUCT_CATEGORIES.map((category) => (
                  <option key={category} value={category}>
                    {getCategoryLabel(category)}
                  </option>
                ))}
              </select>
              <ChevronDown
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-slate"
              />
            </div>
            {errors.category ? (
              <p id="product-category-error" className={FIELD_ERROR}>
                {errors.category}
              </p>
            ) : null}
          </div>

          <FormField
            id="product-price"
            label="Price (₦)"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={values.price}
            error={errors.price}
            hint="In naira, for example 85000. 0 is allowed."
            onChange={(value) => {
              form.setText('price', value);
            }}
          />
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="product-description" className="text-sm text-ink">
            Description
          </Label>
          <textarea
            id="product-description"
            name="description"
            rows={5}
            value={values.description}
            aria-invalid={errors.description ? true : undefined}
            aria-describedby="product-description-note"
            onChange={(event: ChangeEvent<HTMLTextAreaElement>) => {
              form.setText('description', event.target.value);
            }}
            className={cn(CONTROL, 'min-h-32 py-2')}
          />
          <p
            id="product-description-note"
            className={errors.description ? FIELD_ERROR : 'text-sm text-slate tabular-nums'}
          >
            {errors.description ??
              `${String(descriptionLength)} of ${String(PRODUCT_DESCRIPTION_MAX_LENGTH)} characters`}
          </p>
        </div>
      </Section>

      <Section title="Photos" description="The main photo is shown in the store and in orders.">
        <ImagePicker
          photos={{ imageUrl: values.imageUrl, images: values.images }}
          error={photoError}
          disabled={busy}
          onChange={form.updatePhotos}
          onUploadingChange={setIsUploading}
        />
      </Section>

      <Section
        title="Sizes and stock"
        description="Stock is the number of pairs customers can still buy."
      >
        <VariantRows
          rows={values.variants}
          heldBySize={product?.heldBySize ?? []}
          errors={errors}
          disabled={busy}
          onChange={form.updateVariants}
        />
      </Section>

      <div className="flex flex-col gap-4 border-t border-border pt-8">
        <p role="alert" aria-live="assertive" className="text-sm text-destructive empty:hidden">
          {form.formError}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="submit"
            size="lg"
            disabled={busy || isUploading}
            className="h-12 px-6 text-base focus-ring"
          >
            {submitLabel(isEdit, form.isSaving)}
          </Button>
          <Link
            to={ADMIN_PRODUCTS_PATH}
            className={cn(
              buttonVariants({ variant: 'outline', size: 'lg' }),
              'h-12 px-6 text-base focus-ring',
            )}
          >
            Cancel
          </Link>
        </div>
        {isUploading ? (
          <p className="text-sm text-slate">Saving is available once the photo has uploaded.</p>
        ) : null}
      </div>
    </form>
  );
}

function submitLabel(isEdit: boolean, isSaving: boolean): string {
  if (isEdit) {
    return isSaving ? 'Saving…' : 'Save changes';
  }
  return isSaving ? 'Adding…' : 'Add product';
}

function firstImageError(errors: Record<string, string>): string | undefined {
  const key = Object.keys(errors).find((path) => path.startsWith('images.'));
  return key ? errors[key] : undefined;
}
