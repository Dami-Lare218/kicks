import { ChevronDown } from 'lucide-react';
import { type ChangeEvent, type JSX } from 'react';

import { NIGERIAN_STATES } from '@kicks/shared';

import { Label } from '@/components/ui/label';
import { FormField } from '@/features/auth/form-field';

import type { AddressField, AddressValues } from './use-place-order';

interface ShippingAddressFormProps {
  values: AddressValues;
  errors: Partial<Record<AddressField, string>>;
  onChange: (field: AddressField, value: string) => void;
}

/** A native select styled like `Input`: accessible and comfortable on mobile. */
function StateSelect({
  value,
  error,
  onChange,
}: {
  value: string;
  error: string | undefined;
  onChange: (value: string) => void;
}): JSX.Element {
  const errorId = 'state-error';
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor="state" className="text-sm text-ink">
        State
      </Label>
      <div className="relative">
        <select
          id="state"
          name="state"
          autoComplete="address-level1"
          value={value}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          onChange={(event: ChangeEvent<HTMLSelectElement>) => {
            onChange(event.target.value);
          }}
          className="h-11 w-full cursor-pointer appearance-none rounded border border-input bg-paper py-2 pr-9 pl-3 text-base text-ink focus-ring aria-invalid:border-destructive"
        >
          <option value="" disabled>
            Choose a state
          </option>
          {NIGERIAN_STATES.map((state) => (
            <option key={state} value={state}>
              {state}
            </option>
          ))}
        </select>
        <ChevronDown
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-slate"
        />
      </div>
      {error ? (
        <p id={errorId} className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** The Nigerian delivery address. Validated with the shared schema; errors show inline. */
export function ShippingAddressForm({
  values,
  errors,
  onChange,
}: ShippingAddressFormProps): JSX.Element {
  return (
    <fieldset className="flex flex-col gap-5">
      <legend className="mb-5 text-xl font-semibold text-ink">Delivery address</legend>
      <FormField
        id="fullName"
        label="Full name"
        type="text"
        autoComplete="name"
        value={values.fullName}
        error={errors.fullName}
        onChange={(value) => {
          onChange('fullName', value);
        }}
      />
      <FormField
        id="phone"
        label="Phone number"
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        hint="For the delivery rider, e.g. 0803 123 4567."
        value={values.phone}
        error={errors.phone}
        onChange={(value) => {
          onChange('phone', value);
        }}
      />
      <FormField
        id="addressLine1"
        label="Street address"
        type="text"
        autoComplete="address-line1"
        value={values.addressLine1}
        error={errors.addressLine1}
        onChange={(value) => {
          onChange('addressLine1', value);
        }}
      />
      <FormField
        id="addressLine2"
        label="Apartment, landmark (optional)"
        type="text"
        autoComplete="address-line2"
        value={values.addressLine2}
        error={errors.addressLine2}
        onChange={(value) => {
          onChange('addressLine2', value);
        }}
      />
      <div className="grid gap-5 sm:grid-cols-2">
        <FormField
          id="city"
          label="City or town"
          type="text"
          autoComplete="address-level2"
          value={values.city}
          error={errors.city}
          onChange={(value) => {
            onChange('city', value);
          }}
        />
        <StateSelect
          value={values.state}
          error={errors.state}
          onChange={(value) => {
            onChange('state', value);
          }}
        />
      </div>
    </fieldset>
  );
}
