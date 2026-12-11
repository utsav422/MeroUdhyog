'use client';

import { useMemo } from 'react';
import {
  ActionIcon,
  Button,
  Group,
  Modal,
  NumberInput,
  Paper,
  Stack,
  Switch,
  Table,
  Text,
  TextInput,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { schemaResolver, useForm } from '@mantine/form';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { EmptyState, LoadingState, ResponsiveTable } from '@/components/shared';
import { formatDate, formatMoney, formatNumber, formatPriceUnit } from '@/lib/format';
import { supplierPriceFormSchema } from '../schema';
import {
  useActivateSupplierPrice,
  useCreateSupplierPrice,
  useDeleteSupplierPrice,
  useSupplierItemAnalytics,
  useSupplierPrices,
} from '../api';
import type { SupplierItem } from '../api';
import { Check, Trash } from '@phosphor-icons/react';

type FormValues = {
  price: number | '';
  effective_from: string;
  note: string;
  is_active: boolean;
};

const EMPTY_VALUES: FormValues = { price: '', effective_from: '', note: '', is_active: true };

export default function SupplierPriceHistoryModal({
  opened,
  onClose,
  supplierId,
  item,
}: {
  opened: boolean;
  onClose: () => void;
  supplierId: string;
  item: SupplierItem | null;
}) {
  const enabled = opened && !!item;
  const pricesQuery = useSupplierPrices(supplierId, item?.id ?? null, enabled);
  const analyticsQuery = useSupplierItemAnalytics(supplierId, item?.id ?? null, enabled);
  const createPrice = useCreateSupplierPrice();
  const activatePrice = useActivateSupplierPrice();
  const deletePrice = useDeleteSupplierPrice();
  const form = useForm<FormValues>({
    validate: schemaResolver(supplierPriceFormSchema),
    initialValues: EMPTY_VALUES,
  });

  const chartData = useMemo(() => {
    const points = new Map<string, { date: string; price: number | null; spend: number | null }>();
    for (const point of analyticsQuery.data?.price_history ?? []) {
      points.set(point.date, { date: point.date, price: Number(point.price), spend: null });
    }
    for (const point of analyticsQuery.data?.spend_history ?? []) {
      const existing = points.get(point.date) ?? { date: point.date, price: null, spend: null };
      existing.spend = Number(point.amount);
      points.set(point.date, existing);
    }
    return [...points.values()].sort((a, b) => a.date.localeCompare(b.date));
  }, [analyticsQuery.data]);

  const close = () => {
    form.reset();
    onClose();
  };

  const submit = form.onSubmit((values) => {
    if (!item) return;
    createPrice.mutate(
      {
        supplierId,
        itemId: item.id,
        input: {
          price: values.price,
          effective_from: values.effective_from
            ? new Date(`${values.effective_from}T12:00:00`).toISOString()
            : null,
          note: values.note || null,
          is_active: values.is_active,
        },
      },
      {
        onSuccess: () => {
          notifications.show({
            color: 'success',
            title: 'Price added',
            message: formatPriceUnit(values.price, item.unit),
          });
          form.reset();
        },
        onError: (error) => {
          notifications.show({
            color: 'red',
            title: 'Could not add price',
            message: error instanceof Error ? error.message : 'Something went wrong',
          });
        },
      },
    );
  });

  const onActivate = (priceId: string) => {
    if (!item) return;
    activatePrice.mutate(
      { supplierId, itemId: item.id, priceId },
      {
        onSuccess: () => notifications.show({ color: 'success', title: 'Price activated', message: 'This price is now active.' }),
        onError: (error) =>
          notifications.show({
            color: 'red',
            title: 'Could not activate price',
            message: error instanceof Error ? error.message : 'Something went wrong',
          }),
      },
    );
  };

  const onDelete = (priceId: string) => {
    if (!item || !window.confirm('Delete this price history row?')) return;
    deletePrice.mutate(
      { supplierId, itemId: item.id, priceId },
      {
        onSuccess: () => notifications.show({ color: 'success', title: 'Price deleted', message: 'Price history row removed.' }),
        onError: (error) =>
          notifications.show({
            color: 'red',
            title: 'Could not delete price',
            message: error instanceof Error ? error.message : 'Something went wrong',
          }),
      },
    );
  };

  const analytics = analyticsQuery.data;

  return (
    <Modal
      opened={opened}
      onClose={close}
      title={item ? `Price history · ${item.name}` : 'Price history'}
      size="min(960px, 96vw)"
      centered
    >
      <Stack gap="md">
        {pricesQuery.isLoading || analyticsQuery.isLoading ? (
          <LoadingState />
        ) : (
          <>
            {analytics && (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Paper withBorder className="p-3">
                  <Text size="xs" c="dimmed">Current price</Text>
                  <Text fw={700} className="mt-1">
                    {formatPriceUnit(analytics.current_price, analytics.unit, analytics.currency)}
                  </Text>
                </Paper>
                <Paper withBorder className="p-3">
                  <Text size="xs" c="dimmed">Total spend</Text>
                  <Text fw={700} className="mt-1">
                    {formatMoney(analytics.total_spend, analytics.currency)}
                  </Text>
                </Paper>
                <Paper withBorder className="p-3">
                  <Text size="xs" c="dimmed">Quantity</Text>
                  <Text fw={700} className="mt-1">
                    {formatNumber(analytics.total_quantity)} {analytics.unit ?? ''}
                  </Text>
                </Paper>
                <Paper withBorder className="p-3">
                  <Text size="xs" c="dimmed">Purchases</Text>
                  <Text fw={700} className="mt-1">{analytics.purchase_count}</Text>
                </Paper>
              </div>
            )}

            <div className="rounded-2xl border border-zinc-100 bg-white p-4">
              <Text fw={600} size="sm" mb="sm" className="text-zinc-700">
                Price and spend trend
              </Text>
              {chartData.length > 0 ? (
                <ResponsiveContainer width="100%" height={240}>
                  <LineChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f3f9" vertical={false} />
                    <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#a1a1aa' }} axisLine={false} />
                    <YAxis
                      yAxisId="price"
                      tick={{ fontSize: 11, fill: '#a1a1aa' }}
                      axisLine={false}
                    />
                    <YAxis
                      yAxisId="spend"
                      orientation="right"
                      tick={{ fontSize: 11, fill: '#a1a1aa' }}
                      axisLine={false}
                    />
                    <Tooltip />
                    <Legend />
                    <Line
                      yAxisId="price"
                      type="monotone"
                      dataKey="price"
                      name="Price"
                      stroke="#4f46e5"
                      strokeWidth={2}
                      connectNulls
                    />
                    <Line
                      yAxisId="spend"
                      type="monotone"
                      dataKey="spend"
                      name="Spend"
                      stroke="#16a34a"
                      strokeWidth={2}
                      connectNulls
                    />
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <EmptyState description="Add a price or record a bill to see trends." />
              )}
            </div>

            <form onSubmit={submit}>
              <Paper withBorder className="p-4">
                <Text fw={600} size="sm" mb="sm" className="text-zinc-700">
                  Add price
                </Text>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <NumberInput
                    label="Price"
                    required
                    min={0}
                    decimalScale={2}
                    prefix="NPR "
                    {...form.getInputProps('price')}
                  />
                  <TextInput
                    label="Effective from"
                    type="date"
                    {...form.getInputProps('effective_from')}
                  />
                  <TextInput label="Note" placeholder="Optional" {...form.getInputProps('note')} />
                </div>
                <Group justify="space-between" mt="sm" align="flex-end">
                  <Switch
                    label="Set as active price"
                    description="Active price is used as current price (not based on effective date)"
                    checked={form.values.is_active}
                    onChange={(e) => form.setFieldValue('is_active', e.currentTarget.checked)}
                  />
                  <Button type="submit" loading={createPrice.isPending}>
                    Add price
                  </Button>
                </Group>
              </Paper>
            </form>

            <div className="rounded-2xl border border-zinc-100 bg-white">
              <div className="border-b border-zinc-100 px-4 py-3">
                <Text fw={600} size="sm" className="text-zinc-700">
                  Prices ({(pricesQuery.data ?? []).length})
                </Text>
              </div>
              {(pricesQuery.data ?? []).length === 0 ? (
                <EmptyState title="No prices yet" description="Add the first price for this item." />
              ) : (
                <ResponsiveTable minWidth={600}>
                  <Table.Thead>
                    <Table.Tr className="text-zinc-400">
                      <Table.Th className="text-xs font-semibold uppercase tracking-wider">Effective from</Table.Th>
                      <Table.Th className="text-xs font-semibold uppercase tracking-wider">Price</Table.Th>
                      <Table.Th className="text-xs font-semibold uppercase tracking-wider">Note</Table.Th>
                      <Table.Th className="text-xs font-semibold uppercase tracking-wider">Status</Table.Th>
                      <Table.Th className="text-xs font-semibold uppercase tracking-wider text-right">Actions</Table.Th>
                    </Table.Tr>
                  </Table.Thead>
                  <Table.Tbody>
                    {(pricesQuery.data ?? []).map((price) => (
                      <Table.Tr key={price.id}>
                        <Table.Td className="whitespace-nowrap text-zinc-600">
                          {formatDate(price.effective_from)}
                          {price.effective_to && (
                            <Text size="xs" c="dimmed">
                              to {formatDate(price.effective_to)}
                            </Text>
                          )}
                        </Table.Td>
                        <Table.Td fw={600} className="text-zinc-900">
                          {formatMoney(price.price, price.currency)}
                        </Table.Td>
                        <Table.Td className="text-zinc-600">{price.note || '—'}</Table.Td>
                        <Table.Td>
                          <span
                            className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                              price.is_active
                                ? 'bg-success-50 text-success-700'
                                : 'bg-zinc-100 text-zinc-500'
                            }`}
                          >
                            {price.is_active ? 'Active' : 'Inactive'}
                          </span>
                        </Table.Td>
                        <Table.Td>
                          <Group gap={6} justify="flex-end" wrap="nowrap">
                            {!price.is_active && (
                              <ActionIcon
                                variant="subtle"
                                color="green"
                                title="Make active"
                                loading={activatePrice.isPending}
                                onClick={() => onActivate(price.id)}
                              >
                                <Check size={16} />
                              </ActionIcon>
                            )}
                            <ActionIcon
                              variant="subtle"
                              color="red"
                              title={price.is_active ? 'Active price cannot be deleted' : 'Delete price'}
                              disabled={price.is_active}
                              loading={deletePrice.isPending}
                              onClick={() => onDelete(price.id)}
                            >
                              <Trash size={16} />
                            </ActionIcon>
                          </Group>
                        </Table.Td>
                      </Table.Tr>
                    ))}
                  </Table.Tbody>
                </ResponsiveTable>
              )}
            </div>
          </>
        )}
      </Stack>
    </Modal>
  );
}
