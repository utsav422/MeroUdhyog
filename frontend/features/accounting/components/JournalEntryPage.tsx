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
import { CheckCircle, Info, Plus, Trash, WarningCircle } from '@phosphor-icons/react';
import { PageHeader } from '@/components/shared';
import { ApiClientError } from '@/lib/api-client';
import {
  useAccounts,
  useCreateJournalEntry,
  useDeleteJournalEntry,
  useJournalEntries,
  type JournalEntry,
  type JournalEntryInput,
} from '../api';
import { toIsoDate } from './StatementShell';
import { useMoney } from './StatementRows';

type LineDraft = {
  key: string;
  account_id: string | null;
  description: string;
  debit: string;
  credit: string;
};

let lineCounter = 0;

function blankLine(): LineDraft {
  lineCounter += 1;
  return { key: `line-${lineCounter}`, account_id: null, description: '', debit: '', credit: '' };
}

function sanitizeAmount(value: string) {
  const cleaned = value.replace(/[^0-9.]/g, '');
  const [whole, ...parts] = cleaned.split('.');
  return parts.length ? `${whole}.${parts.join('').slice(0, 2)}` : whole;
}

const VOUCHER_TYPES = [
  { value: 'journal', label: 'Journal' },
  { value: 'contra', label: 'Contra' },
  { value: 'adjustment', label: 'Adjustment' },
  { value: 'payment', label: 'Payment' },
  { value: 'receipt', label: 'Receipt' },
];

function toDate(value: Date | string | null | undefined): Date | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

export default function JournalEntryPage() {
  const accountsQuery = useAccounts();
  const createEntry = useCreateJournalEntry();
  const deleteEntry = useDeleteJournalEntry();
  const entriesQuery = useJournalEntries({ limit: 10 });
  const money = useMoney('NPR');
  const [entryToDelete, setEntryToDelete] = useState<JournalEntry | null>(null);
  const [entryDate, setEntryDate] = useState<Date | null>(new Date());
  const [voucherType, setVoucherType] = useState<JournalEntryInput['voucher_type']>('journal');
  const [reference, setReference] = useState('');
  const [narration, setNarration] = useState('');
  const [lines, setLines] = useState<LineDraft[]>([blankLine(), blankLine()]);

  const accountOptions = useMemo(
    () =>
      (accountsQuery.data ?? [])
        .filter((account) => account.is_active && !account.is_group)
        .map((account) => ({ value: account.id, label: `${account.code} · ${account.name}` })),
    [accountsQuery.data],
  );

  const totals = useMemo(() => {
    const debit = lines.reduce((sum, line) => sum + (Number(line.debit) || 0), 0);
    const credit = lines.reduce((sum, line) => sum + (Number(line.credit) || 0), 0);
    return { debit, credit, difference: debit - credit };
  }, [lines]);

  const populatedLines = lines.filter(
    (line) => line.account_id && (Number(line.debit) > 0 || Number(line.credit) > 0),
  );
  const incompleteLines = lines.filter(
    (line) =>
      (line.account_id && !(Number(line.debit) > 0 || Number(line.credit) > 0)) ||
      (!line.account_id && (Number(line.debit) > 0 || Number(line.credit) > 0)),
  );
  const balanced =
    populatedLines.length >= 2 && totals.debit > 0 && Math.abs(totals.difference) < 0.005;
  const accountById = useMemo(
    () => new Map((accountsQuery.data ?? []).map((account) => [account.id, account])),
    [accountsQuery.data],
  );
  const recentEntries = (entriesQuery.data ?? []).filter(
    (entry) => !entry.source_type || entry.source_type === 'manual_expense',
  );
  const accountLabel = (accountId?: string | null) => {
    const account = accountId ? accountById.get(accountId) : undefined;
    return account ? `${account.code} · ${account.name}` : '—';
  };
  const expenseCategory = (entry: JournalEntry) => {
    const line = entry.lines.find((l) => Number(l.debit) > 0);
    return accountLabel(line?.account_id);
  };
  const paidFrom = (entry: JournalEntry) => {
    const line = entry.lines.find((l) => Number(l.credit) > 0);
    return accountLabel(line?.account_id);
  };

  const updateLine = (key: string, patch: Partial<LineDraft>) => {
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  };

  const reset = () => {
    setReference('');
    setNarration('');
    setLines([blankLine(), blankLine()]);
  };

  const submit = () => {
    if (incompleteLines.length > 0) {
      notifications.show({
        color: 'red',
        title: 'Complete every line',
        message: 'Each populated line needs an account and either a debit or a credit amount.',
      });
      return;
    }
    if (populatedLines.length < 2) {
      notifications.show({
        color: 'red',
        title: 'Add at least two lines',
        message: 'A journal entry needs at least one debit line and one credit line.',
      });
      return;
    }
    if (!balanced) {
      notifications.show({
        color: 'red',
        title: 'Entry is not balanced',
        message: `Debit ${money(totals.debit)} vs credit ${money(totals.credit)}. Make them equal before posting.`,
      });
      return;
    }
    const iso = toIsoDate(entryDate);
    if (!iso) {
      notifications.show({ color: 'red', title: 'Choose an entry date', message: 'An entry date is required.' });
      return;
    }
    createEntry.mutate(
      {
        entry_date: iso,
        voucher_type: voucherType,
        reference: reference.trim() || null,
        narration: narration.trim() || null,
        lines: populatedLines.map((line) => ({
          account_id: line.account_id as string,
          debit: line.debit || '0',
          credit: line.credit || '0',
          description: line.description.trim() || null,
        })),
      },
      {
        onSuccess: (entry) => {
          notifications.show({
            color: 'green',
            title: 'Journal entry posted',
            message: `${entry.entry_no} · ${money(totals.debit)}`,
          });
          reset();
        },
        onError: (error) => {
          notifications.show({
            color: 'red',
            title: 'Could not post journal entry',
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
          title: 'Voucher moved to recovery',
          message: `${entryToDelete.entry_no} can be restored from the Recovery page.`,
        });
        setEntryToDelete(null);
      },
      onError: (error) => {
        notifications.show({
          color: 'red',
          title: 'Could not delete voucher',
          message: error instanceof ApiClientError ? error.message : 'Unexpected error',
        });
      },
    });
  };

  return (
    <div>
      <PageHeader
        title="Voucher Entry (Advanced)"
        subtitle="For accountants: post a balanced manual journal entry. For normal expenses, use Add Expense instead."
      />

      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <Alert icon={<Info size={16} />} color="blue" variant="light" mb="md">
          <Text size="sm">
            Double-entry rule: each line is either a <b>Debit</b> or a <b>Credit</b>, not both.
            Pick an account, enter an amount in one column, and make sure total debits equal total
            credits. Example: <code>1010 Cash</code> debit 100 and <code>3010 Capital</code> credit 100.
          </Text>
        </Alert>
        <SimpleGrid cols={{ base: 1, sm: 2, lg: 4 }} spacing="md" className="mb-5">
          <DatePickerInput
            label="Entry date"
            value={entryDate}
            onChange={(value) => setEntryDate(toDate(value as Date | null))}
            required
          />
          <Select
            label="Voucher type"
            data={VOUCHER_TYPES}
            value={voucherType}
            onChange={(value) =>
              setVoucherType((value ?? 'journal') as JournalEntryInput['voucher_type'])
            }
            allowDeselect={false}
          />
          <TextInput
            label="Reference"
            placeholder="Invoice, cheque or document no."
            value={reference}
            onChange={(event) => setReference(event.currentTarget.value)}
          />
          <TextInput
            label="Narration"
            placeholder="What is this entry for?"
            value={narration}
            onChange={(event) => setNarration(event.currentTarget.value)}
          />
        </SimpleGrid>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-separate border-spacing-0 text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-[var(--muted)]">
                <th className="border-b border-[var(--border)] py-2 pr-2 font-semibold">Account</th>
                <th className="border-b border-[var(--border)] px-2 py-2 font-semibold">Description</th>
                <th className="border-b border-[var(--border)] px-2 py-2 text-right font-semibold">Debit</th>
                <th className="border-b border-[var(--border)] px-2 py-2 text-right font-semibold">Credit</th>
                <th className="w-10 border-b border-[var(--border)] py-2" />
              </tr>
            </thead>
            <tbody>
              {lines.map((line) => (
                <tr key={line.key}>
                  <td className="border-b border-[var(--border)] py-2 pr-2 align-top">
                    <Select
                      placeholder="Choose account"
                      data={accountOptions}
                      value={line.account_id}
                      onChange={(value) => updateLine(line.key, { account_id: value })}
                      searchable
                      nothingFoundMessage="No accounts"
                    />
                  </td>
                  <td className="border-b border-[var(--border)] px-2 py-2 align-top">
                    <TextInput
                      placeholder="Line description"
                      value={line.description}
                      onChange={(event) => updateLine(line.key, { description: event.currentTarget.value })}
                    />
                  </td>
                  <td className="border-b border-[var(--border)] px-2 py-2 align-top">
                    <TextInput
                      placeholder="0.00"
                      inputMode="decimal"
                      value={line.debit}
                      onChange={(event) => {
                        const debit = sanitizeAmount(event.currentTarget.value);
                        updateLine(line.key, {
                          debit,
                          credit: debit ? '' : line.credit,
                        });
                      }}
                      className="text-right"
                    />
                  </td>
                  <td className="border-b border-[var(--border)] px-2 py-2 align-top">
                    <TextInput
                      placeholder="0.00"
                      inputMode="decimal"
                      value={line.credit}
                      onChange={(event) => {
                        const credit = sanitizeAmount(event.currentTarget.value);
                        updateLine(line.key, {
                          credit,
                          debit: credit ? '' : line.debit,
                        });
                      }}
                      className="text-right"
                    />
                  </td>
                  <td className="border-b border-[var(--border)] py-2 text-right align-top">
                    <ActionIcon
                      variant="subtle"
                      color="red"
                      aria-label="Remove line"
                      disabled={lines.length <= 2}
                      onClick={() => setLines((current) => current.filter((row) => row.key !== line.key))}
                    >
                      <Trash size={16} />
                    </ActionIcon>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={2} className="py-3 pr-2">
                  <Button
                    variant="light"
                    size="xs"
                    leftSection={<Plus size={14} />}
                    onClick={() => setLines((current) => [...current, blankLine()])}
                  >
                    Add line
                  </Button>
                </td>
                <td className="px-2 py-3 text-right font-semibold tabular-nums">{money(totals.debit)}</td>
                <td className="px-2 py-3 text-right font-semibold tabular-nums">{money(totals.credit)}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>

        <Group justify="space-between" mt="lg" wrap="wrap">
          <Badge
            size="lg"
            variant="light"
            color={balanced ? 'green' : 'orange'}
            leftSection={balanced ? <CheckCircle size={14} /> : <WarningCircle size={14} />}
          >
            {balanced
              ? 'Balanced'
              : `Out of balance by ${money(Math.abs(totals.difference))}`}
          </Badge>
          <Group gap="sm">
            <Button variant="default" onClick={reset}>
              Clear
            </Button>
            <Button loading={createEntry.isPending} onClick={submit}>
              Post journal entry
            </Button>
          </Group>
        </Group>
      </div>

      <div className="mt-5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <Group justify="space-between" mb="sm" wrap="wrap">
          <Text fw={600}>Recent manual vouchers</Text>
          <Text size="xs" c="dimmed">
            Deleted vouchers are kept in Recovery.
          </Text>
        </Group>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] border-separate border-spacing-0 text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-[var(--muted)]">
                <th className="border-b border-[var(--border)] py-2 pr-2 font-semibold">Entry</th>
                <th className="border-b border-[var(--border)] px-2 py-2 font-semibold">Date</th>
                <th className="border-b border-[var(--border)] px-2 py-2 font-semibold">Type</th>
                <th className="border-b border-[var(--border)] px-2 py-2 font-semibold">Expense category</th>
                <th className="border-b border-[var(--border)] px-2 py-2 font-semibold">Paid from</th>
                <th className="border-b border-[var(--border)] px-2 py-2 text-right font-semibold">
                  Amount
                </th>
                <th className="w-10 border-b border-[var(--border)] py-2" />
              </tr>
            </thead>
            <tbody>
              {recentEntries.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-4 text-center text-[var(--muted)]">
                    No manual vouchers yet.
                  </td>
                </tr>
              ) : (
                recentEntries.map((entry) => (
                  <tr key={entry.id}>
                    <td className="border-b border-[var(--border)] py-2 pr-2 font-medium">
                      {entry.entry_no}
                    </td>
                    <td className="border-b border-[var(--border)] px-2 py-2">{entry.entry_date}</td>
                    <td className="border-b border-[var(--border)] px-2 py-2 capitalize">
                      {entry.source_type === 'manual_expense' ? 'expense' : entry.voucher_type}
                    </td>
                    <td className="border-b border-[var(--border)] px-2 py-2">{expenseCategory(entry)}</td>
                    <td className="border-b border-[var(--border)] px-2 py-2">{paidFrom(entry)}</td>
                    <td className="border-b border-[var(--border)] px-2 py-2 text-right tabular-nums">
                      {money(
                        entry.lines.reduce((sum, line) => sum + Number(line.debit), 0),
                      )}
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
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        opened={Boolean(entryToDelete)}
        onClose={() => setEntryToDelete(null)}
        title="Move voucher to recovery?"
        centered
      >
        <Stack gap="sm">
          <Text size="sm">
            {entryToDelete?.entry_no} will be removed from the day book and reports, but it can be
            restored from the Recovery page.
          </Text>
          <Group justify="flex-end">
            <Button variant="subtle" onClick={() => setEntryToDelete(null)}>
              Cancel
            </Button>
            <Button color="red" loading={deleteEntry.isPending} onClick={confirmDelete}>
              Move to recovery
            </Button>
          </Group>
        </Stack>
      </Modal>

      <div className="mt-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 text-sm text-[var(--muted)]">
        Manual vouchers use the next sequence number for their voucher type and are blocked when the
        entry date falls in a closed accounting period. Only active, non-group accounts can be posted.
        If posting fails, the red notification shows the API reason.
      </div>
    </div>
  );
}
