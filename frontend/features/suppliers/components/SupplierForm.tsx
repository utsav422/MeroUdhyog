'use client';

import {
  Button,
  Group,
  NumberInput,
  Paper,
  Stack,
  Switch,
  Text,
  TextInput,
  Textarea,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useForm, schemaResolver } from '@mantine/form';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { ArrowLeft } from '@phosphor-icons/react';
import { apiClient } from '@/lib/api-client';
import { suppliersKeys } from '../api';
import type { Supplier, SupplierInput } from '../api';
import { supplierFormSchema } from '../schema';

type FormValues = {
  name: string;
  email: string;
  contact_number: string;
  phone: string;
  pan_no: string;
  vat_no: string;
  company: string;
  address: string;
  city: string;
  payment_terms_days: number | '';
  credit_limit: number | '';
  notes: string;
  is_active: boolean;
};

export default function SupplierForm({ supplier }: { supplier?: Supplier }) {
  const router = useRouter();
  const qc = useQueryClient();
  const isEdit = !!supplier;

  const form = useForm<FormValues>({
    validate: schemaResolver(supplierFormSchema),
    initialValues: {
      name: supplier?.name ?? '',
      email: supplier?.email ?? '',
      contact_number: supplier?.contact_number ?? '',
      phone: supplier?.phone ?? '',
      pan_no: supplier?.pan_no ?? '',
      vat_no: supplier?.vat_no ?? '',
      company: supplier?.company ?? '',
      address: supplier?.address ?? '',
      city: supplier?.city ?? '',
      payment_terms_days: supplier?.payment_terms_days ?? 0,
      credit_limit: supplier?.credit_limit == null ? '' : Number(supplier.credit_limit),
      notes: supplier?.notes ?? '',
      is_active: supplier?.is_active ?? true,
    },
  });

  const saveMutation = useMutation({
    mutationFn: async (values: FormValues) => {
      const payload: SupplierInput = {
        name: values.name,
        email: values.email || null,
        contact_number: values.contact_number || null,
        phone: values.phone || null,
        pan_no: values.pan_no?.trim() || null,
        vat_no: values.vat_no?.trim() || null,
        company: values.company || null,
        address: values.address || null,
        city: values.city || null,
        payment_terms_days:
          values.payment_terms_days === '' || Number.isNaN(Number(values.payment_terms_days))
            ? 0
            : Number(values.payment_terms_days),
        credit_limit:
          values.credit_limit === '' ||
          values.credit_limit == null ||
          !Number.isFinite(Number(values.credit_limit))
            ? null
            : Number(values.credit_limit),
        notes: values.notes || null,
        is_active: values.is_active,
      };
      if (supplier) {
        await apiClient.put(`/suppliers/${supplier.id}`, payload);
        return supplier.id;
      }
      const created = await apiClient.post<Supplier>('/suppliers', payload);
      return created.id;
    },
    onSuccess: (id) => {
      notifications.show({
        color: 'success',
        title: isEdit ? 'Supplier updated' : 'Supplier created',
        message: form.values.name,
      });
      qc.invalidateQueries({ queryKey: suppliersKeys.all });
      router.push(isEdit ? `/suppliers/${id}` : '/suppliers');
    },
    onError: (error) => {
      notifications.show({
        color: 'red',
        title: 'Save failed',
        message: error instanceof Error ? error.message : 'Something went wrong',
      });
    },
  });

  const backHref = isEdit ? `/suppliers/${supplier?.id}` : '/suppliers';

  return (
    <div>
      <Group mb="lg">
        <Button
          variant="subtle"
          leftSection={<ArrowLeft size={16} />}
          onClick={() => router.push(backHref)}
          color="gray"
        >
          {isEdit ? 'Back to supplier' : 'Back to suppliers'}
        </Button>
      </Group>

      <form
        onSubmit={form.onSubmit((values) => saveMutation.mutate(values))}
        className="flex max-w-3xl flex-col gap-6"
      >
        <Paper withBorder className="p-5">
          <Text fw={600} size="sm" mb="sm" className="text-zinc-700">
            Supplier details
          </Text>
          <Stack gap="md">
            <TextInput
              label="Name"
              required
              placeholder="Supplier name"
              {...form.getInputProps('name')}
            />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <TextInput
                label="Email"
                placeholder="email@company.com"
                {...form.getInputProps('email')}
              />
              <TextInput
                label="Company"
                placeholder="Company name"
                {...form.getInputProps('company')}
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <TextInput
                label="Contact number"
                placeholder="Primary contact number"
                {...form.getInputProps('contact_number')}
              />
              <TextInput label="Phone" placeholder="+977 …" {...form.getInputProps('phone')} />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <TextInput label="PAN number" placeholder="PAN" {...form.getInputProps('pan_no')} />
              <TextInput label="VAT number" placeholder="VAT" {...form.getInputProps('vat_no')} />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <TextInput label="City" placeholder="City" {...form.getInputProps('city')} />
              <NumberInput
                label="Payment terms (days)"
                min={0}
                max={365}
                clampBehavior="strict"
                {...form.getInputProps('payment_terms_days')}
              />
            </div>
            <TextInput label="Address" placeholder="Address" {...form.getInputProps('address')} />
            <NumberInput
              label="Credit limit"
              description="Optional. Leave blank for no limit."
              placeholder="No limit"
              prefix="NPR "
              min={0}
              decimalScale={2}
              thousandSeparator=","
              clampBehavior="strict"
              {...form.getInputProps('credit_limit')}
            />
            <Textarea
              label="Notes"
              placeholder="Optional notes"
              autosize
              minRows={2}
              {...form.getInputProps('notes')}
            />
            <Switch label="Active supplier" {...form.getInputProps('is_active', { type: 'checkbox' })} />
          </Stack>
        </Paper>

        <Group justify="flex-end" gap="sm">
          <Button variant="default" onClick={() => router.push(backHref)} size="md">
            Cancel
          </Button>
          <Button
            type="submit"
            loading={saveMutation.isPending}
            size="md"
            className="shadow-sm shadow-brand-200"
          >
            {isEdit ? 'Save changes' : 'Create supplier'}
          </Button>
        </Group>
      </form>
    </div>
  );
}
