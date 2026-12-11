'use client';

import { useMemo, useState } from 'react';
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Group,
  Modal,
  Select,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { DatePickerInput } from '@mantine/dates';
import { notifications } from '@mantine/notifications';
import { ArrowDown, ArrowUp, ArrowsDownUp, CheckCircle, Info, Receipt, Trash } from '@phosphor-icons/react';
import { PageHeader } from '@/components/shared';
import { ApiClientError } from '@/lib/api-client';
import {
  useAccounts,
  useCreateManualExpense,
  useDeleteJournalEntry,
  useJournalEntries,
  type JournalEntry,
} from '../api';
import { toIsoDate } from './StatementShell';
import { useMoney } from './StatementRows';
import NepaliDateField from '@/features/khata/components/NepaliDateField';
import { adToBs, bsToAd } from '@/lib/nepali-date';
import { useDateMode } from '@/lib/date-mode';

function toDate(value: Date | string | null | undefined): Date | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function sanitizeAmount(value: string) {
  const cleaned = value.replace(/[^0-9.]/g, '');
  const [whole, ...parts] = cleaned.split('.');
  return parts.length ? `${whole}.${parts.join('').slice(0, 2)}` : whole;
}

export default function AddExpensePage() {
  const accountsQuery = useAccounts();
  const createExpense = useCreateManualExpense();
  const deleteEntry = useDeleteJournalEntry();
  const entriesQuery = useJournalEntries({ limit: 20, voucher_type: 'expense' });
  const money = useMoney('NPR');
  const dateMode = useDateMode();

  const [entryDate, setEntryDate] = useState<Date | null>(new Date());
  const [expenseAccountId, setExpenseAccountId] = useState<string | null>(null);
  const [paidFromAccountId, setPaidFromAccountId] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [narration, setNarration] = useState('');
  const [reference, setReference] = useState('');
  const [entryToDelete, setEntryToDelete] = useState<JournalEntry | null>(null);

  const [search, setSearch] = useState('');
  const [dateRange, setDateRange] = useState<[string | null, string | null]>([null, null]);
  const [filterCategory, setFilterCategory] = useState<string | null>(null);
  const [filterPaidFrom, setFilterPaidFrom] = useState<string | null>(null);
  const [amountSort, setAmountSort] = useState<string>('none');
  const [dateSort, setDateSort] = useState<string>('desc');

  const accountById = useMemo(
    () => new Map((accountsQuery.data ?? []).map((account) => [account.id, account])),
    [accountsQuery.data],
  );
  const expenseOptions = useMemo(
    () =>
      (accountsQuery.data ?? [])
        .filter((a) => a.is_active && !a.is_group && a.account_type === 'expense')
        .map((a) => ({ value: a.id, label: `${a.code} · ${a.name}` })),
    [accountsQuery.data],
  );
  const paidFromOptions = useMemo(
    () =>
      (accountsQuery.data ?? [])
        .filter(
          (a) =>
            a.is_active &&
            !a.is_group &&
            a.account_type === 'asset' &&
            (a.code === '1010' || a.code === '1020'),
        )
        .map((a) => ({ value: a.id, label: `${a.code} · ${a.name}` })),
    [accountsQuery.data],
  );

  const accountLabel = (accountId?: string | null) => {
    const account = accountId ? accountById.get(accountId) : undefined;
    return account ? `${account.code} · ${account.name}` : '—';
  };
  const expenseCategory = (entry: JournalEntry) =>
    accountLabel(entry.lines.find((line) => Number(line.debit) > 0)?.account_id);
  const paidFrom = (entry: JournalEntry) =>
    accountLabel(entry.lines.find((line) => Number(line.credit) > 0)?.account_id);
  const entryAmount = (entry: JournalEntry) =>
    entry.lines.reduce((sum, line) => sum + Number(line.debit || 0), 0);

  const recentExpenses = useMemo(() => {
    const rows = (entriesQuery.data ?? []).filter((entry) => entry.source_type === 'manual_expense');
    const q = search.trim().toLowerCase();
    const [from, to] = dateRange;
    const filtered = rows.filter((entry) => {
      const cat = expenseCategory(entry);
      const paid = paidFrom(entry);
      const amt = entryAmount(entry);
      const hay = [entry.entry_no, entry.entry_date, cat, paid, entry.narration ?? '', entry.reference ?? '', String(amt)]
        .join(' ')
        .toLowerCase();
      if (q && !hay.includes(q)) return false;
      if (from && entry.entry_date < from) return false;
      if (to && entry.entry_date > to) return false;
      if (filterCategory && cat !== filterCategory) return false;
      if (filterPaidFrom && paid !== filterPaidFrom) return false;
      return true;
    });

    filtered.sort((a, b) => {
      if (amountSort === 'asc') return entryAmount(a) - entryAmount(b) || a.entry_date.localeCompare(b.entry_date);
      if (amountSort === 'desc') return entryAmount(b) - entryAmount(a) || b.entry_date.localeCompare(a.entry_date);
      if (dateSort === 'asc') return a.entry_date.localeCompare(b.entry_date) || a.entry_no.localeCompare(b.entry_no);
      return b.entry_date.localeCompare(a.entry_date) || b.entry_no.localeCompare(a.entry_no);
    });
    return filtered;
  }, [entriesQuery.data, search, dateRange, filterCategory, filterPaidFrom, amountSort, dateSort, accountById]);

  const reset = () => {
    setAmount('');
    setNarration('');
    setReference('');
  };

  const submit = () => {
    const iso = toIsoDate(entryDate);
    if (!iso) {
      notifications.show({ color: 'red', title: 'Choose a date', message: 'Expense date is required.' });
      return;
    }
    if (!expenseAccountId) {
      notifications.show({ color: 'red', title: 'Choose expense category', message: 'Select where this expense should be recorded.' });
      return;
    }
    if (!paidFromAccountId) {
      notifications.show({ color: 'red', title: 'Choose paid from', message: 'Select Cash or Bank account used to pay.' });
      return;
    }
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) {
      notifications.show({ color: 'red', title: 'Enter amount', message: 'Amount must be greater than zero.' });
      return;
    }

    createExpense.mutate(
      {
        entry_date: iso,
        expense_account_id: expenseAccountId,
        paid_from_account_id: paidFromAccountId,
        amount: amount || '0',
        narration: narration.trim() || null,
        reference: reference.trim() || null,
      },
      {
        onSuccess: (entry) => {
          notifications.show({
            color: 'green',
            title: 'Expense recorded',
            message: `${entry.entry_no} · ${money(amount)} posted to Profit & Loss.`,
          });
          reset();
        },
        onError: (error) => {
          notifications.show({
            color: 'red',
            title: 'Could not record expense',
            message:
              error instanceof ApiClientError
                ? error.message
                : error instanceof Error
                  ? error.message
                  : 'Unexpected error',
          });
        },
      },
    );
  };

  const confirmDelete = () => {
    if (!entryToDelete) return;
    deleteEntry.mutate(entryToDelete.id, {
      onSuccess: () => {
        notifications.show({
          color: 'green',
          title: 'Expense moved to recovery',
          message: `${entryToDelete.entry_no} can be restored from the Recovery page.`,
        });
        setEntryToDelete(null);
      },
      onError: (error) => {
        notifications.show({
          color: 'red',
          title: 'Could not delete expense',
          message: error instanceof ApiClientError ? error.message : 'Unexpected error',
        });
      },
    });
  };

  return (
    <div>
      <PageHeader
        title="Add Expense"
        subtitle="Record a simple expense. We post the accounting entry for you, and it appears in Profit & Loss."
      />

      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <Alert icon={<Info size={16} />} color="blue" variant="light" mb="md">
          <Text size="sm">
            Simple mode: choose what the expense was for, how much you paid, and whether it was paid
            from Cash or Bank. No debit/credit needed.
          </Text>
        </Alert>

        <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }} spacing="md">
          <NepaliDateField
            label="Date"
            value={toIsoDate(entryDate) ?? ''}
            onChange={(value) => setEntryDate(toDate(value || null))}
            required
          />
          <Select
            label="Expense category"
            placeholder="Select expense account"
            data={expenseOptions}
            value={expenseAccountId}
            onChange={setExpenseAccountId}
            searchable
            required
            nothingFoundMessage="No expense accounts"
          />
          <Select
            label="Paid from"
            placeholder="Cash or Bank"
            data={paidFromOptions}
            value={paidFromAccountId}
            onChange={setPaidFromAccountId}
            searchable
            required
            nothingFoundMessage="No cash/bank accounts"
          />
          <TextInput
            label="Amount"
            placeholder="0.00"
            inputMode="decimal"
            value={amount}
            onChange={(event) => setAmount(sanitizeAmount(event.currentTarget.value))}
            required
          />
          <TextInput
            label="Note"
            placeholder="What was this expense for?"
            value={narration}
            onChange={(event) => setNarration(event.currentTarget.value)}
          />
          <TextInput
            label="Reference (optional)"
            placeholder="Bill/receipt no."
            value={reference}
            onChange={(event) => setReference(event.currentTarget.value)}
          />
        </SimpleGrid>

        <Group justify="space-between" mt="lg" wrap="wrap">
          <Badge size="lg" variant="light" color="green" leftSection={<CheckCircle size={14} />}>
            Posts to Profit &amp; Loss automatically
          </Badge>
          <Group gap="sm">
            <Button variant="default" onClick={reset}>
              Clear
            </Button>
            <Button leftSection={<Receipt size={16} />} loading={createExpense.isPending} onClick={submit}>
              Record expense
            </Button>
          </Group>
        </Group>
      </div>

      <div className="mt-5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <Group justify="space-between" mb="sm" wrap="wrap">
          <div>
            <Text fw={600}>Recent manual expenses</Text>
            <Text size="xs" c="dimmed">Deleted expenses can be restored from Recovery. Date shown as AD/BS (follows top date mode).</Text>
          </div>
          <Text size="xs" c="dimmed">{recentExpenses.length} shown</Text>
        </Group>

        <div className="mb-4 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
          <TextInput
            label="Search"
            placeholder="Entry, note, reference..."
            value={search}
            onChange={(e) => setSearch(e.currentTarget.value)}
          />
          <DatePickerInput
            type="range"
            label={dateMode === 'BS' ? 'Date range (BS)' : 'Date range (AD)'}
            placeholder="Filter by date"
            value={dateRange}
            onChange={(v) => {
              const [a, b] = (v as [string | Date | null, string | Date | null] | null) ?? [null, null];
              const toKey = (x: string | Date | null) => {
                if (!x) return null;
                if (x instanceof Date) return toIsoDate(x);
                const s = String(x).slice(0, 10);
                if (dateMode !== 'BS') return s;
                try { return bsToAd(s) || null; } catch { return null; }
              };
              setDateRange([toKey(a) ?? null, toKey(b) ?? null]);
            }}
            clearable
          />
          <Select
            label="Expense category"
            placeholder="All categories"
            data={[...new Set((entriesQuery.data ?? []).filter((e)=>e.source_type==='manual_expense').map((e)=>expenseCategory(e)))].filter((v)=>v && v!=='—').map((v)=>({ value: v, label: v }))}
            value={filterCategory}
            onChange={setFilterCategory}
            clearable
            searchable
          />
          <Select
            label="Paid from"
            placeholder="All accounts"
            data={[...new Set((entriesQuery.data ?? []).filter((e)=>e.source_type==='manual_expense').map((e)=>paidFrom(e)))].filter((v)=>v && v!=='—').map((v)=>({ value: v, label: v }))}
            value={filterPaidFrom}
            onChange={setFilterPaidFrom}
            clearable
            searchable
          />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] border-separate border-spacing-0 text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-[var(--muted)]">
                <th className="border-b border-[var(--border)] py-2 pr-2 font-semibold">Entry</th>
                <th className="border-b border-[var(--border)] px-2 py-2 font-semibold">
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 hover:text-zinc-700"
                    onClick={() => { setAmountSort('none'); setDateSort((d) => (d === 'desc' ? 'asc' : 'desc')); }}
                    title="Sort by date"
                  >
                    Date (AD / BS)
                    {amountSort !== 'none' ? <ArrowsDownUp size={14} /> : dateSort === 'asc' ? <ArrowUp size={14} /> : <ArrowDown size={14} />}
                  </button>
                </th>
                <th className="border-b border-[var(--border)] px-2 py-2 font-semibold">Expense category</th>
                <th className="border-b border-[var(--border)] px-2 py-2 font-semibold">Paid from</th>
                <th className="border-b border-[var(--border)] px-2 py-2 font-semibold">Note</th>
                <th className="border-b border-[var(--border)] px-2 py-2 text-right font-semibold">
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 hover:text-zinc-700"
                    onClick={() => setAmountSort((s) => (s === 'desc' ? 'asc' : s === 'asc' ? 'none' : 'desc'))}
                    title="Sort by amount"
                  >
                    Amount
                    {amountSort === 'asc' ? <ArrowUp size={14} /> : amountSort === 'desc' ? <ArrowDown size={14} /> : <ArrowsDownUp size={14} />}
                  </button>
                </th>
                <th className="w-10 border-b border-[var(--border)] py-2" />
              </tr>
            </thead>
            <tbody>
              {recentExpenses.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-4 text-center text-[var(--muted)]">No manual expenses found.</td>
                </tr>
              ) : (
                recentExpenses.map((entry) => {
                  let bs = '—';
                  try { bs = adToBs(entry.entry_date) || '—'; } catch { bs = '—'; }
                  return (
                  <tr key={entry.id}>
                    <td className="border-b border-[var(--border)] py-2 pr-2 font-medium">{entry.entry_no}</td>
                    <td className="border-b border-[var(--border)] px-2 py-2 whitespace-nowrap">
                      <div>{entry.entry_date}</div>
                      <div className="text-xs text-[var(--muted)]">BS: {bs}</div>
                    </td>
                    <td className="border-b border-[var(--border)] px-2 py-2">{expenseCategory(entry)}</td>
                    <td className="border-b border-[var(--border)] px-2 py-2">{paidFrom(entry)}</td>
                    <td className="border-b border-[var(--border)] px-2 py-2 text-[var(--muted)]">
                      {entry.narration || entry.reference || '—'}
                    </td>
                    <td className="border-b border-[var(--border)] px-2 py-2 text-right tabular-nums">
                      {money(entryAmount(entry))}
                    </td>
                    <td className="border-b border-[var(--border)] py-2 text-right">
                      <ActionIcon
                        variant="subtle"
                        color="red"
                        aria-label={`Delete ${entry.entry_no}`}
                        onClick={() => setEntryToDelete(entry)}
                      >
                        <Trash size={16} />
                      </ActionIcon>
                    </td>
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        opened={Boolean(entryToDelete)}
        onClose={() => setEntryToDelete(null)}
        title="Move expense to recovery?"
        centered
      >
        <Stack gap="sm">
          <Text size="sm">
            {entryToDelete?.entry_no} will be removed from reports, but it can be restored from the
            Recovery page.
          </Text>
          <Group justify="flex-end">
            <Button variant="subtle" onClick={() => setEntryToDelete(null)}>Cancel</Button>
            <Button color="red" loading={deleteEntry.isPending} onClick={confirmDelete}>
              Move to recovery
            </Button>
          </Group>
        </Stack>
      </Modal>
    </div>
  );
}
