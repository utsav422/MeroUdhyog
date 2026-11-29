'use client';

import { useMemo, useState } from 'react';
import { Button } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { PencilSimple, Plus, Package, Trash } from '@phosphor-icons/react';
import {
  DataTable,
  FilterBar,
  PaginationBar,
  PageHeader,
} from '@/components/shared';
import type { Column, Filters, SortState } from '@/components/shared';
import { apiClient } from '@/lib/api-client';
import { formatDate, formatMoney } from '@/lib/format';
import { suppliersKeys, useSuppliers } from '../api';
import type { SupplierSummary } from '../api';

const BALANCE_FILTERS = [
  { value: 'owing', label: 'Owing' },
  { value: 'advance', label: 'In advance' },
  { value: 'none', label: 'No bills' },
];

export default function SuppliersPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [city, setCity] = useState<string | null>(null);
  const [balanceStatus, setBalanceStatus] = useState<string | null>(null);
  const [sort, setSort] = useState<SortState>({ field: 'name', direction: 'asc' });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const suppliersQuery = useSuppliers({ search, city, balanceStatus });
  const deleteSupplier = useMutation({
    mutationFn: (supplier: SupplierSummary) => apiClient.delete<void>(`/suppliers/${supplier.id}`),
    onSuccess: (_data, supplier) => {
      notifications.show({
        color: 'success',
        title: 'Supplier deleted',
        message: supplier.name,
      });
      qc.invalidateQueries({ queryKey: suppliersKeys.all });
    },
    onError: (error) => {
      notifications.show({
        color: 'red',
        title: 'Delete failed',
        message: error instanceof Error ? error.message : 'Something went wrong',
      });
    },
  });

  const filtered = useMemo(() => {
    const rows = [...(suppliersQuery.data ?? [])];
    const dir = sort.direction === 'asc' ? 1 : -1;
    const numeric = new Set(['outstanding', 'total_billed', 'bill_count']);
    rows.sort((a, b) => {
      const av = a[sort.field as keyof SupplierSummary] ?? '';
      const bv = b[sort.field as keyof SupplierSummary] ?? '';
      if (numeric.has(sort.field)) return (Number(av) - Number(bv)) * dir;
      return String(av).localeCompare(String(bv)) * dir;
    });
    return rows;
  }, [suppliersQuery.data, sort]);

  const paged = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, page, pageSize]);

  const cities = useMemo(() => {
    const values = new Set<string>();
    for (const supplier of suppliersQuery.data ?? []) {
      if (supplier.city) values.add(supplier.city);
    }
    return [...values].sort((a, b) => a.localeCompare(b)).map((value) => ({ value, label: value }));
  }, [suppliersQuery.data]);

  const columns: Column<SupplierSummary>[] = [
    {
      key: 'name',
      header: 'Supplier',
      sortable: true,
      render: (s) => (
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-50 text-sm font-bold text-brand-600">
            {s.name.charAt(0).toUpperCase()}
          </div>
          <button
            type="button"
            onClick={() => router.push(`/suppliers/${s.id}`)}
            className="text-left font-medium text-zinc-800 hover:text-brand-700"
          >
            {s.name}
            {s.company ? <div className="text-xs font-normal text-zinc-400">{s.company}</div> : null}
          </button>
        </div>
      ),
    },
    {
      key: 'contact',
      header: 'Contact',
      render: (s) => (
        <div className="text-sm">
          <div>{s.email || s.contact_number || '—'}</div>
          {s.phone && <div className="text-xs text-zinc-400">{s.phone}</div>}
        </div>
      ),
    },
    { key: 'city', header: 'City', sortable: true, render: (s) => s.city || '—' },
    {
      key: 'outstanding',
      header: 'Balance',
      sortable: true,
      align: 'right',
      render: (s) => {
        const outstanding = Number(s.outstanding);
        return outstanding < 0 ? (
          <div className="text-success-700">
            <div className="font-semibold">{formatMoney(Math.abs(outstanding))}</div>
            <div className="text-xs">Advance</div>
          </div>
        ) : (
          <div className={outstanding > 0 ? 'text-danger-700' : 'text-zinc-500'}>
            <div className="font-semibold">{formatMoney(outstanding)}</div>
            <div className="text-xs">{outstanding > 0 ? 'Payable' : 'Settled'}</div>
          </div>
        );
      },
    },
    {
      key: 'bill_count',
      header: 'Bills',
      sortable: true,
      align: 'right',
      render: (s) => s.bill_count,
    },
    {
      key: 'last_bill_date',
      header: 'Last bill',
      sortable: true,
      render: (s) => (s.last_bill_date ? formatDate(s.last_bill_date) : '—'),
    },
    {
      key: 'status',
      header: 'Status',
      render: (s) => (
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
            s.is_active ? 'bg-success-50 text-success-700' : 'bg-zinc-100 text-zinc-500'
          }`}
        >
          <span className={`h-1.5 w-1.5 rounded-full ${s.is_active ? 'bg-success-500' : 'bg-zinc-400'}`} />
          {s.is_active ? 'Active' : 'Inactive'}
        </span>
      ),
    },
  ];

  const rowActions = [
    {
      label: 'View details',
      icon: <Package size={16} />,
      onClick: (s: SupplierSummary) => router.push(`/suppliers/${s.id}`),
    },
    {
      label: 'Edit',
      icon: <PencilSimple size={16} />,
      onClick: (s: SupplierSummary) => router.push(`/suppliers/${s.id}/edit`),
    },
    {
      label: 'Delete',
      icon: <Trash size={16} />,
      color: 'red',
      onClick: (s: SupplierSummary) => {
        if (window.confirm(`Delete supplier ${s.name}? This cannot be undone.`)) {
          deleteSupplier.mutate(s);
        }
      },
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Suppliers"
        subtitle="Manage supplier accounts, bills, payments and price history"
        actions={
          <Button
            leftSection={<Plus size={16} weight="bold" />}
            onClick={() => router.push('/suppliers/new')}
            className="shadow-sm shadow-brand-200"
          >
            Add supplier
          </Button>
        }
      />

      <FilterBar
        searchValue={search}
        onSearchChange={(value) => {
          setSearch(value);
          setPage(1);
        }}
        searchPlaceholder="Search suppliers…"
        filterDefs={[
          { type: 'select', key: 'city', label: 'City', placeholder: 'All cities', options: cities },
          {
            type: 'select',
            key: 'balanceStatus',
            label: 'Balance',
            placeholder: 'All balances',
            options: BALANCE_FILTERS,
          },
        ]}
        filterValues={{ city, balanceStatus } as Filters}
        onFiltersChange={(filters) => {
          setCity((filters.city as string | null) ?? null);
          setBalanceStatus((filters.balanceStatus as string | null) ?? null);
          setPage(1);
        }}
        onClear={() => {
          setSearch('');
          setCity(null);
          setBalanceStatus(null);
          setPage(1);
        }}
        hasActiveFilters={!!city || !!balanceStatus}
      />

      <DataTable
        columns={columns}
        data={paged}
        loading={suppliersQuery.isLoading}
        error={suppliersQuery.isError}
        retry={() => suppliersQuery.refetch()}
        isPermissionDenied={(suppliersQuery.error as { status?: number } | undefined)?.status === 403}
        sortState={sort}
        onSortChange={(next) => {
          setSort(next);
          setPage(1);
        }}
        rowActions={rowActions}
        getRowId={(s) => s.id}
        minWidth={900}
        emptyTitle="No suppliers found"
        emptyDescription="Add your first supplier to start tracking bills and payments."
      />

      <PaginationBar
        page={page}
        pageSize={pageSize}
        total={filtered.length}
        onPageChange={setPage}
        onPageSizeChange={(size) => {
          setPageSize(size);
          setPage(1);
        }}
      />
    </div>
  );
}
