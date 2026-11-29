'use client';

import { useState } from 'react';
import { Button, Group, Table, Tabs, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ClockCounterClockwise,
  HandCoins,
  Package,
  PencilSimple,
  Receipt,
  TrashSimple,
  XCircle,
} from '@phosphor-icons/react';
import {
  EmptyState,
  ErrorState,
  FilterBar,
  LoadingState,
  PageHeader,
  PaginationBar,
  ResponsiveTable,
  StatusBadge,
} from '@/components/shared';
import type { DateRangeValue, Filters } from '@/components/shared';
import { EMPTY_DATE_RANGE, dateRangeToApi } from '@/components/shared';
import { formatDate, formatDateTime, formatMoney, formatPriceUnit } from '@/lib/format';
import { PAYMENT_METHODS, paymentMethodLabel } from '../../khata/constants';
import {
  useDeleteSupplierBill,
  useDeleteSupplierItem,
  useSupplier,
  useVoidSupplierPayment,
} from '../api';
import type { SupplierBill, SupplierItem, SupplierPayment } from '../api';
import AddSupplierItemModal from './AddSupplierItemModal';
import AddSupplierBillModal from './AddSupplierBillModal';
import RecordSupplierPaymentModal from './RecordSupplierPaymentModal';
import SupplierPriceHistoryModal from './SupplierPriceHistoryModal';
import SupplierLedgerTable from './SupplierLedgerTable';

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
      {hint && (
        <Text size="xs" c="dimmed" className="mt-0.5">
          {hint}
        </Text>
      )}
    </div>
  );
}

function balanceLabel(bill: SupplierBill): string {
  return formatMoney(Math.max(0, Number(bill.total_amount) - Number(bill.amount_paid)));
}

export default function SupplierDetailPage({ supplierId }: { supplierId: string }) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<string | null>('items');
  const [itemOpen, setItemOpen] = useState(false);
  const [billOpen, setBillOpen] = useState(false);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [priceItem, setPriceItem] = useState<SupplierItem | null>(null);
  const [editingItem, setEditingItem] = useState<SupplierItem | null>(null);
  const [editingBill, setEditingBill] = useState<SupplierBill | null>(null);
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [ledgerDate, setLedgerDate] = useState<DateRangeValue>(EMPTY_DATE_RANGE);
  const [ledgerType, setLedgerType] = useState<string | null>(null);
  const [ledgerMethod, setLedgerMethod] = useState<string | null>(null);
  const [ledgerPage, setLedgerPage] = useState(1);
  const [ledgerPageSize, setLedgerPageSize] = useState(10);
  const voidPayment = useVoidSupplierPayment();
  const deleteItem = useDeleteSupplierItem();
  const deleteBill = useDeleteSupplierBill();

  const ledgerRange = dateRangeToApi(ledgerDate);
  const detailQuery = useSupplier(supplierId, {
    dateFrom: ledgerRange.from,
    dateTo: ledgerRange.to,
    entryType: ledgerType,
    method: ledgerMethod,
    search: ledgerSearch,
    ledgerLimit: ledgerPageSize,
    ledgerOffset: (ledgerPage - 1) * ledgerPageSize,
    ledgerSort: 'desc',
  });

  const voidEntry = (payment: SupplierPayment) => {
    const reason = window.prompt('Reason for voiding this payment:');
    if (reason === null || !reason.trim()) return;
    voidPayment.mutate(
      { paymentId: payment.id, reason: reason.trim() },
      {
        onSuccess: () =>
          notifications.show({
            color: 'success',
            title: 'Payment voided',
            message: `${formatMoney(payment.amount)} reversed.`,
          }),
        onError: (error) =>
          notifications.show({
            color: 'red',
            title: 'Void failed',
            message: error instanceof Error ? error.message : 'Something went wrong',
          }),
      },
    );
  };

  const openItemModal = (item: SupplierItem | null = null) => {
    setEditingItem(item);
    setItemOpen(true);
  };

  const openBillModal = (bill: SupplierBill | null = null) => {
    setEditingBill(bill);
    setBillOpen(true);
  };

  const removeItem = (item: SupplierItem) => {
    if (!window.confirm(`Delete supplier item "${item.name}"?`)) return;
    deleteItem.mutate(
      { supplierId, itemId: item.id },
      {
        onSuccess: () =>
          notifications.show({
            color: 'success',
            title: 'Item deleted',
            message: item.name,
          }),
        onError: (error) =>
          notifications.show({
            color: 'red',
            title: 'Delete failed',
            message: error instanceof Error ? error.message : 'Something went wrong',
          }),
      },
    );
  };

  const removeBill = (bill: SupplierBill) => {
    if (!window.confirm(`Delete bill "${bill.bill_number}"?`)) return;
    deleteBill.mutate(bill.id, {
      onSuccess: () =>
        notifications.show({
          color: 'success',
          title: 'Bill deleted',
          message: bill.bill_number,
        }),
      onError: (error) =>
        notifications.show({
          color: 'red',
          title: 'Delete failed',
          message: error instanceof Error ? error.message : 'Something went wrong',
        }),
    });
  };

  if (detailQuery.isLoading) return <LoadingState />;
  if (detailQuery.isError && !detailQuery.data) {
    return <ErrorState retry={() => detailQuery.refetch()} />;
  }
  const detail = detailQuery.data;
  if (!detail) return null;

  const outstanding = Number(detail.outstanding);
  const isAdvance = outstanding < 0;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Group mb="md">
          <Button
            variant="subtle"
            leftSection={<ArrowLeft size={16} />}
            onClick={() => router.push('/suppliers')}
            color="gray"
          >
            Back to suppliers
          </Button>
        </Group>
        <PageHeader
          title={detail.name}
          subtitle={
            [detail.company, detail.city, detail.email, detail.contact_number]
              .filter(Boolean)
              .join(' · ') || 'Supplier account'
          }
          actions={
            <Group gap="sm" wrap="wrap">
              <Button
                variant="default"
                leftSection={<PencilSimple size={16} />}
                onClick={() => router.push(`/suppliers/${detail.id}/edit`)}
              >
                Edit
              </Button>
              <Button
                variant="light"
                leftSection={<Package size={16} weight="bold" />}
                onClick={() => openItemModal()}
              >
                Add item
              </Button>
              <Button
                variant="light"
                leftSection={<Receipt size={16} weight="bold" />}
                onClick={() => openBillModal()}
              >
                Add bill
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
          value={formatMoney(detail.total_billed)}
          hint={`${detail.bill_count} bills`}
        />
        <SummaryCard label="Total paid" value={formatMoney(detail.total_paid)} />
        <SummaryCard
          label={isAdvance ? 'Advance paid' : 'Outstanding'}
          value={formatMoney(Math.abs(outstanding))}
          hint={isAdvance ? 'Paid in advance of bills' : 'Payable to this supplier'}
          tone={isAdvance || outstanding === 0 ? 'success' : 'danger'}
        />
        <SummaryCard
          label="Credit limit"
          value={detail.credit_limit ? formatMoney(detail.credit_limit) : '—'}
          hint={detail.credit_limit ? `${detail.payment_terms_days} day terms` : 'No limit set'}
        />
      </div>

      {(detail.address || detail.notes || detail.pan_no || detail.vat_no) && (
        <div className="rounded-2xl border border-zinc-100 bg-white p-5 text-sm shadow-sm">
          <Group gap="lg" wrap="wrap">
            {detail.address && (
              <Text size="sm" className="text-zinc-600">
                <span className="font-semibold text-zinc-800">Address:</span> {detail.address}
              </Text>
            )}
            {detail.pan_no && (
              <Text size="sm" className="text-zinc-600">
                <span className="font-semibold text-zinc-800">PAN:</span> {detail.pan_no}
              </Text>
            )}
            {detail.vat_no && (
              <Text size="sm" className="text-zinc-600">
                <span className="font-semibold text-zinc-800">VAT:</span> {detail.vat_no}
              </Text>
            )}
            {detail.notes && (
              <Text size="sm" className="text-zinc-600">
                <span className="font-semibold text-zinc-800">Notes:</span> {detail.notes}
              </Text>
            )}
          </Group>
        </div>
      )}

      <Tabs value={activeTab} onChange={setActiveTab}>
        <Tabs.List>
          <Tabs.Tab value="items">Items ({detail.items.length})</Tabs.Tab>
          <Tabs.Tab value="bills">Bills ({detail.bills.length})</Tabs.Tab>
          <Tabs.Tab value="payments">Payments ({detail.payments.length})</Tabs.Tab>
          <Tabs.Tab value="ledger">Ledger ({detail.ledger_total})</Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="items" pt="md">
          {detail.items.length === 0 ? (
            <EmptyState
              title="No supplier items"
              description="Add an item to track prices and bill lines for this supplier."
            />
          ) : (
            <div className="rounded-2xl border border-zinc-100 bg-white shadow-sm">
              <ResponsiveTable minWidth={880}>
                <Table.Thead>
                  <Table.Tr className="text-zinc-400">
                    <Table.Th className="text-xs font-semibold uppercase tracking-wider">Item</Table.Th>
                    <Table.Th className="text-xs font-semibold uppercase tracking-wider">SKU</Table.Th>
                    <Table.Th className="text-xs font-semibold uppercase tracking-wider">Unit</Table.Th>
                    <Table.Th className="text-xs font-semibold uppercase tracking-wider" ta="right">Current price</Table.Th>
                    <Table.Th className="text-xs font-semibold uppercase tracking-wider" ta="right">Next price</Table.Th>
                    <Table.Th className="text-xs font-semibold uppercase tracking-wider" ta="right">Prices</Table.Th>
                    <Table.Th ta="right" />
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {detail.items.map((item) => (
                    <Table.Tr key={item.id}>
                      <Table.Td>
                        <div className="font-medium text-zinc-800">{item.name}</div>
                        {item.description && (
                          <Text size="xs" c="dimmed">
                            {item.description}
                          </Text>
                        )}
                      </Table.Td>
                      <Table.Td className="font-mono text-xs text-zinc-500">{item.sku || '—'}</Table.Td>
                      <Table.Td className="text-zinc-600">{item.unit || '—'}</Table.Td>
                      <Table.Td ta="right" fw={600} className="text-zinc-900">
                        {item.current_price ? formatPriceUnit(item.current_price, item.unit) : '—'}
                      </Table.Td>
                      <Table.Td ta="right" className="text-zinc-600">
                        {item.next_price ? (
                          <div>
                            <div>{formatPriceUnit(item.next_price, item.unit)}</div>
                            {item.next_effective_from && (
                              <Text size="xs" c="dimmed">
                                from {formatDate(item.next_effective_from)}
                              </Text>
                            )}
                          </div>
                        ) : (
                          '—'
                        )}
                      </Table.Td>
                      <Table.Td ta="right" className="text-zinc-500">
                        {item.price_count}
                      </Table.Td>
                      <Table.Td ta="right">
                        <Group gap={4} justify="flex-end" wrap="nowrap">
                          <Button
                            size="compact-xs"
                            variant="subtle"
                            leftSection={<ClockCounterClockwise size={14} />}
                            onClick={() => setPriceItem(item)}
                          >
                            Price history
                          </Button>
                          <Button
                            size="compact-xs"
                            variant="subtle"
                            leftSection={<PencilSimple size={14} />}
                            onClick={() => openItemModal(item)}
                          >
                            Edit
                          </Button>
                          <Button
                            size="compact-xs"
                            variant="subtle"
                            color="red"
                            leftSection={<TrashSimple size={14} />}
                            onClick={() => removeItem(item)}
                            disabled={deleteItem.isPending}
                          >
                            Delete
                          </Button>
                        </Group>
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </ResponsiveTable>
            </div>
          )}
        </Tabs.Panel>

        <Tabs.Panel value="bills" pt="md">
          {detail.bills.length === 0 ? (
            <EmptyState
              title="No supplier bills"
              description="Add a purchase or expense bill to start this supplier's ledger."
            />
          ) : (
            <div className="rounded-2xl border border-zinc-100 bg-white shadow-sm">
              <ResponsiveTable minWidth={860}>
                <Table.Thead>
                  <Table.Tr className="text-zinc-400">
                    <Table.Th className="text-xs font-semibold uppercase tracking-wider">Bill</Table.Th>
                    <Table.Th className="text-xs font-semibold uppercase tracking-wider">Type</Table.Th>
                    <Table.Th className="text-xs font-semibold uppercase tracking-wider">Date</Table.Th>
                    <Table.Th className="text-xs font-semibold uppercase tracking-wider" ta="right">Total</Table.Th>
                    <Table.Th className="text-xs font-semibold uppercase tracking-wider" ta="right">Paid</Table.Th>
                    <Table.Th className="text-xs font-semibold uppercase tracking-wider" ta="right">Balance</Table.Th>
                    <Table.Th className="text-xs font-semibold uppercase tracking-wider">Status</Table.Th>
                    <Table.Th ta="right" />
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {detail.bills.map((bill) => (
                    <Table.Tr key={bill.id}>
                      <Table.Td>
                        <div className="font-medium text-zinc-800">{bill.bill_number}</div>
                        {bill.description && (
                          <Text size="xs" c="dimmed">
                            {bill.description}
                          </Text>
                        )}
                      </Table.Td>
                      <Table.Td className="capitalize text-zinc-600">{bill.bill_type}</Table.Td>
                      <Table.Td className="whitespace-nowrap text-zinc-600">
                        {formatDate(bill.bill_date)}
                      </Table.Td>
                      <Table.Td ta="right" className="text-zinc-800">
                        {formatMoney(bill.total_amount, bill.currency)}
                      </Table.Td>
                      <Table.Td ta="right" className="text-zinc-600">
                        {formatMoney(bill.amount_paid, bill.currency)}
                      </Table.Td>
                      <Table.Td ta="right" fw={600} className="text-zinc-900">
                        {balanceLabel(bill)}
                      </Table.Td>
                      <Table.Td>
                        <StatusBadge status={bill.payment_status} />
                      </Table.Td>
                      <Table.Td ta="right">
                        <Group gap={4} justify="flex-end" wrap="nowrap">
                          <Button
                            size="compact-xs"
                            variant="subtle"
                            leftSection={<PencilSimple size={14} />}
                            onClick={() => openBillModal(bill)}
                            disabled={Number(bill.amount_paid) > 0}
                            title={
                              Number(bill.amount_paid) > 0
                                ? 'Bills with payments cannot be edited'
                                : undefined
                            }
                          >
                            Edit
                          </Button>
                          <Button
                            size="compact-xs"
                            variant="subtle"
                            color="red"
                            leftSection={<TrashSimple size={14} />}
                            onClick={() => removeBill(bill)}
                            disabled={Number(bill.amount_paid) > 0 || deleteBill.isPending}
                            title={
                              Number(bill.amount_paid) > 0
                                ? 'Bills with payments cannot be deleted'
                                : undefined
                            }
                          >
                            Delete
                          </Button>
                        </Group>
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </ResponsiveTable>
            </div>
          )}
        </Tabs.Panel>

        <Tabs.Panel value="payments" pt="md">
          {detail.payments.length === 0 ? (
            <EmptyState
              title="No payments yet"
              description="Record a payment to settle bills or pay this supplier in advance."
            />
          ) : (
            <div className="rounded-2xl border border-zinc-100 bg-white shadow-sm">
              <ResponsiveTable minWidth={820}>
                <Table.Thead>
                  <Table.Tr className="text-zinc-400">
                    <Table.Th className="text-xs font-semibold uppercase tracking-wider">Date</Table.Th>
                    <Table.Th className="text-xs font-semibold uppercase tracking-wider" ta="right">Amount</Table.Th>
                    <Table.Th className="text-xs font-semibold uppercase tracking-wider">Method</Table.Th>
                    <Table.Th className="text-xs font-semibold uppercase tracking-wider">Reference</Table.Th>
                    <Table.Th className="text-xs font-semibold uppercase tracking-wider">Status</Table.Th>
                    <Table.Th className="text-xs font-semibold uppercase tracking-wider">Allocations</Table.Th>
                    <Table.Th ta="right" />
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {detail.payments.map((payment) => {
                    const isVoided = payment.status === 'void';
                    return (
                      <Table.Tr key={payment.id} className={isVoided ? 'opacity-60' : undefined}>
                        <Table.Td className="whitespace-nowrap text-zinc-600">
                          {formatDateTime(payment.paid_at)}
                        </Table.Td>
                        <Table.Td ta="right" fw={600} className="text-zinc-900">
                          {formatMoney(payment.amount)}
                        </Table.Td>
                        <Table.Td className="text-zinc-600">
                          {paymentMethodLabel(payment.method)}
                        </Table.Td>
                        <Table.Td className="text-zinc-600">
                          {payment.payment_number || payment.reference_no || '—'}
                          {payment.note && (
                            <Text size="xs" c="dimmed">
                              {payment.note}
                            </Text>
                          )}
                          {isVoided && payment.void_reason && (
                            <Text size="xs" c="dimmed">
                              Voided: {payment.void_reason}
                            </Text>
                          )}
                        </Table.Td>
                        <Table.Td>
                          <StatusBadge
                            status={isVoided ? 'cancelled' : 'paid'}
                            label={isVoided ? 'Voided' : 'Active'}
                          />
                        </Table.Td>
                        <Table.Td className="text-zinc-600">
                          {payment.allocations.length > 0
                            ? `${payment.allocations.length} bill${payment.allocations.length === 1 ? '' : 's'}`
                            : 'Advance'}
                        </Table.Td>
                        <Table.Td ta="right">
                          {!isVoided && (
                            <Button
                              size="compact-xs"
                              variant="subtle"
                              color="red"
                              leftSection={<XCircle size={14} />}
                              onClick={() => voidEntry(payment)}
                              disabled={voidPayment.isPending}
                            >
                              Void
                            </Button>
                          )}
                        </Table.Td>
                      </Table.Tr>
                    );
                  })}
                </Table.Tbody>
              </ResponsiveTable>
            </div>
          )}
        </Tabs.Panel>

        <Tabs.Panel value="ledger" pt="md">
          <FilterBar
            searchValue={ledgerSearch}
            onSearchChange={(value) => {
              setLedgerSearch(value);
              setLedgerPage(1);
            }}
            searchPlaceholder="Search ledger by bill or payment…"
            filterDefs={[
              {
                type: 'select',
                key: 'entryType',
                label: 'Entry type',
                placeholder: 'All entries',
                options: [
                  { value: 'bill', label: 'Bills' },
                  { value: 'payment', label: 'Payments' },
                ],
              },
              {
                type: 'select',
                key: 'method',
                label: 'Payment method',
                placeholder: 'Any method',
                options: PAYMENT_METHODS,
              },
              { type: 'rangedate', key: 'date', label: 'Entry date' },
            ]}
            filterValues={
              { entryType: ledgerType, method: ledgerMethod, date: ledgerDate } as Filters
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
          <SupplierLedgerTable
            ledger={detail.ledger}
            supplierName={detail.name}
            summary={{
              debit: detail.ledger_total_debit,
              credit: detail.ledger_total_credit,
              balance: detail.ledger_closing_balance,
              side: detail.ledger_closing_side,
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
      </Tabs>

      <AddSupplierItemModal
        key={editingItem?.id ?? 'new'}
        opened={itemOpen}
        onClose={() => {
          setItemOpen(false);
          setEditingItem(null);
        }}
        supplierId={detail.id}
        item={editingItem}
      />
      <AddSupplierBillModal
        key={editingBill?.id ?? 'new'}
        opened={billOpen}
        onClose={() => {
          setBillOpen(false);
          setEditingBill(null);
        }}
        supplierId={detail.id}
        items={detail.items}
        bill={editingBill}
      />
      <RecordSupplierPaymentModal
        opened={paymentOpen}
        onClose={() => setPaymentOpen(false)}
        supplierId={detail.id}
        bills={detail.bills}
      />
      <SupplierPriceHistoryModal
        opened={!!priceItem}
        onClose={() => setPriceItem(null)}
        supplierId={detail.id}
        item={priceItem}
      />
    </div>
  );
}
