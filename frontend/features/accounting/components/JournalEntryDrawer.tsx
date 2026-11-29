'use client';

import { useState } from 'react';
import {
  Badge,
  Button,
  Drawer,
  Group,
  Loader,
  Modal,
  Stack,
  Table,
  Text,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { Trash } from '@phosphor-icons/react';
import { ApiClientError } from '@/lib/api-client';
import { useAccounts, useDeleteJournalEntry, useJournalEntry } from '../api';
import { useMoney } from './StatementRows';

export default function JournalEntryDrawer({
  entryId,
  onClose,
}: {
  entryId: string | null;
  onClose: () => void;
}) {
  const query = useJournalEntry(entryId);
  const accountsQuery = useAccounts();
  const deleteEntry = useDeleteJournalEntry();
  const money = useMoney('NPR');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const entry = query.data;

  const accountById = new Map(
    (accountsQuery.data ?? []).map((account) => [
      account.id,
      `${account.code} · ${account.name}`,
    ]),
  );

  const totalDebit = entry?.lines.reduce((sum, line) => sum + Number(line.debit), 0) ?? 0;
  const totalCredit = entry?.lines.reduce((sum, line) => sum + Number(line.credit), 0) ?? 0;

  const confirmDelete = () => {
    if (!entry) return;
    deleteEntry.mutate(entry.id, {
      onSuccess: () => {
        notifications.show({
          color: 'green',
          title: 'Voucher moved to recovery',
          message: `${entry.entry_no} can be restored from the Recovery page.`,
        });
        setConfirmOpen(false);
        onClose();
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
    <Drawer
      opened={!!entryId}
      onClose={onClose}
      position="right"
      size="lg"
      title={entry ? `${entry.entry_no} · ${entry.voucher_type}` : 'Journal entry'}
    >
      {query.isLoading && (
        <div className="flex justify-center py-10">
          <Loader size="sm" />
        </div>
      )}
      {query.isError && (
        <Text c="red" size="sm">
          Could not load this journal entry.
        </Text>
      )}
      {entry && (
        <Stack>
          <Group gap="xs" wrap="wrap">
            <Badge variant="light" color={entry.status === 'posted' ? 'green' : 'gray'}>
              {entry.status}
            </Badge>
            <Text size="sm" c="dimmed">
              {entry.entry_date}
            </Text>
            {entry.reference && (
              <Text size="sm" c="dimmed">
                Ref: {entry.reference}
              </Text>
            )}
            {entry.source_type && (
              <Badge variant="outline" color="gray">
                {entry.source_type}
              </Badge>
            )}
          </Group>

          {entry.narration && <Text size="sm">{entry.narration}</Text>}

          <Table.ScrollContainer minWidth={520}>
            <Table striped withTableBorder verticalSpacing="xs">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Account</Table.Th>
                  <Table.Th>Description</Table.Th>
                  <Table.Th ta="right">Debit</Table.Th>
                  <Table.Th ta="right">Credit</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {entry.lines.map((line) => (
                  <Table.Tr key={line.id}>
                    <Table.Td>{accountById.get(line.account_id) ?? 'Unknown account'}</Table.Td>
                    <Table.Td>
                      <Text size="sm" c="dimmed">
                        {line.description || '—'}
                      </Text>
                    </Table.Td>
                    <Table.Td ta="right" className="tabular-nums">
                      {Number(line.debit) ? money(line.debit) : '—'}
                    </Table.Td>
                    <Table.Td ta="right" className="tabular-nums">
                      {Number(line.credit) ? money(line.credit) : '—'}
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
              <Table.Tfoot>
                <Table.Tr>
                  <Table.Th colSpan={2}>Total</Table.Th>
                  <Table.Th ta="right" className="tabular-nums">
                    {money(totalDebit)}
                  </Table.Th>
                  <Table.Th ta="right" className="tabular-nums">
                    {money(totalCredit)}
                  </Table.Th>
                </Table.Tr>
              </Table.Tfoot>
            </Table>
          </Table.ScrollContainer>

          {!entry.source_type && (
            <Group justify="flex-end" mt="lg">
              <Button
                variant="light"
                color="red"
                leftSection={<Trash size={14} />}
                onClick={() => setConfirmOpen(true)}
              >
                Delete voucher
              </Button>
            </Group>
          )}
        </Stack>
      )}

      <Modal
        opened={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Move voucher to recovery?"
        centered
      >
        <Stack gap="sm">
          <Text size="sm">
            {entry?.entry_no} will be removed from the day book and reports, but it can be restored
            from the Recovery page.
          </Text>
          <Group justify="flex-end">
            <Button variant="subtle" onClick={() => setConfirmOpen(false)}>
              Cancel
            </Button>
            <Button color="red" loading={deleteEntry.isPending} onClick={confirmDelete}>
              Move to recovery
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Drawer>
  );
}
