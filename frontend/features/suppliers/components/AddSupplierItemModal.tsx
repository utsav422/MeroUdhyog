'use client';

import {
  Button,
  Group,
  Modal,
  NumberInput,
  Stack,
  Switch,
  Text,
  TextInput,
  Textarea,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { schemaResolver, useForm } from '@mantine/form';
import { supplierItemFormSchema } from '../schema';
import { useCreateSupplierItem, useUpdateSupplierItem, type SupplierItem } from '../api';

type FormValues = {
  name: string;
  sku: string;
  unit: string;
  description: string;
  variant_id: string;
  is_active: boolean;
  price: number | '';
  effective_from: string;
  note: string;
};

const initialValues = (item?: SupplierItem | null): FormValues => ({
  name: item?.name ?? '',
  sku: item?.sku ?? '',
  unit: item?.unit ?? '',
  description: item?.description ?? '',
  variant_id: item?.variant_id ?? '',
  is_active: item?.is_active ?? true,
  price: item?.current_price ? Number(item.current_price) : '',
  effective_from: '',
  note: '',
});

export default function AddSupplierItemModal({
  opened,
  onClose,
  supplierId,
  item,
}: {
  opened: boolean;
  onClose: () => void;
  supplierId: string;
  item?: SupplierItem | null;
}) {
  const createItem = useCreateSupplierItem();
  const updateItem = useUpdateSupplierItem();
  const isEdit = !!item;
  const form = useForm<FormValues>({
    validate: schemaResolver(supplierItemFormSchema),
    initialValues: initialValues(item),
  });

  const close = () => {
    form.reset();
    onClose();
  };

  const submit = form.onSubmit((values) => {
    const input = {
      name: values.name,
      sku: values.sku || null,
      unit: values.unit || null,
      description: values.description || null,
      variant_id: values.variant_id || null,
      is_active: values.is_active,
      price: values.price === '' ? null : Number(values.price),
      effective_from: values.effective_from
        ? new Date(`${values.effective_from}T12:00:00`).toISOString()
        : null,
      note: values.note || null,
    };
    const options = {
      onSuccess: (saved: SupplierItem) => {
        notifications.show({
          color: 'success',
          title: isEdit ? 'Supplier item updated' : 'Supplier item added',
          message: saved.name,
        });
        close();
      },
      onError: (error: Error) => {
        notifications.show({
          color: 'red',
          title: isEdit ? 'Could not update item' : 'Could not add item',
          message: error.message || 'Something went wrong',
        });
      },
    };

    if (item) {
      updateItem.mutate({ supplierId, itemId: item.id, input }, options);
    } else {
      createItem.mutate({ supplierId, input }, options);
    }
  });

  return (
    <Modal
      opened={opened}
      onClose={close}
      title={isEdit ? 'Edit supplier item' : 'Add supplier item'}
      size="min(640px, 96vw)"
      centered
    >
      <form onSubmit={submit}>
        <Stack gap="md">
          <TextInput label="Name" required placeholder="Item name" {...form.getInputProps('name')} />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <TextInput label="SKU" placeholder="Supplier SKU" {...form.getInputProps('sku')} />
            <TextInput label="Unit" placeholder="e.g. kg, pcs" {...form.getInputProps('unit')} />
          </div>
          <TextInput
            label="Linked product variant ID"
            placeholder="Optional UUID, needed to receive stock"
            {...form.getInputProps('variant_id')}
          />
          <NumberInput
            label={isEdit ? 'New price' : 'Initial price'}
            placeholder="Optional"
            prefix="NPR "
            min={0}
            decimalScale={2}
            thousandSeparator=","
            {...form.getInputProps('price')}
          />
          {isEdit ? (
            <Text size="xs" c="dimmed">
              Providing a price appends a new history row. Leave blank to keep the existing price.
            </Text>
          ) : null}
          <TextInput
            label="Effective from"
            type="date"
            {...form.getInputProps('effective_from')}
          />
          <Textarea
            label="Description"
            placeholder="Optional description"
            autosize
            minRows={2}
            {...form.getInputProps('description')}
          />
          <Textarea
            label="Price note"
            placeholder="Optional note for the price"
            autosize
            minRows={2}
            {...form.getInputProps('note')}
          />
          <Switch label="Active" {...form.getInputProps('is_active', { type: 'checkbox' })} />
          <Group justify="flex-end" mt="sm">
            <Button variant="default" onClick={close}>
              Cancel
            </Button>
            <Button
              type="submit"
              loading={isEdit ? updateItem.isPending : createItem.isPending}
            >
              {isEdit ? 'Save changes' : 'Add item'}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
