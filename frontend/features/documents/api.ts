'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';

export type DocumentRow = {
  id: string;
  tenant_id: string;
  name: string;
  document_type: string | null;
  reference_number: string | null;
  renew_date: string | null;
  notes: string | null;
  renewed_at: string | null;
  is_active: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type DocumentCreateInput = {
  name: string;
  document_type?: string | null;
  reference_number?: string | null;
  renew_date?: string | null;
  notes?: string | null;
};

const keys = {
  all: ['documents'] as const,
  list: () => [...keys.all, 'list'] as const,
};

export function useDocuments() {
  return useQuery({
    queryKey: keys.list(),
    queryFn: () => apiClient.get<DocumentRow[]>('/documents?limit=200&offset=0'),
  });
}

export function useCreateDocument() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: DocumentCreateInput) => apiClient.post<DocumentRow>('/documents', payload),
    onSuccess: () => void qc.invalidateQueries({ queryKey: keys.all }),
  });
}

export function useUpdateDocument() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...payload }: DocumentCreateInput & { id: string }) =>
      apiClient.patch<DocumentRow>(`/documents/${id}`, payload),
    onSuccess: () => void qc.invalidateQueries({ queryKey: keys.all }),
  });
}

export function useRenewDocument() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiClient.post<DocumentRow>(`/documents/${id}/renewed`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.all });
      void qc.invalidateQueries({ queryKey: ['notifications'] });
    },
  });
}

export function useDeleteDocument() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiClient.delete<void>(`/documents/${id}`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.all });
      void qc.invalidateQueries({ queryKey: ['notifications'] });
    },
  });
}
