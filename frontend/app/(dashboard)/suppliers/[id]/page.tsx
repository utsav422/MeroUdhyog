'use client';

import { useParams } from 'next/navigation';
import SupplierDetailPage from '@/features/suppliers/components/SupplierDetailPage';

export default function Page() {
  const params = useParams<{ id: string }>();
  return <SupplierDetailPage supplierId={params.id} />;
}
