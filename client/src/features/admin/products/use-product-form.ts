import { useState, type SubmitEvent } from 'react';

import type { AdminProduct, ProductCategory } from '@kicks/shared';

import { ApiError } from '@/lib/api-client';

import { createAdminProduct, updateAdminProduct } from './admin-products-api';
import {
  checkCreate,
  checkUpdate,
  emptyProductFormValues,
  firstErrors,
  isFieldPath,
  slugify,
  toProductFormValues,
  type ProductFormErrors,
  type ProductFormValues,
  type VariantRowValue,
} from './product-form-values';

const UNEXPECTED_ERROR_MESSAGE = 'Something went wrong. Please try again.';

type TextField = 'description' | 'price';

interface ProductForm {
  values: ProductFormValues;
  errors: ProductFormErrors;
  /** A problem with the whole save, shown above the save button. */
  formError: string | null;
  /** Edit only: the product changed since it was loaded (409). Nothing was saved. */
  conflict: string | null;
  isSaving: boolean;
  setName: (name: string) => void;
  setSlug: (slug: string) => void;
  setCategory: (category: ProductCategory | '') => void;
  setText: (field: TextField, value: string) => void;
  updateVariants: (update: (rows: VariantRowValue[]) => VariantRowValue[]) => void;
  updatePhotos: (
    update: (
      photos: Pick<ProductFormValues, 'imageUrl' | 'images'>,
    ) => Pick<ProductFormValues, 'imageUrl' | 'images'>,
  ) => void;
  handleSubmit: (event: SubmitEvent<HTMLFormElement>) => Promise<void>;
}

function withoutErrors(errors: ProductFormErrors, prefix: string): ProductFormErrors {
  return Object.fromEntries(
    Object.entries(errors).filter(([path]) => path !== prefix && !path.startsWith(`${prefix}.`)),
  );
}

type PreparedSave =
  { ok: true; save: () => Promise<AdminProduct> } | { ok: false; errors: ProductFormErrors };

/** Checks the form for a create or an edit, and returns the matching API call. */
function prepareSave(values: ProductFormValues, product: AdminProduct | null): PreparedSave {
  if (product) {
    const checked = checkUpdate(values, product);
    return checked.ok
      ? { ok: true, save: () => updateAdminProduct(product.id, checked.data) }
      : checked;
  }
  const checked = checkCreate(values);
  return checked.ok ? { ok: true, save: () => createAdminProduct(checked.data) } : checked;
}

/** Moves keyboard focus to the first field with an error, once React has shown it. */
function focusFirstInvalid(form: HTMLFormElement): void {
  requestAnimationFrame(() => {
    form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  });
}

/**
 * State for the shared create/edit form. Checks with the same shared schemas
 * as the server before saving (docs/errors-and-validation.md), then shows the
 * server's field errors beside their inputs and a 409 as a conflict banner.
 */
export function useProductForm(
  product: AdminProduct | null,
  onSaved: (saved: AdminProduct) => void,
): ProductForm {
  const [values, setValues] = useState<ProductFormValues>(() =>
    product ? toProductFormValues(product) : emptyProductFormValues(),
  );
  const [errors, setErrors] = useState<ProductFormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  function clearErrors(prefix: string): void {
    setErrors((current) => withoutErrors(current, prefix));
  }

  function setName(name: string): void {
    setValues((current) => ({
      ...current,
      name,
      // On a new product the web address follows the name until it is edited.
      slug: product || current.slugEdited ? current.slug : slugify(name),
    }));
    clearErrors('name');
    if (!product) {
      clearErrors('slug');
    }
  }

  function setSlug(slug: string): void {
    setValues((current) => ({ ...current, slug, slugEdited: true }));
    clearErrors('slug');
  }

  function setCategory(category: ProductCategory | ''): void {
    setValues((current) => ({ ...current, category }));
    clearErrors('category');
  }

  function setText(field: TextField, value: string): void {
    setValues((current) => ({ ...current, [field]: value }));
    clearErrors(field);
  }

  function updateVariants(update: (rows: VariantRowValue[]) => VariantRowValue[]): void {
    setValues((current) => ({ ...current, variants: update(current.variants) }));
    clearErrors('variants');
  }

  function updatePhotos(
    update: (
      photos: Pick<ProductFormValues, 'imageUrl' | 'images'>,
    ) => Pick<ProductFormValues, 'imageUrl' | 'images'>,
  ): void {
    setValues((current) => ({ ...current, ...update(current) }));
    clearErrors('imageUrl');
    clearErrors('images');
  }

  /** Server errors: those with an input go beside it, the rest above the save button. */
  function showServerErrors(error: ApiError): void {
    const byPath = firstErrors(error.fieldErrors);
    const fieldErrors: ProductFormErrors = {};
    let other: string | null = null;
    for (const [path, message] of Object.entries(byPath)) {
      if (isFieldPath(path)) {
        fieldErrors[path] = message;
      } else {
        other ??= message;
      }
    }
    setErrors(fieldErrors);
    if (other) {
      setFormError(other);
    }
  }

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const form = event.currentTarget;
    setFormError(null);
    setConflict(null);

    const prepared = prepareSave(values, product);
    if (!prepared.ok) {
      setErrors(prepared.errors);
      focusFirstInvalid(form);
      return;
    }

    setIsSaving(true);
    try {
      onSaved(await prepared.save());
    } catch (error) {
      if (!(error instanceof ApiError)) {
        setFormError(UNEXPECTED_ERROR_MESSAGE);
      } else if (product && error.status === 409) {
        setConflict(error.message);
        showServerErrors(error);
      } else if (Object.keys(error.fieldErrors).length > 0) {
        showServerErrors(error);
        focusFirstInvalid(form);
      } else {
        setFormError(error.message);
      }
    } finally {
      setIsSaving(false);
    }
  }

  return {
    values,
    errors,
    formError,
    conflict,
    isSaving,
    setName,
    setSlug,
    setCategory,
    setText,
    updateVariants,
    updatePhotos,
    handleSubmit,
  };
}
