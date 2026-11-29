'use client';

import { useState } from 'react';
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
import { formatDate, formatMoney } from '@/lib/format';
import { PAYMENT_METHODS } from '../../khata/constants';
import { supplierPaymentFormSchema } from '../schema';
import { useRecordSupplierPayment } from '../api';
import type { SupplierBill } from '../api';

type AllocationValues = { bill_id: string; amount: number | '' };

type FormValues = {
  supplier_id: string;
  amount: number | '';
  method: string;
  paid_at: string;
  reference_no: string;
  payment_number: string;
  note: string;
  allocations: AllocationValues[];
  generate_receipt: boolean;
};

const initialValues = (supplierId: string): FormValues => ({
  supplier_id: supplierId,
  amount: '',
  method: 'cash',
  paid_at: '',
  reference_no: '',
  payment_number: '',
  note: '',
  allocations: [],
  generate_receipt: true,
});

export default function RecordSupplierPaymentModal({
  opened,
  onClose,
  supplierId,
  bills,
}: {
  opened: boolean;
  onClose: () => void;
  supplierId: string;
  bills: SupplierBill[];
}) {
  const recordPayment = useRecordSupplierPayment();
  const form = useForm<FormValues>({
    validate: schemaResolver(supplierPaymentFormSchema),
    initialValues: initialValues(supplierId),
  });
  const [manualMode, setManualMode] = useState(false);

  const unpaidBills = bills.filter(
    (bill) => bill.payment_status !== 'void' && Number(bill.total_amount) - Number(bill.amount_paid) > 0,
  );
  const billBalance = (bill: SupplierBill) =>
    Math.max(0, Number(bill.total_amount) - Number(bill.amount_paid));

  const close = () => {
    form.reset();
    setManualMode(false);
    onClose();
  };

  const submit = form.onSubmit((values) => {
    const amount = Number(values.amount);
    let allocations: AllocationValues[] | null = null;
    if (manualMode) {
      if (values.allocations.length === 0) {
        form.setFieldError('allocations', 'Choose at least one bill to settle.');
        return;
      }
      let allocated = 0;
      for (const row of values.allocations) {
        const bill = unpaidBills.find((candidate) => candidate.id === row.bill_id);
        if (!bill) {
          form.setFieldError('allocations', 'Every allocation needs a bill.');
          return;
        }
        const rowAmount = Number(row.amount);
        if (!rowAmount || rowAmount <= 0) {
          form.setFieldError('allocations', 'Every allocation needs an amount above zero.');
          return;
        }
        if (rowAmount > billBalance(bill)) {
          form.setFieldError(
            'allocations',
            `${bill.bill_number} only has ${formatMoney(billBalance(bill))} outstanding.`,
          );
          return;
        }
        allocated += rowAmount;
      }
      if (allocated > amount) {
        form.setFieldError('allocations', 'Allocations cannot exceed the payment amount.');
        return;
      }
      allocations = values.allocations;
    }

    recordPayment.mutate(
      {
        supplier_id: values.supplier_id,
        amount: values.amount,
        method: values.method,
        paid_at: values.paid_at
          ? new Date(`${values.paid_at}T12:00:00`).toISOString()
          : null,
        reference_no: values.reference_no || null,
        payment_number: values.payment_number || null,
        note: values.note || null,
        allocations: allocations
          ? allocations.map((row) => ({ bill_id: row.bill_id, amount: row.amount }))
          : null,
        generate_receipt: values.generate_receipt,
      },
      {
        onSuccess: (payment) => {
          notifications.show({
            color: 'success',
            title: 'Payment recorded',
            message: payment.payment_number
              ? `${payment.payment_number} · ${formatMoney(payment.amount)}`
              : formatMoney(payment.amount),
          });
          close();
        },
        onError: (error) => {
          notifications.show({
            color: 'red',
            title: 'Could not record payment',
            message: error instanceof Error ? error.message : 'Something went wrong',
          });
        },
      },
    );
  });

  return (
    <Modal
      opened={opened}
      onClose={close}
      title="Record supplier payment"
      size="min(960px, 96vw)"
      centered
    >
      <form onSubmit={submit}>
        <Stack gap="md">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <NumberInput
              label="Amount"
              required
              prefix="NPR "
              min={0}
              decimalScale={2}
              thousandSeparator=","
              {...form.getInputProps('amount')}
            />
            <Select
              label="Payment method"
              data={PAYMENT_METHODS}
              allowDeselect={false}
              {...form.getInputProps('method')}
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <TextInput label="Payment number" placeholder="Optional" {...form.getInputProps('payment_number')} />
            <TextInput label="Reference number" placeholder="Optional" {...form.getInputProps('reference_no')} />
            <TextInput label="Paid date" type="date" {...form.getInputProps('paid_at')} />
          </div>
          <Textarea
            label="Note"
            placeholder="Optional note"
            autosize
            minRows={2}
            {...form.getInputProps('note')}
          />
          <Checkbox
            label="Generate a payment receipt"
            {...form.getInputProps('generate_receipt', { type: 'checkbox' })}
          />

          {unpaidBills.length > 0 && (
            <div className="rounded-xl border border-zinc-100 bg-zinc-50/60 p-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <Text size="sm" fw={600} className="text-zinc-700">
                  Allocation
                </Text>
                <Checkbox
                  label="Choose bills manually"
                  size="xs"
                  checked={manualMode}
                  onChange={(event) => {
                    const checked = event.currentTarget.checked;
                    setManualMode(checked);
                    if (!checked) form.setFieldValue('allocations', []);
                  }}
                />
              </div>
              <Text size="xs" c="dimmed">
                {manualMode
                  ? 'Pick which bills this payment settles. Anything left over stays as an advance.'
                  : 'Applied to the oldest unpaid bills first (FIFO).'}
              </Text>
              {!manualMode && (
                <Stack gap={6} mt="sm">
                  {unpaidBills.slice(0, 5).map((bill) => (
                    <div
                      key={bill.id}
                      className="flex items-center justify-between rounded-lg bg-white px-3 py-1.5 text-sm"
                    >
                      <span className="font-medium text-zinc-700">{bill.bill_number}</span>
                      <span className="text-zinc-500">
                        {formatDate(bill.bill_date)} · {formatMoney(billBalance(bill))}
                      </span>
                    </div>
                  ))}
                  {unpaidBills.length > 5 && (
                    <Text size="xs" c="dimmed">
                      +{unpaidBills.length - 5} more unpaid bills
                    </Text>
                  )}
                </Stack>
              )}
              {manualMode && (
                <Stack gap="xs" mt="sm">
                  {form.values.allocations.map((row, index) => (
                    <div key={index} className="flex items-start gap-2">
                      <Select
                        className="flex-1"
                        size="xs"
                        clearable
                        searchable
                        placeholder="Choose bill"
                        data={unpaidBills.map((bill) => ({
                          value: bill.id,
                          label: `${bill.bill_number} — balance ${formatMoney(billBalance(bill))}`,
                        }))}
                        value={row.bill_id || null}
                        onChange={(value) =>
                          form.setFieldValue(`allocations.${index}.bill_id`, value ?? '')
                        }
                      />
                      <NumberInput
                        className="w-40"
                        size="xs"
                        min={0}
                        decimalScale={2}
                        placeholder="Amount"
                        {...form.getInputProps(`allocations.${index}.amount`)}
                      />
                      <Button
                        variant="subtle"
                        color="red"
                        size="compact-xs"
                        onClick={() => form.removeListItem('allocations', index)}
                      >
                        <TrashSimple size={14} />
                      </Button>
                    </div>
                  ))}
                  <div>
                    <Button
                      variant="light"
                      size="xs"
                      onClick={() => form.insertListItem('allocations', { bill_id: '', amount: '' })}
                    >
                      + Add bill
                    </Button>
                  </div>
                  {form.errors.allocations && (
                    <Text size="xs" c="red">
                      {form.errors.allocations}
                    </Text>
                  )}
                </Stack>
              )}
            </div>
          )}

          <Group justify="flex-end" mt="sm">
            <Button variant="default" onClick={close}>
              Cancel
            </Button>
            <Button type="submit" loading={recordPayment.isPending}>
              Record payment
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
