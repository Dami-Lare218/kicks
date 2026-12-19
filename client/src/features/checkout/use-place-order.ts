import { useState, type SubmitEvent } from 'react';
import { useNavigate } from 'react-router';

import { shippingAddressSchema, z, type FieldErrors, type PaymentMethod } from '@kicks/shared';

import { useCart } from '@/features/cart/use-cart';
import { ApiError } from '@/lib/api-client';

import { placeOrderRequest } from './checkout-api';
import { clearCheckoutKey, getCheckoutKey } from './checkout-key';

/** The address form's raw values, as typed. */
export interface AddressValues {
  fullName: string;
  phone: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
}

export type AddressField = keyof AddressValues;

export const EMPTY_ADDRESS: AddressValues = {
  fullName: '',
  phone: '',
  addressLine1: '',
  addressLine2: '',
  city: '',
  state: '',
};

const UNEXPECTED_ERROR_MESSAGE = 'Something went wrong. Please try again.';
const ADDRESS_FIELDS = new Set<string>(Object.keys(EMPTY_ADDRESS));

/** A checkout-level message, with the order it refers to when the server names one. */
export interface CheckoutError {
  message: string;
  orderId: string | null;
}

interface PlaceOrderForm {
  address: AddressValues;
  addressErrors: Partial<Record<AddressField, string>>;
  paymentMethod: PaymentMethod;
  formError: CheckoutError | null;
  isSubmitting: boolean;
  setAddressField: (field: AddressField, value: string) => void;
  setPaymentMethod: (method: PaymentMethod) => void;
  handleSubmit: (event: SubmitEvent<HTMLFormElement>) => Promise<void>;
}

/** Keeps the first message per address field, from either Zod (client) or the API (server). */
function firstAddressErrors(errors: Partial<FieldErrors>): Partial<Record<AddressField, string>> {
  const result: Partial<Record<AddressField, string>> = {};
  for (const [field, messages] of Object.entries(errors)) {
    const message = messages?.[0];
    if (message && ADDRESS_FIELDS.has(field)) {
      result[field as AddressField] = message;
    }
  }
  return result;
}

/**
 * Checkout form state. The address is validated with the shared schema before
 * the request. A COD order goes to its confirmation page; a Flutterwave order
 * sends the browser to Flutterwave's hosted checkout. Prices and totals always
 * come from the server.
 *
 * Flutterwave can't charge a ₦0 order, so while `onlinePaymentAvailable` is
 * false the method is cash on delivery, whatever was chosen before; the server
 * refuses a ₦0 Flutterwave order too (docs/payments.md).
 */
export function usePlaceOrder({
  onlinePaymentAvailable,
}: {
  onlinePaymentAvailable: boolean;
}): PlaceOrderForm {
  const navigate = useNavigate();
  const { refresh } = useCart();
  const [address, setAddress] = useState<AddressValues>(EMPTY_ADDRESS);
  const [addressErrors, setAddressErrors] = useState<Partial<Record<AddressField, string>>>({});
  const [chosenMethod, setPaymentMethod] = useState<PaymentMethod>('flutterwave');
  const paymentMethod: PaymentMethod = onlinePaymentAvailable ? chosenMethod : 'cod';
  const [formError, setFormError] = useState<CheckoutError | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  function setAddressField(field: AddressField, value: string): void {
    setAddress((current) => ({ ...current, [field]: value }));
    setAddressErrors((current) => ({ ...current, [field]: undefined }));
  }

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }
    setFormError(null);

    const parsed = shippingAddressSchema.safeParse(address);
    if (!parsed.success) {
      setAddressErrors(firstAddressErrors(z.flattenError(parsed.error).fieldErrors));
      return;
    }

    setIsSubmitting(true);
    let leavingPage = false;
    try {
      const result = await placeOrderRequest({
        checkoutKey: getCheckoutKey(),
        shippingAddress: parsed.data,
        paymentMethod,
      });
      clearCheckoutKey();

      if (result.payment) {
        leavingPage = true;
        window.location.assign(result.payment.checkoutUrl);
        return;
      }
      await navigate(`/checkout/confirmation/${encodeURIComponent(result.order.id)}`);
      void refresh();
    } catch (error) {
      if (!(error instanceof ApiError)) {
        setFormError({ message: UNEXPECTED_ERROR_MESSAGE, orderId: null });
        return;
      }
      // A definite answer ends this attempt; only a lost response (status 0)
      // keeps the key, so retrying can't create a second order.
      if (error.status !== 0) {
        clearCheckoutKey();
      }
      const fieldMessages = firstAddressErrors(error.fieldErrors);
      if (Object.keys(fieldMessages).length > 0) {
        setAddressErrors(fieldMessages);
      } else {
        setFormError({ message: error.message, orderId: error.orderId });
      }
      if (error.status === 409) {
        void refresh();
      }
    } finally {
      if (!leavingPage) {
        setIsSubmitting(false);
      }
    }
  }

  return {
    address,
    addressErrors,
    paymentMethod,
    formError,
    isSubmitting,
    setAddressField,
    setPaymentMethod,
    handleSubmit,
  };
}
