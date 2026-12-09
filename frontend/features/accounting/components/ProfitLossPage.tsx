'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Badge, SimpleGrid } from '@mantine/core';
import { Bank, Coins, TrendUp, Percent } from '@phosphor-icons/react';
import { PageHeader, KPICard, ErrorState, LoadingState } from '@/components/shared';
import { downloadCsv } from '@/lib/exportCsv';
import { formatDate } from '@/lib/format';
import { useAccountingSettings, useJournalEntries, useProfitLoss } from '../api';
import StatementShell, { type DateFilters, EMPTY_STATEMENT_DATES, toIsoDate } from './StatementShell';
import { AmountRow, StatementSection, useMoney } from './StatementRows';

export default function ProfitLossPage() {
  const [dates, setDates] = useState<DateFilters>(EMPTY_STATEMENT_DATES);
  const filters = { date_from: toIsoDate(dates.date_from), date_to: toIsoDate(dates.date_to) };
  const settingsQuery = useAccountingSettings();
  const engine = settingsQuery.data?.report_engine ?? 'gl';
  const query = useProfitLoss(filters, engine);
  const expensesQuery = useJournalEntries({
    limit: 5,
    voucher_type: 'expense',
    status: 'posted',
    date_from: filters.date_from,
    date_to: filters.date_to,
  });
  const money = useMoney('NPR');
  const data = query.data;
  const detailLines = (data?.lines ?? []).filter(
    (line) => /^\d{4}$/.test(line.key ?? '') && !line.key?.startsWith('4'),
  );
  const cogsLines = detailLines.filter((line) => line.key?.startsWith('50'));
  const recentExpenses = (expensesQuery.data ?? []).filter(
    (e) =>
      e.status !== 'void' &&
      !['supplier_payment', 'supplier_payment_reversal', 'supplier_bill', 'supplier_bill_reversal'].includes(e.source_type ?? ''),
  );
  const expenseLabel = (entry: (typeof recentExpenses)[number]) => {
    const narration = entry.narration?.trim();
    if (narration) return narration;
    const debit = entry.lines.find((l) => Number(l.debit) > 0);
    return debit?.description?.trim() || entry.reference || entry.entry_no;
  };
  const expenseAmount = (entry: (typeof recentExpenses)[number]) =>
    entry.lines.reduce((sum, l) => sum + Number(l.debit || 0), 0);

  const handleExport = () => {
    const rows = (data?.lines ?? []).map((l) => [l.label, l.amount]);
    downloadCsv('profit-and-loss.csv', ['Line', 'Amount'], rows);
  };

  const period =
    dates.date_from || dates.date_to
      ? `${toIsoDate(dates.date_from) ?? 'start'} → ${toIsoDate(dates.date_to) ?? 'today'}`
      : 'All time';

  return (
    <div>
      <PageHeader
        title="Profit & Loss"
        subtitle="Revenue, supplier-paid cost of goods and named expenses for the period."
        actions={
          <Badge variant="light" color={engine === 'gl' ? 'green' : 'gray'}>
            {engine === 'gl' ? 'General ledger' : 'Legacy engine'}
          </Badge>
        }
      />

      {data && (
        <SimpleGrid cols={4} spacing="md" className="mb-4">
          <KPICard
            icon={<Bank size={20} weight="duotone" />}
            label="Revenue"
            value={Number(data.revenue)}
            prefix="Rs "
            format="compact"
          />
          <KPICard
            icon={<Coins size={20} weight="duotone" />}
            label="Cost of Goods Sold"
            value={Number(data.cogs)}
            prefix="Rs "
            format="compact"
          />
          <KPICard
            icon={<TrendUp size={20} weight="duotone" />}
            label="Net Profit"
            value={Number(data.net_profit)}
            prefix="Rs "
            format="compact"
          />
          <KPICard
            icon={<Percent size={20} weight="duotone" />}
            label="Net Margin"
            value={Number(data.net_margin_pct)}
            prefix=""
            trend={undefined}
          />
        </SimpleGrid>
      )}

      <StatementShell
        title="Profit & Loss Statement"
        subtitle={period}
        dates={dates}
        onDatesChange={setDates}
        onExport={handleExport}
      >
        {query.isLoading ? (
          <LoadingState label="Computing profit & loss…" />
        ) : query.isError ? (
          <ErrorState retry={() => query.refetch()} />
        ) : (
          <>
            <StatementSection title="Income">
              <AmountRow label="Revenue (Sales)" amount={money(data?.revenue ?? '0')} />
            </StatementSection>

            <StatementSection
              title="Cost of Sales"
              footer={
                <>
                  <AmountRow
                    label="Total Cost of Sales"
                    amount={money(data?.cogs ?? '0')}
                    strong
                  />
                  <AmountRow
                    label="Gross Profit"
                    amount={money(data?.gross_profit ?? '0')}
                    strong
                  />
                </>
              }
            >
              {cogsLines.length ? (
                cogsLines.map((line) => (
                  <AmountRow
                    key={`${line.key}-${line.label}`}
                    label={line.label}
                    amount={money(line.amount)}
                    indent
                    muted
                  />
                ))
              ) : (
                <AmountRow
                  label="Cost of Goods Sold"
                  amount={money(data?.cogs ?? '0')}
                  muted
                />
              )}
            </StatementSection>

            <StatementSection
              title="Operating Expenses"
              footer={
                <AmountRow
                  label="Total Operating Expenses"
                  amount={money(data?.operating_expenses ?? '0')}
                  strong
                />
              }
            >
              {recentExpenses.length ? (
                recentExpenses.map((entry) => (
                  <AmountRow
                    key={entry.id}
                    label={`${expenseLabel(entry)} · ${formatDate(entry.entry_date)}`}
                    amount={money(expenseAmount(entry))}
                    indent
                    muted
                  />
                ))
              ) : (
                <AmountRow
                  label="Operating Expenses"
                  amount={money(data?.operating_expenses ?? '0')}
                  muted
                />
              )}
              <div className="px-3 py-2">
                <Link href="/accounting/add-expense" className="text-sm font-medium text-brand-700 hover:underline">
                  {recentExpenses.length ? 'View more expenses' : 'Add expense'}
                </Link>
              </div>
            </StatementSection>

            <div className="mt-2 flex items-center justify-between rounded-xl bg-brand-50 px-4 py-3">
              <span className="text-sm font-bold uppercase tracking-wide text-brand-800">
                Net Profit
              </span>
              <span className="tabular-nums text-base font-bold text-brand-800">
                {money(data?.net_profit ?? '0')}
              </span>
            </div>

            <p className="mt-4 text-xs text-[var(--muted)]">
              Gross margin {Number(data?.gross_margin_pct ?? 0).toFixed(1)}% · Net margin{' '}
              {Number(data?.net_margin_pct ?? 0).toFixed(1)}% · COGS basis:{' '}
              {data?.cogs_basis === 'gl'
                ? 'supplier payments / GL'
                : data?.cogs_basis === 'cost_price'
                  ? 'variant cost price'
                  : 'purchases'}
            </p>
          </>
        )}
      </StatementShell>
    </div>
  );
}
