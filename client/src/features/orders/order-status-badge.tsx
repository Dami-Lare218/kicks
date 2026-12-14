import { type JSX } from 'react';

import { cn } from '@/lib/utils';

import type { StatusLabel, StatusTone } from './order-labels';

/** Danfo for a good outcome (as on the confirmation panel), Paper while in progress, Shelf once closed. */
const TONE_CLASSES: Record<StatusTone, string> = {
  done: 'bg-danfo text-ink',
  progress: 'border border-border bg-paper text-ink',
  closed: 'bg-shelf text-slate',
};

/** A small pill for an order or payment status. */
export function OrderStatusBadge({ label, tone }: StatusLabel): JSX.Element {
  return (
    <span
      className={cn(
        'inline-flex h-7 w-fit items-center rounded px-2.5 text-sm font-medium whitespace-nowrap',
        TONE_CLASSES[tone],
      )}
    >
      {label}
    </span>
  );
}
