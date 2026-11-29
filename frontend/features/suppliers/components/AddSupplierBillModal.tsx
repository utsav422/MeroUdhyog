'use client';

import {
  Button,
  Checkbox,
  Group,
  Modal,
  NumberInput,
  Select,
  Stack,
  Text,
  Textarea,
  TextInput,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { schemaResolver, useForm } from '@mantine/form';
import { TrashSimple } from '@phosphor-icons/react';
import { formatMoney, formatPriceUnit } from '@/lib/format';
import { supplierBillFormSchema } from '../schema';
import {
  useCreateSupplierBill,
  useUpdateSupplierBill,
  type SupplierBill,
  type SupplierItem,
} from '../api';

type LineValues = {
  item_id: string;
  variant_id: string;
  description: string;
  quantity: number | '';
  unit: string;
  unit_price: number | '';
  amount: number | '';
  receive_stock: boolean;
};

type FormValues = {
  supplier_id: string;
  bill_number: string;
  bill_type: 'purchase' | 'expense';
  bill_date: string;
  due_date: string;
  description: string;
  currency: string;
  tax_amount: number | '';
  tds_amount: number | '';
  lines: LineValues[];
};

const emptyLine = (): LineValues => ({
  item_id: '',
  variant_id: '',
  description: '',
  quantity: 1,
  unit: '',
  unit_price: '',
  amount: '',
  receive_stock: false,
});

const toDateInput = (value: string | null) => (value ? value.slice(0, 10) : '');

const initialValues = (supplierId: string, bill?: SupplierBill | null): FormValues => ({
  supplier_id: supplierId,
  bill_number: bill?.bill_number ?? '',
  bill_type: (bill?.bill_type as 'purchase' | 'expense') ?? 'purchase',
  bill_date: toDateInput(bill?.bill_date ?? null),
  due_date: toDateInput(bill?.due_date ?? null),
  description: bill?.description ?? '',
  currency: bill?.currency ?? 'NPR',
  tax_amount: bill ? Number(bill.tax_amount) : 0,
  tds_amount: bill ? Number(bill.tds_amount) : 0,
  lines: bill?.lines.length
    ? bill.lines.map((line) => ({
        item_id: line.item_id ?? '',
        variant_id: line.variant_id ?? '',
        description: line.description ?? '',
        quantity: Number(line.quantity),
        unit: line.unit ?? '',
        unit_price: Number(line.unit_price),
        amount: Number(line.amount),
        receive_stock: line.receive_stock,
      }))
    : [emptyLine()],
});

function toIso(date: string): string | null {
  return date ? new Date(`${date}T12:00:00`).toISOString() : null;
}

function effectivePrice(item: SupplierItem | undefined, date: string): string | null {
  if (!item) return null;
  const target = new Date(toIso(date) ?? new Date()).getTime();
  const history = [...(item.price_history ?? [])].sort(
    (a, b) => new Date(a.effective_from).getTime() - new Date(b.effective_from).getTime(),
  );
  const applicable = history.filter((price) => new Date(price.effective_from).getTime() <= target);
  return applicable.length ? applicable[applicable.length - 1].price : null;
}

export default function AddSupplierBillModal({
  opened,
  onClose,
  supplierId,
  items,
  bill,
}: {
  opened: boolean;
  onClose: () => void;
  supplierId: string;
  items: SupplierItem[];
  bill?: SupplierBill | null;
}) {
  const createBill = useCreateSupplierBill();
  const updateBill = useUpdateSupplierBill();
  const isEdit = !!bill;
  const form = useForm<FormValues>({
    validate: schemaResolver(supplierBillFormSchema),
    initialValues: initialValues(supplierId, bill),
  });

  const close = () => {
    form.reset();
    onClose();
  };

  const lineTotal = (line: LineValues) =>
    Number(line.amount) || Number(line.quantity || 0) * Number(line.unit_price || 0);
  const linesTotal = form.values.lines.reduce((sum, line) => sum + lineTotal(line), 0);
  const billTotal =
    linesTotal + Number(form.values.tax_amount || 0) - Number(form.values.tds_amount || 0);

  const applyPricesForDate = (date: string) => {
    form.values.lines.forEach((line, index) => {
      if (!line.item_id) return;
      const price = effectivePrice(items.find((candidate) => candidate.id === line.item_id), date);
      if (price) {
        form.setFieldValue(`lines.${index}.unit_price`, Number(price));
      }
    });
  };

  const chooseItem = (index: number, itemId: string | null) => {
    const item = items.find((candidate) => candidate.id === itemId);
    form.setFieldValue(`lines.${index}.item_id`, itemId ?? '');
    if (!item) return;
    if (!form.values.lines[index].description) {
      form.setFieldValue(`lines.${index}.description`, item.name);
    }
    if (!form.values.lines[index].unit) {
      form.setFieldValue(`lines.${index}.unit`, item.unit ?? '');
    }
    const price = effectivePrice(item, form.values.bill_date);
    if (price) {
      form.setFieldValue(`lines.${index}.unit_price`, Number(price));
    }
    if (!form.values.lines[index].variant_id && item.variant_id) {
      form.setFieldValue(`lines.${index}.variant_id`, item.variant_id);
    }
  };

  const submit = form.onSubmit((values) => {
    const payload = {
      bill_number: values.bill_number,
      bill_type: values.bill_type,
      bill_date: toIso(values.bill_date),
      due_date: toIso(values.due_date),
      description: values.description || null,
      currency: values.currency || 'NPR',
      tax_amount: Number(values.tax_amount) || 0,
      tds_amount: Number(values.tds_amount) || 0,
      lines: values.lines.map((line) => ({
        item_id: line.item_id || null,
        variant_id: line.variant_id || null,
        description: line.description || null,
        quantity: Number(line.quantity),
        unit: line.unit || null,
        unit_price: Number(line.unit_price),
        amount: lineTotal(line),
        receive_stock: line.receive_stock,
      })),
    };
    const options = {
      onSuccess: (saved: SupplierBill) => {
        notifications.show({
          color: 'success',
          title: isEdit ? 'Bill updated' : 'Bill added',
          message: `${saved.bill_number} · ${formatMoney(saved.total_amount)}`,
        });
        close();
      },
      onError: (error: Error) => {
        notifications.show({
          color: 'red',
          title: isEdit ? 'Could not update bill' : 'Could not add bill',
          message: error.message || 'Something went wrong',
        });
      },
    };

    if (bill) {
      updateBill.mutate({ billId: bill.id, input: payload }, options);
    } else {
      createBill.mutate({ supplier_id: supplierId, ...payload }, options);
    }
  });

  const billDateProps = form.getInputProps('bill_date');

  return (
    <Modal
      opened={opened}
      onClose={close}
      title={isEdit ? 'Edit supplier bill' : 'Add supplier bill'}
      size="min(960px, 96vw)"
      centered
    >
      <form onSubmit={submit}>
        <Stack gap="md">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <TextInput
              label="Bill number"
              required
              placeholder="e.g. SUP-1001"
              {...form.getInputProps('bill_number')}
            />
            <Select
              label="Bill type"
              data={[
                { value: 'purchase', label: 'Purchase' },
                { value: 'expense', label: 'Expense' },
              ]}
              allowDeselect={false}
              {...form.getInputProps('bill_type')}
            />
            <TextInput
              label="Currency"
              maxLength={3}
              {...form.getInputProps('currency')}
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <TextInput
              label="Bill date"
              type="date"
              {...billDateProps}
              onChange={(event) => {
                billDateProps.onChange(event);
                applyPricesForDate(event.currentTarget.value);
              }}
            />
            <TextInput label="Due date" type="date" {...form.getInputProps('due_date')} />
          </div>
          <Textarea
            label="Description"
            placeholder="Optional description"
            autosize
            minRows={2}
            {...form.getInputProps('description')}
          />

          <div className="rounded-xl border border-zinc-100 bg-zinc-50/60 p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <Text size="sm" fw={600} className="text-zinc-700">
                Bill lines
              </Text>
              <Button
                variant="light"
                size="compact-sm"
                onClick={() => form.insertListItem('lines', emptyLine())}
              >
                + Add line
              </Button>
            </div>
            <Stack gap="sm">
              {form.values.lines.map((line, index) => (
                <div
                  key={index}
                  className="grid grid-cols-1 gap-3 rounded-xl bg-white p-3 sm:grid-cols-12"
                >
                  <Select
                    className="sm:col-span-3"
                    label="Item"
                    size="xs"
                    clearable
                    searchable
                    placeholder="Optional item"
                    data={items.map((item) => ({ value: item.id, label: item.name }))}
                    value={line.item_id || null}
                    onChange={(value) => chooseItem(index, value)}
                  />
                  <TextInput
                    className="sm:col-span-3"
                    label="Description"
                    size="xs"
                    placeholder="Line description"
                    {...form.getInputProps(`lines.${index}.description`)}
                  />
                  <NumberInput
                    className="sm:col-span-2"
                    label="Qty"
                    size="xs"
                    min={0}
                    decimalScale={3}
                    {...form.getInputProps(`lines.${index}.quantity`)}
                  />
                  <NumberInput
                    className="sm:col-span-2"
                    label="Unit price"
                    size="xs"
                    min={0}
                    decimalScale={2}
                    {...form.getInputProps(`lines.${index}.unit_price`)}
                  />
                  <TextInput
                    className="sm:col-span-2"
                    label="Unit"
                    size="xs"
                    placeholder="Unit"
                    {...form.getInputProps(`lines.${index}.unit`)}
                  />
                  <div className="flex items-end justify-between gap-2 sm:col-span-12">
                    <Checkbox
                      size="xs"
                      label="Receive stock"
                      {...form.getInputProps(`lines.${index}.receive_stock`, {
                        type: 'checkbox',
                      })}
                    />
                    <Text size="xs" className="text-zinc-500">
                      {formatPriceUnit(lineTotal(line), line.unit)}
                    </Text>
                    <Button
                      variant="subtle"
                      color="red"
                      size="compact-xs"
                      onClick={() => form.removeListItem('lines', index)}
                      disabled={form.values.lines.length === 1}
                    >
                      <TrashSimple size={14} />
                    </Button>
                  </div>
                  {form.errors[`lines.${index}.quantity`] && (
                    <Text size="xs" c="red" className="sm:col-span-12">
                      {form.errors[`lines.${index}.quantity`]}
                    </Text>
                  )}
                  {form.errors[`lines.${index}.unit_price`] && (
                    <Text size="xs" c="red" className="sm:col-span-12">
                      {form.errors[`lines.${index}.unit_price`]}
                    </Text>
                  )}
                </div>
              ))}
            </Stack>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <NumberInput
              label="Tax"
              prefix="NPR "
              min={0}
              decimalScale={2}
              {...form.getInputProps('tax_amount')}
            />
            <NumberInput
              label="TDS"
              prefix="NPR "
              min={0}
              decimalScale={2}
              {...form.getInputProps('tds_amount')}
            />
            <div className="rounded-xl bg-brand-50 px-4 py-2">
              <Text size="xs" fw={600} className="text-brand-700">
                Bill total
              </Text>
              <Text fw={700} size="lg" className="text-brand-800">
                {formatMoney(billTotal, form.values.currency || 'NPR')}
              </Text>
            </div>
          </div>

          <Group justify="flex-end" mt="sm">
            <Button variant="default" onClick={close}>
              Cancel
            </Button>
            <Button type="submit" loading={isEdit ? updateBill.isPending : createBill.isPending}>
              {isEdit ? 'Save changes' : 'Add bill'}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
