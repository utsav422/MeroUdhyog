'use client';

import { Button, Table, Text } from '@mantine/core';
import { DownloadSimple } from '@phosphor-icons/react';
import { EmptyState } from '@/components/shared';
import { downloadCsv } from '@/lib/exportCsv';
import { formatDate, formatMoney } from '@/lib/format';
import type { SupplierLedgerEntry } from '../api';
import { paymentMethodLabel } from '../../khata/constants';

function balanceLabel(balance: string, side: SupplierLedgerEntry['balance_side']): string {
  if (side === 'zero') return '—';
  const formatted = formatMoney(Math.abs(Number(balance)));
  return side === 'cr' ? `${formatted} Cr` : `${formatted} Dr`;
}

function refLabel(entry: SupplierLedgerEntry): string {
  if (entry.entry_type === 'bill') return entry.bill_number || entry.ref || '—';
  return entry.payment_number || entry.reference_no || entry.ref || '—';
}

function particularLabel(entry: SupplierLedgerEntry): string {
  if (entry.entry_type === 'bill') return 'To Purchase / Bill';
  return entry.method
    ? `By Payment Made (${paymentMethodLabel(entry.method)})`
    : 'By Payment Made';
}

export default function SupplierLedgerTable({
  ledger,
  supplierName,
  summary,
}: {
  ledger: SupplierLedgerEntry[];
  supplierName: string;
  summary: {
    debit: string;
    credit: string;
    balance: string;
    side: SupplierLedgerEntry['balance_side'];
  };
}) {
  const hasTotals = Number(summary.debit) !== 0 || Number(summary.credit) !== 0;

  const exportCsv = () => {
    const rows: Array<Array<string | number | null | undefined>> = ledger.map((entry) => [
      formatDate(entry.date),
      particularLabel(entry),
      refLabel(entry),
      entry.debit ?? '',
      entry.credit ?? '',
      entry.balance,
      entry.balance_side === 'zero' ? '' : entry.balance_side.toUpperCase(),
    ]);
    if (hasTotals) {
      rows.push([]);
      rows.push([
        '',
        'TOTAL',
        '',
        Number(summary.debit).toFixed(2),
        Number(summary.credit).toFixed(2),
        summary.balance,
        summary.side === 'zero' ? '' : summary.side.toUpperCase(),
      ]);
    }
    downloadCsv(`supplier-ledger-${supplierName.replace(/[^\w-]+/g, '-')}.csv`, [
      'Date',
      'Particulars',
      'Ref',
      'Debit',
      'Credit',
      'Running Balance',
      'Balance Side',
    ], rows);
  };

  return (
    <div className="rounded-2xl border border-zinc-100 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-100 px-6 py-4">
        <div>
          <Text fw={600} size="md" className="text-zinc-800">
            Ledger
          </Text>
          <Text size="xs" c="dimmed" className="mt-0.5">
            {supplierName} · newest to oldest with running balance
          </Text>
        </div>
        {ledger.length > 0 && (
          <Button
            variant="default"
            size="xs"
            leftSection={<DownloadSimple size={15} />}
            onClick={exportCsv}
          >
            Export CSV
          </Button>
        )}
      </div>

      {ledger.length === 0 ? (
        <EmptyState
          title="No ledger entries"
          description="Supplier bills and payments will appear here as a running account."
        />
      ) : (
        <div className="overflow-x-auto">
          <Table verticalSpacing="sm" horizontalSpacing="md">
            <Table.Thead>
              <Table.Tr className="text-zinc-400">
                <Table.Th className="text-xs font-semibold uppercase tracking-wider">Date</Table.Th>
                <Table.Th className="text-xs font-semibold uppercase tracking-wider">Particulars</Table.Th>
                <Table.Th className="text-xs font-semibold uppercase tracking-wider">Ref</Table.Th>
                <Table.Th className="text-xs font-semibold uppercase tracking-wider" ta="right">Debit</Table.Th>
                <Table.Th className="text-xs font-semibold uppercase tracking-wider" ta="right">Credit</Table.Th>
                <Table.Th className="text-xs font-semibold uppercase tracking-wider" ta="right">Balance</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {ledger.map((entry, idx) => (
                <Table.Tr key={`${entry.entry_type}-${refLabel(entry)}-${idx}`}>
                  <Table.Td className="whitespace-nowrap text-zinc-600">
                    {formatDate(entry.date)}
                  </Table.Td>
                  <Table.Td className="whitespace-nowrap text-zinc-700">
                    {particularLabel(entry)}
                  </Table.Td>
                  <Table.Td className="font-medium text-zinc-600">{refLabel(entry)}</Table.Td>
                  <Table.Td ta="right" className="text-zinc-700">
                    {entry.debit ? formatMoney(entry.debit) : <span className="text-zinc-300">—</span>}
                  </Table.Td>
                  <Table.Td ta="right" className="text-zinc-700">
                    {entry.credit ? formatMoney(entry.credit) : <span className="text-zinc-300">—</span>}
                  </Table.Td>
                  <Table.Td
                    ta="right"
                    fw={600}
                    className={entry.balance_side === 'cr' ? 'text-success-700' : 'text-zinc-900'}
                  >
                    {balanceLabel(entry.balance, entry.balance_side)}
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
            {hasTotals && (
              <Table.Tfoot>
                <Table.Tr className="bg-zinc-50/70">
                  <Table.Td colSpan={3} fw={700} className="text-zinc-800">
                    Total
                  </Table.Td>
                  <Table.Td ta="right" fw={700} className="text-zinc-900">
                    {formatMoney(summary.debit)}
                  </Table.Td>
                  <Table.Td ta="right" fw={700} className="text-zinc-900">
                    {formatMoney(summary.credit)}
                  </Table.Td>
                  <Table.Td
                    ta="right"
                    fw={700}
                    className={summary.side === 'cr' ? 'text-success-700' : 'text-zinc-900'}
                  >
                    {balanceLabel(summary.balance, summary.side)}
                  </Table.Td>
                </Table.Tr>
              </Table.Tfoot>
            )}
          </Table>
        </div>
      )}
    </div>
  );
}
