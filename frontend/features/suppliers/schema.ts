'use client';

import { z } from 'zod';

const cleanNumber = (v: unknown) =>
  v === '' || v === null || v === undefined || Number.isNaN(v as number) ? undefined : v;

const optionalAmount = z.preprocess(
  cleanNumber,
  z
    .number({ error: 'Enter a valid amount' })
    .min(0, 'Amount must be zero or more')
    .optional(),
);

const requiredAmount = z.preprocess(
  cleanNumber,
  z.number({ error: 'Enter a valid amount' }).min(0, 'Amount must be zero or more'),
);

const positiveAmount = z.preprocess(
  cleanNumber,
  z.number({ error: 'Enter a valid amount' }).gt(0, 'Amount must be greater than zero'),
);

export const supplierFormSchema = z.object({
  name: z.string().min(1, 'Name is required').max(200),
  email: z.string().email('Enter a valid email').optional().or(z.literal('')),
  contact_number: z.string().max(50, 'Contact number must be 50 characters or fewer').optional(),
  phone: z.string().max(50, 'Phone must be 50 characters or fewer').optional(),
  pan_no: z.string().max(50, 'PAN number must be 50 characters or fewer').optional(),
  vat_no: z.string().max(50, 'VAT number must be 50 characters or fewer').optional(),
  company: z.string().max(200, 'Company must be 200 characters or fewer').optional(),
  address: z.string().optional(),
  city: z.string().max(120, 'City must be 120 characters or fewer').optional(),
  payment_terms_days: z.preprocess(
    (v) => cleanNumber(v) ?? 0,
    z
      .number({ error: 'Enter valid payment terms' })
      .int('Payment terms must be a whole number')
      .min(0, 'Payment terms cannot be negative')
      .max(365, 'Payment terms cannot exceed 365 days'),
  ),
  credit_limit: optionalAmount,
  notes: z.string().optional(),
  is_active: z.boolean(),
});

export const supplierItemFormSchema = z.object({
  name: z.string().min(1, 'Item name is required').max(200),
  sku: z.string().max(100, 'SKU must be 100 characters or fewer').optional(),
  unit: z.string().max(50, 'Unit must be 50 characters or fewer').optional(),
  description: z.string().optional(),
  variant_id: z.string().optional(),
  is_active: z.boolean(),
  price: optionalAmount,
  effective_from: z.string().optional(),
  note: z.string().max(500, 'Note must be 500 characters or fewer').optional(),
});

export const supplierPriceFormSchema = z.object({
  price: positiveAmount,
  effective_from: z.string().optional(),
  note: z.string().max(500, 'Note must be 500 characters or fewer').optional(),
});

export const supplierBillFormSchema = z.object({
  supplier_id: z.string().min(1, 'Choose a supplier'),
  bill_number: z.string().min(1, 'Bill number is required').max(60),
  bill_type: z.enum(['purchase', 'expense']),
  bill_date: z.string().optional(),
  due_date: z.string().optional(),
  description: z.string().optional(),
  currency: z.string().length(3, 'Use a 3-letter currency code'),
  tax_amount: requiredAmount,
  tds_amount: requiredAmount,
  lines: z
    .array(
      z.object({
        item_id: z.string().optional(),
        variant_id: z.string().optional(),
        description: z.string().optional(),
        quantity: positiveAmount,
        unit: z.string().optional(),
        unit_price: requiredAmount,
        amount: optionalAmount,
        receive_stock: z.boolean(),
      }),
    )
    .min(1, 'Add at least one bill line'),
});

export const supplierPaymentFormSchema = z.object({
  supplier_id: z.string().min(1, 'Choose a supplier'),
  amount: positiveAmount,
  method: z.string().min(1, 'Choose a payment method'),
  paid_at: z.string().optional(),
  reference_no: z.string().max(40, 'Reference must be 40 characters or fewer').optional(),
  payment_number: z.string().max(40, 'Payment number must be 40 characters or fewer').optional(),
  note: z.string().max(500, 'Note must be 500 characters or fewer').optional(),
  allocations: z
    .array(
      z.object({
        bill_id: z.string().min(1, 'Choose a bill'),
        amount: positiveAmount,
      }),
    )
    .optional(),
  generate_receipt: z.boolean(),
});

export type SupplierFormValues = z.infer<typeof supplierFormSchema>;
export type SupplierItemFormValues = z.infer<typeof supplierItemFormSchema>;
export type SupplierPriceFormValues = z.infer<typeof supplierPriceFormSchema>;
export type SupplierBillFormValues = z.infer<typeof supplierBillFormSchema>;
export type SupplierPaymentFormValues = z.infer<typeof supplierPaymentFormSchema>;
