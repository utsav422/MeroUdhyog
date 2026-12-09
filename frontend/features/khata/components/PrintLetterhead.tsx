'use client';

import { useBillTemplate } from '../api';

export default function PrintLetterhead({ title, subtitle }: { title?: string; subtitle?: string }) {
  const { data } = useBillTemplate();
  if (!data) return null;
  const date = new Date().toLocaleDateString();
  return (
    <div className="hidden print:block print:mb-4 print:border-b print:border-zinc-300 print:pb-3">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          {data.logo?.data_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={data.logo.data_url} alt="Logo" className="h-14 w-14 object-contain" />
          ) : null}
          <div>
            <div className="text-lg font-bold text-zinc-900">{data.business_name || 'My Business'}</div>
            {data.address && <div className="text-xs text-zinc-600">{data.address}</div>}
            {data.tax_id && <div className="text-xs text-zinc-600">PAN/VAT: {data.tax_id}</div>}
            {data.email && <div className="text-xs text-zinc-600">{data.email}</div>}
            {data.phone && <div className="text-xs text-zinc-600">Tel: {data.phone}</div>}
          </div>
        </div>
        <div className="text-right text-xs text-zinc-600">
          {title && <div className="text-sm font-semibold text-zinc-900">{title}</div>}
          {subtitle && <div>{subtitle}</div>}
          <div>Date: {date}</div>
        </div>
      </div>
      {data.footer_note && <div className="mt-2 text-center text-xs italic text-zinc-500">{data.footer_note}</div>}
    </div>
  );
}
