'use client';

import { useMemo, useState } from 'react';
import { ActionIcon, Badge, Button, Group, Modal, Stack, Text, TextInput, Textarea } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import { Check, PencilSimple, Plus, Trash } from '@phosphor-icons/react';
import { PageHeader, DataTable, EmptyState } from '@/components/shared';
import type { Column } from '@/components/shared';
import { formatDate } from '@/lib/format';
import NepaliDateField from '@/features/khata/components/NepaliDateField';
import {
  useCreateDocument,
  useDeleteDocument,
  useDocuments,
  useRenewDocument,
  useUpdateDocument,
  type DocumentRow,
} from '../api';

type FormState = {
  name: string;
  document_type: string;
  reference_number: string;
  renew_date: string | null;
  notes: string;
};

const emptyForm = (): FormState => ({
  name: '',
  document_type: '',
  reference_number: '',
  renew_date: null,
  notes: '',
});

function daysUntil(dateStr: string | null) {
  if (!dateStr) return null;
  const today = new Date();
  const t = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const d = new Date(dateStr + 'T00:00:00').getTime();
  return Math.round((d - t) / (24 * 60 * 60 * 1000));
}


export default function DocumentsPage() {
  const docsQuery = useDocuments();
  const create = useCreateDocument();
  const update = useUpdateDocument();
  const renew = useRenewDocument();
  const del = useDeleteDocument();

  const [opened, { open, close }] = useDisclosure(false);
  const [editing, setEditing] = useState<DocumentRow | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm());
  const [deleteTarget, setDeleteTarget] = useState<DocumentRow | null>(null);
const setField = <K extends keyof FormState>(key: K, value: FormState[K]) =>
  setForm((f) => ({ ...f, [key]: value }));
  const rows = docsQuery.data ?? [];

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm());
    open();
  };

  const openEdit = (row: DocumentRow) => {
    setEditing(row);
    setForm({
      name: row.name,
      document_type: row.document_type ?? '',
      reference_number: row.reference_number ?? '',
      renew_date: row.renew_date ?? null,
      notes: row.notes ?? '',
    });
    open();
  };

  const submit = async () => {
    if (!form.name.trim()) return;
    const payload = {
      name: form.name.trim(),
      document_type: form.document_type.trim() || null,
      reference_number: form.reference_number.trim() || null,
      renew_date: form.renew_date || null,
      notes: form.notes.trim() || null,
    };
    try {
      if (editing) {
        await update.mutateAsync({ id: editing.id, ...payload });
        notifications.show({ message: 'Document updated', color: 'green' });
      } else {
        await create.mutateAsync(payload);
        notifications.show({ message: 'Document added', color: 'green' });
      }
      close();
    } catch (e) {
      notifications.show({ message: e instanceof Error ? e.message : 'Save failed', color: 'red' });
    }
  };

  const columns: Column<DocumentRow>[] = useMemo(() => [
    { key: 'name', header: 'Name', render: (r) => <Text size="sm" fw={500}>{r.name}</Text> },
    { key: 'type', header: 'Type', render: (r) => r.document_type || '—' },
    { key: 'ref', header: 'Reference', render: (r) => r.reference_number || '—' },
    {
      key: 'renew',
      header: 'Renew date',
      render: (r) => {
        const days = daysUntil(r.renew_date);
        return (
          <Group gap={8}>
            <span>{r.renew_date ? formatDate(r.renew_date) : '—'}</span>
            {days !== null && days <= 7 && days >= 0 && <Badge color="orange" size="xs">Due in {days}d</Badge>}
            {days !== null && days < 0 && <Badge color="red" size="xs">Overdue</Badge>}
          </Group>
        );
      },
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => {
        const days = daysUntil(r.renew_date);
        if (!r.renew_date) return <Badge color="gray" variant="light">No renew date</Badge>;
        if (r.renewed_at) return <Badge color="green" variant="light">Renewed</Badge>;
        if (days !== null && days < 0) return <Badge color="red" variant="light">Needs renewal</Badge>;
        if (days !== null && days <= 7) return <Badge color="orange" variant="light">Due soon</Badge>;
        return <Badge color="green" variant="light">OK</Badge>;
      },
    },
    { key: 'renewed', header: 'Last renewed', render: (r) => (r.renewed_at ? formatDate(r.renewed_at) : '—') },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (r) => (
        <Group gap={4} justify="flex-end" wrap="nowrap">
          {r.renew_date && !r.renewed_at && (
            <ActionIcon
              variant="subtle"
              color="green"
              title="Mark as renewed"
              loading={renew.isPending}
              onClick={() =>
                renew.mutate(r.id, {
                  onSuccess: () => notifications.show({ message: 'Marked as renewed. Reminder cleared.', color: 'green' }),
                  onError: (e) => notifications.show({ message: e instanceof Error ? e.message : 'Failed', color: 'red' }),
                })
              }
            >
              <Check size={16} />
            </ActionIcon>
          )}
          <ActionIcon variant="subtle" color="gray" onClick={() => openEdit(r)} title="Edit">
            <PencilSimple size={16} />
          </ActionIcon>
          <ActionIcon variant="subtle" color="red" onClick={() => setDeleteTarget(r)} title="Delete">
            <Trash size={16} />
          </ActionIcon>
        </Group>
      ),
    },
  ], [renew]);

  return (
    <Stack gap="md">
      <PageHeader
        title="Documents"
        subtitle="Track documents and renewal dates. Renewals due within a week appear in notifications."
        actions={<Button leftSection={<Plus size={16} />} onClick={openCreate}>Add document</Button>}
      />

      <DataTable
        columns={columns}
        data={rows}
        loading={docsQuery.isLoading}
        getRowId={(r) => r.id}
        minWidth={900}
        emptyTitle="No documents"
        emptyDescription="Add a document with an optional renew date to get reminders."
      />

      <Modal opened={opened} onClose={close} title={editing ? 'Edit document' : 'Add document'} centered>
        <Stack gap="sm">
          <TextInput
            label="Document name"
            required
            value={form.name}
  onChange={(e) => setField('name', e.currentTarget.value)}
          />
          <TextInput
  label="Type (optional)"
  value={form.document_type}
            onChange={(e) => setField('document_type', e.currentTarget.value)}
            placeholder="License, contract, certificate..."
          />
<TextInput
  label="Reference number (optional)"
            value={form.reference_number}
            onChange={(e) => setField('reference_number', e.currentTarget.value)}
          />
          <NepaliDateField
            label="Renew date (optional)"
            value={form.renew_date ?? ''}
            onChange={(v) => setField('renew_date', v || null)}
          />
<Textarea
            label="Notes (optional)"
  value={form.notes}
            onChange={(e) => setField('notes', e.currentTarget.value)}
            minRows={2}
          />   <Group justify="flex-end" mt="sm">
            <Button variant="default" onClick={close}>Cancel</Button>
            <Button onClick={submit} loading={create.isPending || update.isPending} disabled={!form.name.trim()}>
              {editing ? 'Save' : 'Add document'}
            </Button>
          </Group>
        </Stack>
      </Modal>

      <Modal opened={!!deleteTarget} onClose={() => setDeleteTarget(null)} title="Delete document" centered>
        <Stack gap="md">
          <Text size="sm">Delete &quot;{deleteTarget?.name ?? ''}&quot;? This cannot be undone.</Text>
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setDeleteTarget(null)}>Cancel</Button>
            <Button color="red" loading={del.isPending} onClick={() => {
              if (!deleteTarget) return;
              del.mutate(deleteTarget.id, {
                onSuccess: () => { notifications.show({ message: 'Document deleted', color: 'green' }); setDeleteTarget(null); },
                onError: (e) => notifications.show({ message: e instanceof Error ? e.message : 'Delete failed', color: 'red' }),
              });
            }}>Delete</Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  );
}
