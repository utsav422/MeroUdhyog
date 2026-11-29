'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import { REALTIME_FALLBACK_POLL_MS } from '@/lib/realtime';
import { accountingKeys } from '../accounting/api';
import { customersKeys } from '../customers/api';
import { deliveriesKeys } from '../deliveries/api';
import { financeKeys } from '../finance/api';
import { ordersKeys } from '../orders/api';
import { predictionsKeys } from '../predictions/api';
import { inventoryKeys, productsKeys } from '../products/api';

export type KhataCustomerSummary = {
  customer_id: string;
  customer_name: string;
  phone: string | null;
  company: string | null;
  city: string | null;
  address: string | null;
  total_billed: string;
  total_paid: string;
  outstanding: string;
  order_count: number;
  last_payment_date: string | null;
  last_payment_amount: string | null;
  last_delivered_at: string | null;
  /** Optional credit ceiling; null means the customer is unlimited. */
  credit_limit: string | null;
  credit_used: string;
  credit_available: string | null;
  credit_utilization: string | null;
};

export type KhataOrder = {
  order_id: string;
  order_ref: string;
  created_at: string;
  status: string;
  source: string;
  delivered_at: string | null;
  total_amount: string;
  amount_paid: string;
  payment_status: string;
};

export type LedgerSort = 'asc' | 'desc';

export type LedgerEntry = {
  date: string;
  entry_type: 'invoice' | 'payment';
  ref: string | null;
  order_id: string | null;
  order_ref: string | null;
  invoice_number: string | null;
  payment_id: string | null;
  receipt_number: string | null;
  payer_bill_no: string | null;
  method: string | null;
  debit: string | null;
  credit: string | null;
  balance: string;
  balance_side: 'dr' | 'cr' | 'zero';
};

export type PaymentAllocation = {
  order_id: string;
  order_ref: string | null;
  amount_applied: string;
};

export type Payment = {
  id: string;
  customer_id: string | null;
  customer_name: string | null;
  amount: string;
  method: string;
  collected_by: string | null;
  collector_name: string | null;
  collected_at: string;
  note: string | null;
  payer_bill_no: string | null;
  receipt_number: string | null;
  status: string;
  voided_at: string | null;
  void_reason: string | null;
  allocations: PaymentAllocation[];
};

export type CustomerKhataDetail = {
  customer_id: string;
  customer_name: string;
  phone: string | null;
  email: string | null;
  company: string | null;
  city: string | null;
  address: string | null;
  total_billed: string;
  total_paid: string;
  outstanding: string;
  credit_limit: string | null;
  credit_used: string;
  credit_available: string | null;
  credit_utilization: string | null;
  last_delivered_at: string | null;
  orders: KhataOrder[];
  payments: Payment[];
  ledger: LedgerEntry[];
  ledger_total: number;
  ledger_total_debit: string;
  ledger_total_credit: string;
  ledger_closing_balance: string;
  ledger_closing_side: LedgerEntry['balance_side'];
};

export type RecordPaymentInput = {
  customer_id: string;
  amount: string;
  method: string;
  collected_at?: string | null;
  note?: string | null;
  payer_bill_no?: string | null;
  allocations?: { order_id: string; amount: string }[] | null;
  generate_receipt?: boolean;
};

export type DirectDeliveryItemInput = {
  product_id: string;
  variant_id: string;
  quantity: number;
  unit_price?: string | null;
};

export type DirectDeliveryInput = {
  items: DirectDeliveryItemInput[];
  delivery_address?: string | null;
  notes?: string | null;
  delivery_agent_id?: string | null;
  entered_at?: string | null;
  delivered_at: string;
  override_credit_limit?: boolean;
  payment?: {
    amount: string;
    method: string;
    collected_at?: string | null;
    note?: string | null;
    payer_bill_no?: string | null;
    generate_receipt?: boolean;
  } | null;
};

export type DirectDeliveryResult = {
  order_id: string;
  order_ref: string;
  order_status: string;
  source: string;
  total_amount: string;
  amount_paid: string;
  payment_status: string;
  delivery_id: string;
  delivered_at: string;
  payment: Payment | null;
};

export type Receipt = {
  id: string;
  receipt_number: string | null;
  customer_id: string | null;
  customer_name: string | null;
  amount: string;
  method: string;
  collected_at: string;
  note: string | null;
  payer_bill_no: string | null;
  collector_name: string | null;
  status: string;
  voided_at: string | null;
  void_reason: string | null;
  snapshot: Record<string, unknown> | null;
  allocations: PaymentAllocation[];
};

export type InvoiceItem = {
  product_name: string;
  variant_name: string | null;
  unit: string | null;
  quantity: string;
  unit_price: string;
  amount: string;
};

export type Invoice = {
  invoice_number: string;
  order_id: string;
  order_ref: string;
  created_at: string;
  status: string;
  payment_status: string;
  subtotal: string;
  tax_rate: string;
  tax_amount: string;
  total_amount: string;
  amount_paid: string;
  customer_id: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  customer_address: string | null;
  note: string | null;
  items: InvoiceItem[];
  snapshot: Record<string, unknown> | null;
};

export type ImageAsset = { mime: string; data_url: string };

export type BillLayoutAlign = 'left' | 'center' | 'right';

export type BillLayoutBlock = {
  id: string;
  label: string;
  applies: string[];
  alignable: boolean;
  enabled: Record<string, boolean>;
  align: BillLayoutAlign;
};

export type BillLayout = { blocks: BillLayoutBlock[] };

export type BillDocType = 'invoice' | 'receipt';

export type BillLayoutPreset = {
  id: string;
  name: string;
  layout: BillLayout;
  is_default_invoice: boolean;
  is_default_receipt: boolean;
  updated_at: string;
};

export type BillTemplate = {
  business_name: string;
  tax_id: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  footer_note: string | null;
  invoice_number_prefix: string;
  receipt_number_prefix: string;
  next_invoice_number: number;
  next_receipt_number: number;
  logo: ImageAsset | null;
  signature: ImageAsset | null;
};

export type BillTemplateUpdate = {
  business_name?: string | null;
  tax_id?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  footer_note?: string | null;
  invoice_number_prefix?: string | null;
  receipt_number_prefix?: string | null;
};

export const khataKeys = {
  all: ['khata'] as const,
  customers: () => [...khataKeys.all, 'customers'] as const,
  customer: (id: string) => [...khataKeys.all, 'customers', id] as const,
  receipt: (id: string) => [...khataKeys.all, 'receipts', id] as const,
  template: () => [...khataKeys.all, 'template'] as const,
  invoice: (orderId: string) => [...khataKeys.all, 'invoice', orderId] as const,
  layouts: (docType?: BillDocType) =>
    docType
      ? ([...khataKeys.all, 'layouts', docType] as const)
      : ([...khataKeys.all, 'layouts'] as const),
};

export type KhataCustomerFilters = {
  search?: string | null;
  city?: string | null;
  balanceStatus?: string | null;
  dateFrom?: string | null;
  dateTo?: string | null;
};

export type KhataLedgerFilters = {
  dateFrom?: string | null;
  dateTo?: string | null;
  entryType?: string | null;
  method?: string | null;
  search?: string | null;
  ledgerLimit?: number | null;
  ledgerOffset?: number;
  ledgerSort?: LedgerSort;
};

function appendParams(params: URLSearchParams, values: Record<string, string | number | null | undefined>) {
  for (const [key, value] of Object.entries(values)) {
    if (value !== null && value !== undefined && value !== '') {
      params.set(key, String(value));
    }
  }
}

export function useKhataCustomers(filters: KhataCustomerFilters = {}) {
  const params = new URLSearchParams();
  appendParams(params, {
    search: filters.search,
    city: filters.city,
    balance_status: filters.balanceStatus,
    date_from: filters.dateFrom,
    date_to: filters.dateTo,
  });
  const suffix = params.toString();
  return useQuery({
    queryKey: [...khataKeys.customers(), filters],
    queryFn: () => apiClient.get<KhataCustomerSummary[]>(`/khata/customers${suffix ? `?${suffix}` : ''}`),
    placeholderData: keepPreviousData,
    refetchInterval: REALTIME_FALLBACK_POLL_MS,
    refetchIntervalInBackground: false,
  });
}

export function useCustomerKhata(
  id: string | null,
  filtersOrEnabled: KhataLedgerFilters | boolean = {},
  enabled = true,
) {
  const filters = typeof filtersOrEnabled === 'boolean' ? {} : filtersOrEnabled;
  const isEnabled = typeof filtersOrEnabled === 'boolean' ? filtersOrEnabled : enabled;
  const params = new URLSearchParams();
  appendParams(params, {
    date_from: filters.dateFrom,
    date_to: filters.dateTo,
    entry_type: filters.entryType,
    method: filters.method,
    search: filters.search,
    ledger_limit: filters.ledgerLimit,
    ledger_offset: filters.ledgerOffset,
    ledger_sort: filters.ledgerSort,
  });
  const suffix = params.toString();
  return useQuery({
    queryKey: [...khataKeys.customer(id ?? ''), filters],
    queryFn: () => apiClient.get<CustomerKhataDetail>(`/khata/customers/${id}${suffix ? `?${suffix}` : ''}`),
    enabled: isEnabled && !!id,
    placeholderData: keepPreviousData,
    refetchInterval: REALTIME_FALLBACK_POLL_MS,
    refetchIntervalInBackground: false,
  });
}

export function useCustomerFullLedger(id: string | null, enabled = true) {
  return useQuery({
    queryKey: [...khataKeys.customer(id ?? ''), 'full-ledger'],
    queryFn: () => apiClient.get<CustomerKhataDetail>(`/khata/customers/${id}?ledger_sort=asc`),
    enabled: enabled && !!id,
    placeholderData: keepPreviousData,
    refetchInterval: REALTIME_FALLBACK_POLL_MS,
    refetchIntervalInBackground: false,
  });
}

export function useReceipt(id: string) {
  return useQuery({
    queryKey: khataKeys.receipt(id),
    queryFn: () => apiClient.get<Receipt>(`/khata/receipts/${id}`),
    enabled: !!id,
  });
}

export function useInvoice(orderId: string) {
  return useQuery({
    queryKey: khataKeys.invoice(orderId),
    queryFn: () => apiClient.get<Invoice>(`/khata/orders/${orderId}/invoice`),
    enabled: !!orderId,
  });
}

export function useRecordPayment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: RecordPaymentInput) => apiClient.post<Payment>('/khata/payments', input),
    onSuccess: (_data, variables) => {
      // Refresh every khata-scoped query (customers, customer detail, the
      // global payments list) plus any order balances it touched.
      qc.invalidateQueries({ queryKey: khataKeys.all });
      qc.invalidateQueries({ queryKey: ordersKeys.all });
      void variables;
    },
  });
}

export function useCreateDirectDelivery() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ customerId, input }: { customerId: string; input: DirectDeliveryInput }) =>
      apiClient.post<DirectDeliveryResult>(
        `/khata/customers/${customerId}/delivered-orders`,
        input,
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: khataKeys.all });
      qc.invalidateQueries({ queryKey: ordersKeys.all });
      qc.invalidateQueries({ queryKey: deliveriesKeys.all });
      qc.invalidateQueries({ queryKey: productsKeys.all });
      qc.invalidateQueries({ queryKey: inventoryKeys.all });
      qc.invalidateQueries({ queryKey: accountingKeys.all });
      qc.invalidateQueries({ queryKey: financeKeys.all });
      qc.invalidateQueries({ queryKey: customersKeys.all });
      qc.invalidateQueries({ queryKey: predictionsKeys.all });
    },
  });
}

export function useVoidPayment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ paymentId, reason }: { paymentId: string; reason: string }) =>
      apiClient.post<Payment>(`/khata/payments/${paymentId}/void`, { reason }),
    onSuccess: (_data, variables) => {
      qc.invalidateQueries({ queryKey: khataKeys.all });
      qc.invalidateQueries({ queryKey: ordersKeys.all });
      void variables;
    },
  });
}

export function useBillTemplate() {
  return useQuery({
    queryKey: khataKeys.template(),
    queryFn: () => apiClient.get<BillTemplate>('/khata/settings/bill-template'),
  });
}

export function useUpdateBillTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: BillTemplateUpdate) =>
      apiClient.put<BillTemplate>('/khata/settings/bill-template', input),
    onSuccess: () => qc.invalidateQueries({ queryKey: khataKeys.template() }),
  });
}

export function useUploadTemplateImage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ kind, file }: { kind: 'logo' | 'signature'; file: File }) =>
      apiClient.upload<BillTemplate>(`/khata/settings/bill-template/${kind}`, file),
    onSuccess: () => qc.invalidateQueries({ queryKey: khataKeys.template() }),
  });
}

export function useBillLayouts(docType?: BillDocType) {
  return useQuery({
    queryKey: khataKeys.layouts(docType),
    queryFn: () => apiClient.get<BillLayoutPreset[]>('/khata/settings/bill-layouts'),
  });
}

/**
 * The saved layout every invoice/receipt in the app currently renders with.
 * Resolution mirrors the backend: the tenant's default preset for that
 * document type, falling back to the (lazily seeded) Standard preset.
 */
export function useDefaultBillLayout(docType: BillDocType) {
  const query = useBillLayouts();
  const presets = query.data ?? [];

  const preset =
    presets.find((p) => (docType === 'invoice' ? p.is_default_invoice : p.is_default_receipt)) ??
    presets[0] ??
    null;

  return {
    ...query,
    preset,
    layout: preset?.layout ?? null,
  };
}

export function useCreateBillLayout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { name: string; layout: BillLayout }) =>
      apiClient.post<BillLayoutPreset>('/khata/settings/bill-layouts', input),
    onSuccess: () => qc.invalidateQueries({ queryKey: khataKeys.all }),
  });
}

export function useUpdateBillLayout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...input }: { id: string; name?: string; layout?: BillLayout }) =>
      apiClient.put<BillLayoutPreset>(`/khata/settings/bill-layouts/${id}`, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: khataKeys.all }),
  });
}

export function useDeleteBillLayout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiClient.delete<void>(`/khata/settings/bill-layouts/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: khataKeys.all }),
  });
}

export function useSetDefaultBillLayout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, docType }: { id: string; docType: BillDocType }) =>
      apiClient.post<BillLayoutPreset>(`/khata/settings/bill-layouts/${id}/default`, {
        doc_type: docType,
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: khataKeys.all }),
  });
}

export function downloadReceiptPdf(receiptId: string) {
  return apiClient.download(`/khata/receipts/${receiptId}/pdf`, `receipt-${receiptId.slice(0, 8)}.pdf`);
}

export function downloadInvoicePdf(orderId: string) {
  return apiClient.download(`/khata/orders/${orderId}/invoice/pdf`, `invoice-${orderId.slice(0, 8)}.pdf`);
}