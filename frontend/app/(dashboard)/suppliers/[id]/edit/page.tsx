'use client';

import { useParams } from 'next/navigation';
import { ErrorState, LoadingState } from '@/components/shared';
import { useSupplier } from '@/features/suppliers/api';
import SupplierForm from '@/features/suppliers/components/SupplierForm';

export default function EditSupplierPage() {
  const params = useParams<{ id: string }>();
  const { data, isLoading, isError, refetch } = useSupplier(params.id);

  if (isLoading) return <LoadingState />;
  if (isError) return <ErrorState retry={() => refetch()} />;
  if (!data) return null;

  return <SupplierForm supplier={data} />;
}
