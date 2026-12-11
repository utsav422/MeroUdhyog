'use client';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';

export type LedgerSort = 'asc' | 'desc';

export type Supplier = {
  id: string;
  tenant_id?: string;
  name: string;
  email: string | null;
  contact_number: string | null;
  phone: string | null;
  pan_no: string | null;
  vat_no: string | null;
  company: string | null;
  address: string | null;
  city: string | null;
  payment_terms_days: number;
  credit_limit: string | null;
  notes: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type SupplierSummary = Supplier & {
  total_billed: string;
  total_paid: string;
  outstanding: string;
  advance: string;
  bill_count: number;
  last_bill_date: string | null;
  last_payment_date: string | null;
  last_payment_amount: string | null;
};

export type SupplierItem = {
  id: string;
  supplier_id: string;
  name: string;
  sku: string | null;
  unit: string | null;
  description: string | null;
  variant_id: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  current_price: string | null;
  next_price: string | null;
  next_effective_from: string | null;
  price_count: number;
  price_history: SupplierPrice[];
};

export type SupplierPrice = {
  id: string;
  item_id: string;
  price: string;
  currency: string;
  effective_from: string;
  effective_to: string | null;
  is_active: boolean;
  note: string | null;
  created_at: string;
};

export type SupplierBillLine = {
  id: string;
  bill_id: string;
  item_id: string | null;
  variant_id: string | null;
  description: string;
  quantity: string;
  unit: string | null;
  unit_price: string;
  amount: string;
  receive_stock: boolean;
  price_id: string | null;
};

export type SupplierBill = {
  id: string;
  supplier_id: string;
  bill_number: string;
  bill_type: string;
  bill_date: string;
  due_date: string | null;
  description: string | null;
  currency: string;
  subtotal: string;
  tax_amount: string;
  tds_amount: string;
  total_amount: string;
  amount_paid: string;
  payment_status: string;
  external_id: string | null;
  created_at: string;
  lines: SupplierBillLine[];
};

export type SupplierPaymentAllocation = {
  bill_id: string;
  bill_number: string | null;
  amount_applied: string;
};

export type SupplierPayment = {
  id: string;
  supplier_id: string;
  amount: string;
  method: string;
  method_label: string | null;
  paid_at: string;
  reference_no: string | null;
  payment_number: string | null;
  note: string | null;
  paid_by: string | null;
  payer_name: string | null;
  status: string;
  voided_at: string | null;
  void_reason: string | null;
  allocations: SupplierPaymentAllocation[];
};

export type SupplierPaymentList = {
  items: SupplierPayment[];
  total: number;
  total_amount: string;
  limit: number;
  offset: number;
};

export type SupplierLedgerEntry = {
  date: string;
  entry_type: string;
  ref: string | null;
  bill_id: string | null;
  bill_number: string | null;
  bill_type: string | null;
  payment_id: string | null;
  payment_number: string | null;
  reference_no: string | null;
  method: string | null;
  debit: string | null;
  credit: string | null;
  balance: string;
  balance_side: 'dr' | 'cr' | 'zero';
};

export type SupplierItemAnalytics = {
  item_id: string;
  name: string;
  unit: string | null;
  currency: string;
  current_price: string | null;
  price_history: { date: string; price: string }[];
  spend_history: { date: string; amount: string; quantity: string; orders: number }[];
  total_spend: string;
  total_quantity: string;
  purchase_count: number;
};

export type SupplierDetail = SupplierSummary & {
  items: SupplierItem[];
  bills: SupplierBill[];
  payments: SupplierPayment[];
  ledger: SupplierLedgerEntry[];
  ledger_total: number;
  ledger_total_debit: string;
  ledger_total_credit: string;
  ledger_closing_balance: string;
  ledger_closing_side: SupplierLedgerEntry['balance_side'];
};

export type SupplierInput = {
  name: string;
  email?: string | null;
  contact_number?: string | null;
  phone?: string | null;
  pan_no?: string | null;
  vat_no?: string | null;
  company?: string | null;
  address?: string | null;
  city?: string | null;
  payment_terms_days?: number;
  credit_limit?: number | string | null;
  notes?: string | null;
  is_active?: boolean;
};

export type SupplierItemInput = {
  name: string;
  sku?: string | null;
  unit?: string | null;
  description?: string | null;
  variant_id?: string | null;
  is_active?: boolean;
  price?: number | string | null;
  initial_price?: number | string | null;
  effective_from?: string | null;
  note?: string | null;
};

export type SupplierPriceInput = {
  price: number | string;
  effective_from?: string | null;
  note?: string | null;
  is_active?: boolean | null;
};

export type SupplierBillLineInput = {
  item_id?: string | null;
  variant_id?: string | null;
  description?: string | null;
  quantity: number | string;
  unit?: string | null;
  unit_price: number | string;
  amount?: number | string | null;
  receive_stock?: boolean;
};

export type SupplierBillInput = {
  supplier_id: string;
  bill_number: string;
  bill_type: 'purchase' | 'expense';
  bill_date?: string | null;
  due_date?: string | null;
  description?: string | null;
  currency?: string;
  tax_amount?: number | string;
  tds_amount?: number | string;
  lines: SupplierBillLineInput[];
};

export type SupplierBillUpdateInput = Partial<Omit<SupplierBillInput, 'supplier_id'>>;

export type SupplierPaymentInput = {
  supplier_id: string;
  amount: number | string;
  method: string;
  paid_at?: string | null;
  reference_no?: string | null;
  payment_number?: string | null;
  note?: string | null;
  allocations?: { bill_id: string; amount: number | string }[] | null;
  generate_receipt?: boolean;
};

export type SupplierFilters = {
  search?: string | null;
  city?: string | null;
  balanceStatus?: string | null;
};

export type SupplierLedgerFilters = {
  dateFrom?: string | null;
  dateTo?: string | null;
  entryType?: string | null;
  method?: string | null;
  search?: string | null;
  ledgerLimit?: number | null;
  ledgerOffset?: number;
  ledgerSort?: LedgerSort;
};

export type SupplierPaymentFilters = {
  supplierId?: string | null;
  method?: string | null;
  status?: string | null;
  search?: string | null;
  dateFrom?: string | null;
  dateTo?: string | null;
  limit?: number | null;
  offset?: number;
};

function appendParams(params: URLSearchParams, values: Record<string, string | number | null | undefined>) {
  for (const [key, value] of Object.entries(values)) {
    if (value !== null && value !== undefined && value !== '') {
      params.set(key, String(value));
    }
  }
}

export const suppliersKeys = {
  all: ['suppliers'] as const,
  list: (query = '') => [...suppliersKeys.all, 'list', query] as const,
  detail: (id: string, query = '') => [...suppliersKeys.all, 'detail', id, query] as const,
  items: (id: string) => [...suppliersKeys.all, 'items', id] as const,
  prices: (supplierId: string, itemId: string) =>
    [...suppliersKeys.all, 'prices', supplierId, itemId] as const,
  analytics: (supplierId: string, itemId: string) =>
    [...suppliersKeys.all, 'analytics', supplierId, itemId] as const,
  bills: (id: string) => [...suppliersKeys.all, 'bills', id] as const,
  payments: (query = '') => [...suppliersKeys.all, 'payments', query] as const,
};

export function useSuppliers(filters: SupplierFilters = {}) {
  const params = new URLSearchParams();
  appendParams(params, {
    search: filters.search,
    city: filters.city,
    balance_status: filters.balanceStatus,
  });
  const query = params.toString();
  return useQuery({
    queryKey: suppliersKeys.list(query),
    queryFn: () => apiClient.get<SupplierSummary[]>(`/suppliers${query ? `?${query}` : ''}`),
    placeholderData: keepPreviousData,
  });
}

export function useSupplier(
  id: string | null,
  filters: SupplierLedgerFilters = {},
  enabled = true,
) {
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
  const query = params.toString();
  return useQuery({
    queryKey: suppliersKeys.detail(id ?? '', query),
    queryFn: () => apiClient.get<SupplierDetail>(`/suppliers/${id}${query ? `?${query}` : ''}`),
    enabled: enabled && !!id,
    placeholderData: keepPreviousData,
  });
}

export function useSupplierItems(supplierId: string | null, enabled = true) {
  return useQuery({
    queryKey: suppliersKeys.items(supplierId ?? ''),
    queryFn: () => apiClient.get<SupplierItem[]>(`/suppliers/${supplierId}/items`),
    enabled: enabled && !!supplierId,
  });
}

export function useSupplierPrices(
  supplierId: string | null,
  itemId: string | null,
  enabled = true,
) {
  return useQuery({
    queryKey: suppliersKeys.prices(supplierId ?? '', itemId ?? ''),
    queryFn: () =>
      apiClient.get<SupplierPrice[]>(`/suppliers/${supplierId}/items/${itemId}/prices`),
    enabled: enabled && !!supplierId && !!itemId,
  });
}

export function useSupplierItemAnalytics(
  supplierId: string | null,
  itemId: string | null,
  enabled = true,
) {
  return useQuery({
    queryKey: suppliersKeys.analytics(supplierId ?? '', itemId ?? ''),
    queryFn: () =>
      apiClient.get<SupplierItemAnalytics>(
        `/suppliers/${supplierId}/items/${itemId}/analytics`,
      ),
    enabled: enabled && !!supplierId && !!itemId,
  });
}

export function useSupplierBills(supplierId: string | null, enabled = true) {
  return useQuery({
    queryKey: suppliersKeys.bills(supplierId ?? ''),
    queryFn: () => apiClient.get<SupplierBill[]>(`/suppliers/${supplierId}/bills`),
    enabled: enabled && !!supplierId,
  });
}

export function useSupplierPayments(filters: SupplierPaymentFilters = {}) {
  const params = new URLSearchParams();
  appendParams(params, {
    supplier_id: filters.supplierId,
    method: filters.method,
    status: filters.status,
    search: filters.search,
    date_from: filters.dateFrom,
    date_to: filters.dateTo,
    limit: filters.limit,
    offset: filters.offset,
  });
  const query = params.toString();
  return useQuery({
    queryKey: suppliersKeys.payments(query),
    queryFn: () =>
      apiClient.get<SupplierPaymentList>(`/suppliers/payments${query ? `?${query}` : ''}`),
    placeholderData: keepPreviousData,
  });
}

export function useCreateSupplier() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: SupplierInput) => apiClient.post<Supplier>('/suppliers', input),
    onSuccess: () => qc.invalidateQueries({ queryKey: suppliersKeys.all }),
  });
}

export function useUpdateSupplier() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: SupplierInput }) =>
      apiClient.put<Supplier>(`/suppliers/${id}`, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: suppliersKeys.all }),
  });
}

export function useDeleteSupplier() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiClient.delete<void>(`/suppliers/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: suppliersKeys.all }),
  });
}

export function useCreateSupplierItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ supplierId, input }: { supplierId: string; input: SupplierItemInput }) =>
      apiClient.post<SupplierItem>(`/suppliers/${supplierId}/items`, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: suppliersKeys.all }),
  });
}

export function useUpdateSupplierItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      supplierId,
      itemId,
      input,
    }: {
      supplierId: string;
      itemId: string;
      input: SupplierItemInput;
    }) => apiClient.put<SupplierItem>(`/suppliers/${supplierId}/items/${itemId}`, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: suppliersKeys.all }),
  });
}

export function useDeleteSupplierItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ supplierId, itemId }: { supplierId: string; itemId: string }) =>
      apiClient.delete<void>(`/suppliers/${supplierId}/items/${itemId}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: suppliersKeys.all }),
  });
}

export function useCreateSupplierPrice() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      supplierId,
      itemId,
      input,
    }: {
      supplierId: string;
      itemId: string;
      input: SupplierPriceInput;
    }) => apiClient.post<SupplierPrice>(`/suppliers/${supplierId}/items/${itemId}/prices`, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: suppliersKeys.all }),
  });
}

export function useActivateSupplierPrice() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ supplierId, itemId, priceId }: { supplierId: string; itemId: string; priceId: string }) =>
      apiClient.post<SupplierPrice>(`/suppliers/${supplierId}/items/${itemId}/prices/${priceId}/activate`),
    onSuccess: () => qc.invalidateQueries({ queryKey: suppliersKeys.all }),
  });
}

export function useDeleteSupplierPrice() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ supplierId, itemId, priceId }: { supplierId: string; itemId: string; priceId: string }) =>
      apiClient.delete<void>(`/suppliers/${supplierId}/items/${itemId}/prices/${priceId}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: suppliersKeys.all }),
  });
}

export function useCreateSupplierBill() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: SupplierBillInput) => apiClient.post<SupplierBill>('/suppliers/bills', input),
    onSuccess: () => qc.invalidateQueries({ queryKey: suppliersKeys.all }),
  });
}

export function useUpdateSupplierBill() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ billId, input }: { billId: string; input: SupplierBillUpdateInput }) =>
      apiClient.put<SupplierBill>(`/suppliers/bills/${billId}`, input),
    onSuccess: () => qc.invalidateQueries({ queryKey: suppliersKeys.all }),
  });
}

export function useDeleteSupplierBill() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (billId: string) => apiClient.delete<void>(`/suppliers/bills/${billId}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: suppliersKeys.all }),
  });
}

export function useRecordSupplierPayment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: SupplierPaymentInput) =>
      apiClient.post<SupplierPayment>('/suppliers/payments', input),
    onSuccess: () => qc.invalidateQueries({ queryKey: suppliersKeys.all }),
  });
}

export function useVoidSupplierPayment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ paymentId, reason }: { paymentId: string; reason: string }) =>
      apiClient.post<SupplierPayment>(`/suppliers/payments/${paymentId}/void`, { reason }),
    onSuccess: () => qc.invalidateQueries({ queryKey: suppliersKeys.all }),
  });
}

export function useDeleteSupplierPayment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (paymentId: string) => apiClient.delete<void>(`/suppliers/payments/${paymentId}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: suppliersKeys.all }),
  });
}
