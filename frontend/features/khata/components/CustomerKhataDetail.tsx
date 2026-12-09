'use client';

import { useState } from 'react';
import type { ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { Button, Group, Modal, Select, Table, Tabs, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import {
  ArrowLeft,
  Bank,
  CashRegister,
  CreditCard,
  DownloadSimple,
  FilePdf,
  HandCoins,
  ArrowsOut,
  Printer,
  Truck,
  XCircle,
} from '@phosphor-icons/react';
import {
  CreditLimitBar,
  EmptyState,
  ErrorState,
  FilterBar,
  LoadingState,
  PaginationBar,
  PageHeader,
  ResponsiveTable,
  StatusBadge,
} from '@/components/shared';
import type { DateRangeValue, Filters } from '@/components/shared';
import { EMPTY_DATE_RANGE, dateRangeToApi } from '@/components/shared';
import { useSession } from '@/lib/providers';
import { formatDate, formatDateTime, formatMoney } from '@/lib/format';

function toIsoDate(d: Date | null | undefined) {
  if (!d) return undefined;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
import { PAYMENT_METHODS, paymentMethodLabel } from '../constants';
import {
  downloadReceiptPdf,
  useCustomerFullLedger,
  useCustomerKhata,
  useVoidPayment,
} from '../api';
import type { Payment } from '../api';
import RecordPaymentModal from './RecordPaymentModal';
import DirectDeliveryModal from './DirectDeliveryModal';
import LedgerTable from './LedgerTable';
import PdfPreviewModal from './PdfPreviewModal';
import PrintLetterhead from './PrintLetterhead';

function methodIcon(method: string) {
  const icons: Record<string, ReactNode> = {
    cash: <CashRegister size={18} weight="duotone" />,
    bank_transfer: <Bank size={18} weight="duotone" />,
    esewa: <CreditCard size={18} weight="duotone" />,
    khalti: <CreditCard size={18} weight="duotone" />,
    cheque: <Bank size={18} weight="duotone" />,
    other: <HandCoins size={18} weight="duotone" />,
  };
  return icons[method] ?? <HandCoins size={18} weight="duotone" />;
}

function SummaryCard({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: 'default' | 'success' | 'danger';
}) {
  const toneClass =
    tone === 'success'
      ? 'text-success-700'
      : tone === 'danger'
        ? 'text-danger-700'
        : 'text-zinc-900';
  return (
    <div className="rounded-2xl border border-zinc-100 bg-white p-5 shadow-sm">
      <Text size="xs" c="dimmed" fw={500}>
        {label}
      </Text>
      <Text fw={700} size="xl" className={`mt-1 ${toneClass}`}>
        {value}
      </Text>
      {hint && <Text size="xs" c="dimmed" className="mt-0.5">{hint}</Text>}
    </div>
  );
}

export default function CustomerKhataDetail({ customerId }: { customerId: string }) {
  const router = useRouter();
  const session = useSession();
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [ledgerDate, setLedgerDate] = useState<DateRangeValue>(EMPTY_DATE_RANGE);
  const [ledgerType, setLedgerType] = useState<string | null>(null);
  const [ledgerMethod, setLedgerMethod] = useState<string | null>(null);
  const [ledgerPage, setLedgerPage] = useState(1);
  const [ledgerPageSize, setLedgerPageSize] = useState(10);
  const [activeTab, setActiveTab] = useState<string | null>('ledger');
  const [orderStatusFilter, setOrderStatusFilter] = useState<string | null>(null);
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<string | null>(null);
  const [ledgerExpanded, setLedgerExpanded] = useState(false);
  const ledgerRange = dateRangeToApi(ledgerDate);
  const detailQuery = useCustomerKhata(customerId, {
    dateFrom: ledgerRange.from,
    dateTo: ledgerRange.to,
    entryType: ledgerType,
    method: ledgerMethod,
    search: ledgerSearch,
    ledgerLimit: ledgerPageSize,
    ledgerOffset: (ledgerPage - 1) * ledgerPageSize,
    ledgerSort: 'desc',
  });
  const fullLedgerQuery = useCustomerFullLedger(ledgerExpanded ? customerId : null);
  const [printLedger, setPrintLedger] = useState(false);
  const printLedgerQuery = useCustomerKhata(customerId, {
    dateFrom: toIsoDate(ledgerDate.from),
    dateTo: toIsoDate(ledgerDate.to),
    entryType: ledgerType ?? undefined,
    method: ledgerMethod ?? undefined,
    search: ledgerSearch || undefined,
    ledgerLimit: 10000,
    ledgerOffset: 0,
    ledgerSort: 'asc',
  }, printLedger);
  const voidPayment = useVoidPayment();
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [directDeliveryOpen, setDirectDeliveryOpen] = useState(false);
  const [invoicePreview, setInvoicePreview] = useState<{
    orderId: string;
    orderRef: string;
  } | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<{
    paymentId: string;
    receiptNumber: string | null;
  } | null>(null);

  const detail = detailQuery.data;
  if (detailQuery.isLoading) return <LoadingState />;
  if (detailQuery.isError && !detail) return <ErrorState retry={() => detailQuery.refetch()} />;
  if (!detail) return null;

  const ledgerFiltersActive =
    !!ledgerSearch || !!ledgerType || !!ledgerMethod || ledgerDate.mode !== 'all';
  const filteredBilled = Number(detail.ledger_total_debit ?? detail.total_billed);
  const filteredPaid = Number(detail.ledger_total_credit ?? detail.total_paid);
  const filteredOutstanding =
    detail.ledger_closing_side === 'cr'
      ? -Number(detail.ledger_closing_balance ?? 0)
      : Number(detail.ledger_closing_balance ?? 0);
  const outstanding = ledgerFiltersActive ? filteredOutstanding : Number(detail.outstanding);
  const totalBilled = ledgerFiltersActive ? filteredBilled : Number(detail.total_billed);
  const totalPaid = ledgerFiltersActive ? filteredPaid : Number(detail.total_paid);
  const lastDeliveryDisplay = ledgerFiltersActive
    ? (() => {
        const lastInv = [...detail.ledger].reverse().find((r) => r.entry_type === 'invoice');
        return lastInv?.date ?? null;
      })()
    : detail.last_delivered_at;
  const isOwner = session?.role === 'owner';
  const visiblePayments = detail.payments.filter((p) =>
    !paymentStatusFilter ||
    (paymentStatusFilter === 'voided' ? p.status === 'voided' : p.status !== 'voided'),
  );

  const voidEntry = (payment: Payment) => {
    const reason = window.prompt('Reason for voiding this payment:');
    if (reason === null || !reason.trim()) return;
    voidPayment.mutate(
      { paymentId: payment.id, reason: reason.trim() },
      {
        onSuccess: () =>
          notifications.show({
            color: 'success',
            title: 'Payment voided',
            message: 'Order balances have been restored.',
          }),
        onError: (err) =>
          notifications.show({
            color: 'red',
            title: 'Void failed',
            message: err instanceof Error ? err.message : 'Something went wrong',
          }),
      },
    );
  };

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Group mb="md">
          <Button
            variant="subtle"
            leftSection={<ArrowLeft size={16} />}
            onClick={() => router.push('/khata')}
            color="gray"
          >
            Back to khata
          </Button>
        </Group>
        <PageHeader
          title={detail.customer_name}
          subtitle={
            [detail.company, detail.city, detail.phone, detail.address].filter(Boolean).join(' · ') ||
            'Customer ledger'
          }
          actions={
            <Group gap="sm">
              <Button
                variant="light"
                leftSection={<Truck size={16} weight="bold" />}
                onClick={() => setDirectDeliveryOpen(true)}
              >
                Add past delivery
              </Button>
              <Button
                leftSection={<HandCoins size={16} weight="bold" />}
                onClick={() => setPaymentOpen(true)}
              >
                Record payment
              </Button>
            </Group>
          }
        />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <SummaryCard
          label="Total billed"
          value={formatMoney(totalBilled)}
          hint={ledgerFiltersActive ? 'For filtered ledger' : `${detail.orders.length} orders`}
        />
        <SummaryCard
          label="Total paid"
          value={formatMoney(totalPaid)}
          hint={ledgerFiltersActive ? 'For filtered ledger' : undefined}
        />
        <SummaryCard
          label="Last delivery"
          value={lastDeliveryDisplay ? formatDate(lastDeliveryDisplay) : '—'}
          hint={lastDeliveryDisplay ? formatDateTime(lastDeliveryDisplay) : 'No delivered orders yet'}
        />
        {outstanding < 0 ? (
          <SummaryCard
            label="Customer credit"
            value={formatMoney(Math.abs(outstanding))}
            hint={ledgerFiltersActive ? 'Closing balance (filtered)' : 'Paid ahead of their orders'}
            tone="success"
          />
        ) : (
          <SummaryCard
            label="Outstanding"
            value={formatMoney(outstanding)}
            hint={ledgerFiltersActive ? 'Closing balance (filtered)' : undefined}
            tone={outstanding === 0 ? 'success' : 'danger'}
          />
        )}
      </div>

      <div className="rounded-2xl border border-zinc-100 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <Text fw={600} size="sm" className="text-zinc-700">Credit limit</Text>
            <Text size="xs" c="dimmed" className="mt-0.5">
              {detail.credit_limit
                ? detail.credit_available && Number(detail.credit_available) > 0
                  ? `${formatMoney(detail.credit_available)} of headroom left before new orders need confirmation.`
                  : 'Fully used — new orders will need confirmation before saving.'
                : 'No limit set — orders are never blocked.'}
            </Text>
          </div>
          {detail.credit_limit && (
            <Text fw={700} size="lg" className="tabular-nums">
              {formatMoney(detail.credit_limit)}
            </Text>
          )}
        </div>
        <CreditLimitBar figures={detail} className="mt-4" />
      </div>

      <Tabs value={activeTab} onChange={setActiveTab}>
        <Tabs.List>
          <Tabs.Tab value="ledger">Ledger ({detail.ledger_total})</Tabs.Tab>
          <Tabs.Tab value="orders">Orders ({detail.orders.length})</Tabs.Tab>
          <Tabs.Tab value="payments">Payments ({detail.payments.length})</Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="ledger" pt="md">
      <Group justify="flex-end" mb="xs">
        <Button
          size="compact-sm"
          variant="light"
          leftSection={<ArrowsOut size={14} />}
          onClick={() => setLedgerExpanded(true)}
        >
          Maximize table
        </Button>
      </Group>
      <FilterBar
        searchValue={ledgerSearch}
        onSearchChange={(value) => {
          setLedgerSearch(value);
          setLedgerPage(1);
        }}
        searchPlaceholder="Search ledger by reference or receipt…"
        filterDefs={[
          {
            type: 'select' as const,
            key: 'entryType',
            label: 'Entry type',
            placeholder: 'All entries',
            options: [
              { value: 'invoice', label: 'Invoices' },
              { value: 'payment', label: 'Payments' },
            ],
          },
          {
            type: 'select' as const,
            key: 'method',
            label: 'Payment method',
            placeholder: 'Any method',
            options: PAYMENT_METHODS,
          },
          {
            type: 'rangedate' as const,
            key: 'date',
            label: 'Entry date',
          },
        ]}
        filterValues={
          {
            entryType: ledgerType,
            method: ledgerMethod,
            date: ledgerDate,
          } as Filters
        }
        onFiltersChange={(filters) => {
          setLedgerType((filters.entryType as string | null) ?? null);
          setLedgerMethod((filters.method as string | null) ?? null);
          setLedgerDate((filters.date as DateRangeValue) ?? EMPTY_DATE_RANGE);
          setLedgerPage(1);
        }}
        onClear={() => {
          setLedgerSearch('');
          setLedgerType(null);
          setLedgerMethod(null);
          setLedgerDate(EMPTY_DATE_RANGE);
          setLedgerPage(1);
        }}
        hasActiveFilters={
          !!ledgerSearch || !!ledgerType || !!ledgerMethod || ledgerDate.mode !== 'all'
        }
      />

      <LedgerTable
        ledger={detail.ledger}
        customerName={detail.customer_name}
        summary={{
          debit: detail.ledger_total_debit,
          credit: detail.ledger_total_credit,
          balance: detail.ledger_closing_balance,
          side: detail.ledger_closing_side,
        }}
        onOpenInvoice={(orderId) => {
          const order = detail.orders.find((o) => o.order_id === orderId);
          setInvoicePreview({ orderId, orderRef: order?.order_ref ?? '' });
        }}
        onOpenReceipt={(paymentId) => {
          const payment = detail.payments.find((p) => p.id === paymentId);
          setReceiptPreview({ paymentId, receiptNumber: payment?.receipt_number ?? null });
        }}
      />

      <PaginationBar
        page={ledgerPage}
        pageSize={ledgerPageSize}
        total={detail.ledger_total}
        onPageChange={setLedgerPage}
        onPageSizeChange={(size) => {
          setLedgerPageSize(size);
          setLedgerPage(1);
        }}
      />
        </Tabs.Panel>

        <Tabs.Panel value="orders" pt="md">
      <div className="rounded-2xl border border-zinc-100 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-100 px-6 py-4">
          <div>
            <Text fw={600} size="md" className="text-zinc-800">
              Orders
            </Text>
          <Text size="xs" c="dimmed" className="mt-0.5">
            Order balances settle through khata payments.
          </Text>
          </div>
        </div>
        <div className="px-6 pt-4">
          <Select
            size="sm"
            placeholder="All statuses"
            data={[...new Set(detail.orders.map((o) => o.status))].map((status) => ({
              value: status,
              label: status.replace(/_/g, ' '),
            }))}
            value={orderStatusFilter}
            onChange={setOrderStatusFilter}
            clearable
            w={200}
          />
        </div>
        {detail.orders.length === 0 ? (
          <EmptyState title="No orders" description="Place an order before collecting a payment." />
        ) : (
          <ResponsiveTable minWidth={640}>
            <Table.Thead>
              <Table.Tr className="text-zinc-400">
                <Table.Th className="text-xs font-semibold uppercase tracking-wider">Order</Table.Th>
                <Table.Th className="text-xs font-semibold uppercase tracking-wider">Delivered</Table.Th>
                <Table.Th className="text-xs font-semibold uppercase tracking-wider">Status</Table.Th>
                <Table.Th className="text-xs font-semibold uppercase tracking-wider" ta="right">Total</Table.Th>
                <Table.Th className="text-xs font-semibold uppercase tracking-wider" ta="right">Paid</Table.Th>
                <Table.Th className="text-xs font-semibold uppercase tracking-wider" ta="right">Balance</Table.Th>
                <Table.Th className="text-xs font-semibold uppercase tracking-wider">Payment</Table.Th>
                <Table.Th ta="right" />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {detail.orders
                .filter((o) => !orderStatusFilter || o.status === orderStatusFilter)
                .map((o) => {
                const balance = Math.max(0, Number(o.total_amount) - Number(o.amount_paid));
                return (
                  <Table.Tr key={o.order_id}>
                    <Table.Td>
                      <button
                        type="button"
                        className="font-medium text-brand-700 hover:underline"
                        onClick={() => router.push(`/orders/${o.order_id}`)}
                      >
                        {o.order_ref}
                      </button>
                    </Table.Td>
                    <Table.Td>
                      <div className="flex flex-col gap-1">
                        <Text size="xs" className="text-zinc-600">
                          {o.delivered_at ? formatDate(o.delivered_at) : formatDate(o.created_at)}
                        </Text>
                        {o.source === 'khata_direct' && (
                          <Text size="xs" fw={600} className="text-brand-700">Direct</Text>
                        )}
                      </div>
                    </Table.Td>
                    <Table.Td>
                      <StatusBadge status={o.status} />
                    </Table.Td>
                    <Table.Td ta="right" className="text-zinc-700">{formatMoney(o.total_amount)}</Table.Td>
                    <Table.Td ta="right" className="text-zinc-700">{formatMoney(o.amount_paid)}</Table.Td>
                    <Table.Td ta="right" fw={600} className="text-zinc-900">{formatMoney(balance)}</Table.Td>
                    <Table.Td>
                      <StatusBadge status={o.payment_status} />
                    </Table.Td>
                    <Table.Td ta="right">
                      <Button
                        size="compact-sm"
                        variant="subtle"
                        leftSection={<FilePdf size={14} />}
                        onClick={() => setInvoicePreview({ orderId: o.order_id, orderRef: o.order_ref })}
                      >
                        Invoice
                      </Button>
                    </Table.Td>
                  </Table.Tr>
                );
              })}
            </Table.Tbody>
          </ResponsiveTable>
        )}
      </div>
        </Tabs.Panel>

        <Tabs.Panel value="payments" pt="md">
      <div className="rounded-2xl border border-zinc-100 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-100 px-6 py-4">
          <div>
            <Text fw={600} size="md" className="text-zinc-800">
              Payments
            </Text>
          <Text size="xs" c="dimmed" className="mt-0.5">
            Receipts are frozen at collection time and never edited — voided ones are reversed.
          </Text>
          </div>
        </div>
        <div className="px-6 pt-4">
          <Select
            size="sm"
            placeholder="All payments"
            data={[
              { value: 'active', label: 'Active' },
              { value: 'voided', label: 'Voided' },
            ]}
            value={paymentStatusFilter}
            onChange={setPaymentStatusFilter}
            clearable
            w={200}
          />
        </div>
        {visiblePayments.length === 0 ? (
          <EmptyState title="No payments yet" description="Record the first payment to start the ledger." />
        ) : (
          <ResponsiveTable minWidth={760}>
            <Table.Thead>
              <Table.Tr className="text-zinc-400">
                <Table.Th className="text-xs font-semibold uppercase tracking-wider">Date</Table.Th>
                <Table.Th className="text-xs font-semibold uppercase tracking-wider">Amount</Table.Th>
                <Table.Th className="text-xs font-semibold uppercase tracking-wider">Method</Table.Th>
                <Table.Th className="text-xs font-semibold uppercase tracking-wider">Receipt</Table.Th>
                <Table.Th className="text-xs font-semibold uppercase tracking-wider">Collected by</Table.Th>
                <Table.Th className="text-xs font-semibold uppercase tracking-wider">Status</Table.Th>
                <Table.Th ta="right" />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {visiblePayments.map((p) => {
                const isVoided = p.status === 'voided';
                return (
                  <Table.Tr key={p.id} className={isVoided ? 'opacity-60' : undefined}>
                    <Table.Td className="whitespace-nowrap text-zinc-600">
                      {formatDateTime(p.collected_at)}
                    </Table.Td>
                    <Table.Td fw={600} className="text-zinc-900">{formatMoney(p.amount)}</Table.Td>
                    <Table.Td>
                      <Group gap={6}>
                        {isVoided ? <XCircle size={14} /> : methodIcon(p.method)}
                        <span>{paymentMethodLabel(p.method)}</span>
                      </Group>
                      {p.note && <Text size="xs" c="dimmed">{p.note}</Text>}
                      {isVoided && p.void_reason && (
                        <Text size="xs" c="dimmed">Voided: {p.void_reason}</Text>
                      )}
                    </Table.Td>
                    <Table.Td className="text-zinc-600">{p.receipt_number ?? '—'}</Table.Td>
                    <Table.Td className="text-zinc-600">{p.collector_name ?? '—'}</Table.Td>
                    <Table.Td>
                      <StatusBadge
                        status={isVoided ? 'cancelled' : 'paid'}
                        label={isVoided ? 'Voided' : 'Active'}
                      />
                    </Table.Td>
                    <Table.Td ta="right">
                      <Group gap={4} justify="flex-end" wrap="nowrap">
                        {!isVoided && (
                          <>
                            <Button
                              size="compact-xs"
                              variant="subtle"
                              leftSection={<FilePdf size={14} />}
                              onClick={() =>
                                setReceiptPreview({ paymentId: p.id, receiptNumber: p.receipt_number })
                              }
                              disabled={!p.receipt_number}
                            >
                              Receipt
                            </Button>
                            <Button
                              size="compact-xs"
                              variant="subtle"
                              leftSection={<DownloadSimple size={14} />}
                              onClick={() => void downloadReceiptPdf(p.id)}
                              disabled={!p.receipt_number}
                            >
                              Download
                            </Button>
                          </>
                        )}
                        {isOwner && !isVoided && (
                          <Button
                            size="compact-xs"
                            variant="subtle"
                            color="red"
                            leftSection={<XCircle size={14} />}
                            onClick={() => voidEntry(p)}
                            disabled={voidPayment.isPending}
                          >
                            Void
                          </Button>
                        )}
                      </Group>
                    </Table.Td>
                  </Table.Tr>
                );
              })}
            </Table.Tbody>
          </ResponsiveTable>
        )}
      </div>
        </Tabs.Panel>
      </Tabs>

      <Modal
        opened={ledgerExpanded}
        onClose={() => setLedgerExpanded(false)}
        title={`${detail.customer_name} · Ledger`}
        fullScreen
        transitionProps={{ transition: 'fade', duration: 150 }}
      >
        {fullLedgerQuery.isLoading || !fullLedgerQuery.data ? (
          <LoadingState />
        ) : (
          <LedgerTable
            ledger={fullLedgerQuery.data.ledger}
            customerName={fullLedgerQuery.data.customer_name}
            summary={{
              debit: fullLedgerQuery.data.ledger_total_debit,
              credit: fullLedgerQuery.data.ledger_total_credit,
              balance: fullLedgerQuery.data.ledger_closing_balance,
              side: fullLedgerQuery.data.ledger_closing_side,
            }}
            onOpenInvoice={(orderId) => {
              const order = fullLedgerQuery.data?.orders.find((o) => o.order_id === orderId);
              setLedgerExpanded(false);
              setInvoicePreview({ orderId, orderRef: order?.order_ref ?? '' });
            }}
            onOpenReceipt={(paymentId) => {
              const payment = fullLedgerQuery.data?.payments.find((p) => p.id === paymentId);
              setLedgerExpanded(false);
              setReceiptPreview({ paymentId, receiptNumber: payment?.receipt_number ?? null });
            }}
          />
        )}
      </Modal>

      <RecordPaymentModal
        opened={paymentOpen}
        onClose={() => setPaymentOpen(false)}
        customerId={detail.customer_id}
        orders={detail.orders}
      />

      <DirectDeliveryModal
        opened={directDeliveryOpen}
        onClose={() => setDirectDeliveryOpen(false)}
        customerId={detail.customer_id}
        customerName={detail.customer_name}
        creditLimit={detail.credit_limit}
        creditAvailable={detail.credit_available}
        onRecorded={() => void detailQuery.refetch()}
      />

      <PdfPreviewModal
        opened={!!invoicePreview}
        onClose={() => setInvoicePreview(null)}
        url={invoicePreview ? `/khata/orders/${invoicePreview.orderId}/invoice/pdf` : ''}
        title={invoicePreview ? `Invoice · ${invoicePreview.orderRef}` : 'Invoice'}
        subtitle={invoicePreview ? invoicePreview.orderRef : undefined}
        fallbackName={`invoice-${invoicePreview?.orderId.slice(0, 8) ?? 'preview'}.pdf`}
      />
      <PdfPreviewModal
        opened={!!receiptPreview}
        onClose={() => setReceiptPreview(null)}
        url={receiptPreview ? `/khata/receipts/${receiptPreview.paymentId}/pdf` : ''}
        title={receiptPreview?.receiptNumber ?? 'Receipt'}
        subtitle={receiptPreview ? 'Printable receipt' : undefined}
        fallbackName={`receipt-${receiptPreview?.paymentId.slice(0, 8) ?? 'preview'}.pdf`}
      />

      <Modal opened={printLedger} onClose={() => setPrintLedger(false)} title="Print Ledger" size="xl">
        <div className="space-y-3">
          <div className="no-print flex justify-end">
            <Button leftSection={<Printer size={14} />} disabled={!printLedgerQuery.data} onClick={() => {
              const el = document.getElementById('khata-ledger-print');
              if (!el) return;
              const w = window.open('', '_blank', 'width=1000,height=800');
              if (!w) return;
              const styles = `body{font-family:Inter,ui-sans-serif,system-ui,sans-serif;padding:24px;color:#111}table{width:100%;border-collapse:collapse;font-size:12px}th,td{padding:6px 4px;border-bottom:1px solid #e5e7eb;text-align:left}th.r,td.r{text-align:right}.grid{display:grid;grid-template-columns:1fr 1fr;gap:4px 16px;margin:12px 0;font-size:13px}.summary{display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;margin-top:12px;font-size:13px;border-top:1px solid #ddd;padding-top:10px}.head{display:flex;justify-content:space-between;gap:16px;border-bottom:1px solid #ddd;padding-bottom:10px;margin-bottom:10px}.brand{display:flex;gap:12px;align-items:flex-start}.brand img{width:56px;height:56px;object-fit:contain}h1{margin:0;font-size:20px}.muted{color:#555;font-size:12px}`;
              w.document.write(`<!doctype html><html><head><title>Khata Ledger</title><style>${styles}</style></head><body>${el.innerHTML}</body></html>`);
              w.document.close(); w.focus(); setTimeout(() => { w.print(); w.close(); }, 400);
            }}>Print</Button>
          </div>
          <div id="khata-ledger-print" className="rounded-xl border border-zinc-200 bg-white p-4 print:border-0 print:p-0">
            <PrintLetterhead title={`Khata Ledger - ${detail.customer_name}`} subtitle={`Filters: ${ledgerSearch ? `search=${ledgerSearch}; ` : ''}${ledgerType ?? 'all types'}; ${ledgerMethod ?? 'all methods'}; ${toIsoDate(ledgerDate.from) ?? 'start'} to ${toIsoDate(ledgerDate.to) ?? 'today'}`} />
            <div className="mb-3 grid gap-1 text-sm text-zinc-700 sm:grid-cols-2 print:grid-cols-2">
              <div><b>Customer:</b> {detail.customer_name}</div>
              <div><b>Phone:</b> {detail.phone || '—'}</div>
              <div><b>Company:</b> {detail.company || '—'}</div>
              <div><b>Address:</b> {detail.address || [detail.city].filter(Boolean).join(', ') || '—'}</div>
              <div><b>Outstanding:</b> {formatMoney(detail.outstanding)}</div>
              <div><b>Printed:</b> {new Date().toLocaleString()}</div>
            </div>
            {printLedgerQuery.isLoading || !printLedgerQuery.data ? (
              <LoadingState label="Loading ledger…" />
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[720px] text-left text-sm">
                    <thead>
                      <tr className="border-b border-zinc-200 text-zinc-500">
                        <th className="py-2 pr-2">Date</th><th className="py-2 pr-2">Type</th><th className="py-2 pr-2">Ref</th><th className="py-2 pr-2">Details</th>
                        <th className="py-2 pr-2 text-right">Debit</th><th className="py-2 pr-2 text-right">Credit</th><th className="py-2 text-right">Balance</th>
                      </tr>
                    </thead>
                    <tbody>
                      {printLedgerQuery.data.ledger.map((row, i) => (
                        <tr key={`${row.date}-${row.ref ?? i}-${i}`} className="border-b border-zinc-100">
                          <td className="py-1.5 pr-2">{formatDate(row.date)}</td>
                          <td className="py-1.5 pr-2 capitalize">{row.entry_type}</td>
                          <td className="py-1.5 pr-2">{row.ref ?? '—'}</td>
                          <td className="py-1.5 pr-2">{row.payer_bill_no || row.method || row.order_ref || '—'}</td>
                          <td className="py-1.5 pr-2 text-right">{row.debit ? formatMoney(row.debit) : '—'}</td>
                          <td className="py-1.5 pr-2 text-right">{row.credit ? formatMoney(row.credit) : '—'}</td>
                          <td className="py-1.5 text-right">{formatMoney(row.balance)} {row.balance_side !== 'zero' ? row.balance_side.toUpperCase() : ''}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="mt-3 grid gap-1 border-t border-zinc-200 pt-3 text-sm sm:grid-cols-3">
                  <div><b>Total Debit:</b> {formatMoney(printLedgerQuery.data.ledger_total_debit)}</div>
                  <div><b>Total Credit:</b> {formatMoney(printLedgerQuery.data.ledger_total_credit)}</div>
                  <div><b>Closing Balance:</b> {formatMoney(printLedgerQuery.data.ledger_closing_balance)} {printLedgerQuery.data.ledger_closing_side.toUpperCase()}</div>
                </div>
              </>
            )}
          </div>
        </div>
      </Modal>
    </div>
  );
}