import { ImagePlus } from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent, type JSX } from 'react';

import { MAX_EXTRA_PRODUCT_IMAGES, MAX_PRODUCT_IMAGE_BYTES } from '@kicks/shared';

import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api-client';
import { cn } from '@/lib/utils';

import { uploadProductImage } from './admin-products-api';
import type { ProductFormValues } from './product-form-values';

type Photos = Pick<ProductFormValues, 'imageUrl' | 'images'>;

/** The main photo plus the extra gallery photos. */
const MAX_PHOTOS = 1 + MAX_EXTRA_PRODUCT_IMAGES;

/** Mirrors the server's checks so a wrong file fails at once; the server still decides. */
const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const WRONG_TYPE = 'Choose a JPEG, PNG or WebP photo';
const TOO_LARGE = 'Photos must be 5 MB or smaller';
const NOT_CONFIGURED =
  "Photo upload isn't set up on this server yet. You can save the product without photos and add them later.";

interface ImagePickerProps {
  photos: Photos;
  /** A saved-photo error from the form (`imageUrl`, `images` or `images.N`). */
  error: string | undefined;
  disabled: boolean;
  onChange: (update: (photos: Photos) => Photos) => void;
  onUploadingChange: (isUploading: boolean) => void;
}

function addPhoto(photos: Photos, url: string): Photos {
  return photos.imageUrl
    ? { imageUrl: photos.imageUrl, images: [...photos.images, url] }
    : { imageUrl: url, images: photos.images };
}

function removePhoto(photos: Photos, url: string): Photos {
  if (url === photos.imageUrl) {
    // The first extra photo becomes the main one.
    return { imageUrl: photos.images[0] ?? null, images: photos.images.slice(1) };
  }
  return { imageUrl: photos.imageUrl, images: photos.images.filter((image) => image !== url) };
}

function makeMain(photos: Photos, url: string): Photos {
  const images = photos.images.flatMap((image) => {
    if (image !== url) {
      return [image];
    }
    return photos.imageUrl ? [photos.imageUrl] : [];
  });
  return { imageUrl: url, images };
}

/** A message for a failed upload: the server's own words, or a plainer one for 503. */
function uploadErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) {
    return "We couldn't upload that photo. Please try again.";
  }
  if (error.status === 503) {
    return NOT_CONFIGURED;
  }
  return error.fieldErrors.image?.[0] ?? error.message;
}

/**
 * Product photos: the main photo first and larger, then up to four extras.
 * A photo uploads as soon as it is picked and is only added to the form once
 * the server returns its URL. Nothing is deleted from storage on Remove.
 */
export function ImagePicker({
  photos,
  error,
  disabled,
  onChange,
  onUploadingChange,
}: ImagePickerProps): JSX.Element {
  const inputRef = useRef<HTMLInputElement>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const all = [...(photos.imageUrl ? [photos.imageUrl] : []), ...photos.images];
  const isUploading = preview !== null;
  const canAdd = all.length < MAX_PHOTOS && !isUploading;
  const shownError = uploadError ?? error;

  // Leaving the page cancels an upload in progress.
  useEffect(() => {
    return () => {
      controllerRef.current?.abort();
    };
  }, []);

  async function upload(file: File): Promise<void> {
    setUploadError(null);
    if (!ACCEPTED_TYPES.includes(file.type)) {
      setUploadError(WRONG_TYPE);
      return;
    }
    if (file.size > MAX_PRODUCT_IMAGE_BYTES) {
      setUploadError(TOO_LARGE);
      return;
    }

    const previewUrl = URL.createObjectURL(file);
    const controller = new AbortController();
    controllerRef.current = controller;
    setPreview(previewUrl);
    onUploadingChange(true);
    try {
      const url = await uploadProductImage(file, controller.signal);
      onChange((current) => addPhoto(current, url));
    } catch (caught) {
      if (!controller.signal.aborted) {
        setUploadError(uploadErrorMessage(caught));
      }
    } finally {
      URL.revokeObjectURL(previewUrl);
      if (!controller.signal.aborted) {
        setPreview(null);
        onUploadingChange(false);
      }
    }
  }

  function handlePick(event: ChangeEvent<HTMLInputElement>): void {
    const file = event.target.files?.[0];
    // Clear the input so the same file can be picked again after an error.
    event.target.value = '';
    if (file) {
      void upload(file);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4">
        {all.map((url, index) => {
          const isMain = index === 0 && photos.imageUrl === url;
          return (
            <li key={url} className={cn('flex flex-col gap-2', isMain && 'col-span-2 row-span-2')}>
              <div className="aspect-square overflow-hidden rounded bg-shelf">
                <img
                  src={url}
                  alt={isMain ? 'Main photo' : `Photo ${String(index + 1)}`}
                  className="size-full object-cover"
                />
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                {isMain ? <span className="text-slate">Main photo</span> : null}
                {isMain ? null : (
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      onChange((current) => makeMain(current, url));
                    }}
                    className="rounded font-medium text-ink underline underline-offset-4 focus-ring hover:no-underline disabled:opacity-50"
                  >
                    Make main
                  </button>
                )}
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => {
                    onChange((current) => removePhoto(current, url));
                  }}
                  className="rounded font-medium text-ink underline underline-offset-4 focus-ring hover:no-underline disabled:opacity-50"
                >
                  Remove
                  <span className="sr-only">
                    {' '}
                    {isMain ? 'main photo' : `photo ${String(index + 1)}`}
                  </span>
                </button>
              </div>
            </li>
          );
        })}

        {preview ? (
          <li className={cn('flex flex-col gap-2', all.length === 0 && 'col-span-2 row-span-2')}>
            <div className="relative aspect-square overflow-hidden rounded bg-shelf">
              <img src={preview} alt="" className="size-full object-cover opacity-50" />
            </div>
            <p role="status" className="text-sm text-slate">
              Uploading…
            </p>
          </li>
        ) : null}

        {canAdd ? (
          <li className={cn(all.length === 0 && 'col-span-2 row-span-2')}>
            <Button
              type="button"
              variant="outline"
              disabled={disabled}
              onClick={() => inputRef.current?.click()}
              className="flex aspect-square h-auto w-full flex-col gap-2 rounded border-border bg-paper text-base font-medium text-ink focus-ring hover:bg-shelf"
            >
              <ImagePlus aria-hidden="true" className="size-6 text-slate" />
              {all.length === 0 ? 'Add main photo' : 'Add photo'}
            </Button>
          </li>
        ) : null}
      </ul>

      <input
        ref={inputRef}
        type="file"
        accept={ACCEPTED_TYPES.join(',')}
        tabIndex={-1}
        aria-hidden="true"
        className="sr-only"
        onChange={handlePick}
      />

      {shownError ? (
        <p role="alert" className="text-sm text-destructive">
          {shownError}
        </p>
      ) : (
        <p className="text-sm text-slate">
          JPEG, PNG or WebP, up to 5 MB each, {MAX_PHOTOS} photos at most. Use real photos of the
          shoe with no other brand&apos;s logo.
        </p>
      )}
    </div>
  );
}
