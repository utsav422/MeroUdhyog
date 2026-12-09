'use client';

import { useEffect, useRef, useState } from 'react';
import { Group, MultiSelect, SegmentedControl, Select, TextInput } from '@mantine/core';
import { DatePickerInput } from '@mantine/dates';
import { MagnifyingGlass, X } from '@phosphor-icons/react';

export type FilterDef =
  | { type: 'select'; key: string; label: string; options: { value: string; label: string }[]; placeholder?: string }
  | { type: 'multiselect'; key: string; label: string; options: { value: string; label: string }[]; placeholder?: string }
  | { type: 'date'; key: string; label: string }
  | { type: 'daterange'; key: string; label: string }
  | { type: 'rangedate'; key: string; label: string };

export type DateRangeValue = {
  mode: 'all' | 'today' | 'yesterday' | 'range';
  from: Date | null;
  to: Date | null;
};

export const EMPTY_DATE_RANGE: DateRangeValue = { mode: 'all', from: null, to: null };

export function dateRangeToApi(value: DateRangeValue | null | undefined): {
  from?: string;
  to?: string;
} {
  if (!value || value.mode === 'all') return {};
  const day = (date: Date) =>
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  if (value.mode === 'range' && value.from && value.to) {
    return { from: day(value.from), to: day(value.to) };
  }
  if (value.mode === 'today') {
    const today = new Date();
    return { from: day(today), to: day(today) };
  }
  if (value.mode === 'yesterday') {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    return { from: day(yesterday), to: day(yesterday) };
  }
  return {};
}

/** Idle time before the search term is pushed to the caller. */
export const SEARCH_DEBOUNCE_MS = 350;

export function dateInRange(
  ts: string | Date | null | undefined,
  value: DateRangeValue,
): boolean {
  if (!ts) return false;
  const t = new Date(ts).getTime();
  if (value.mode === 'today') {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const end = new Date();
    end.setHours(23, 59, 59, 999);
    return t >= start.getTime() && t <= end.getTime();
  }
  if (value.mode === 'yesterday') {
    const start = new Date();
    start.setDate(start.getDate() - 1);
    start.setHours(0, 0, 0, 0);
    const end = new Date();
    end.setDate(end.getDate() - 1);
    end.setHours(23, 59, 59, 999);
    return t >= start.getTime() && t <= end.getTime();
  }
  if (value.mode === 'range' && value.from && value.to) {
    const start = new Date(value.from);
    start.setHours(0, 0, 0, 0);
    const end = new Date(value.to);
    end.setHours(23, 59, 59, 999);
    return t >= start.getTime() && t <= end.getTime();
  }
  return true;
}

export type Filters = Record<
  string,
  string | string[] | [Date | null, Date | null] | DateRangeValue | null
>;

function toDateValue(value: Date | string | null | undefined): Date | null {
  if (!value) return null;
  if (value instanceof Date) return value;
  const parsed = new Date(value);
  return isNaN(parsed.getTime()) ? null : parsed;
}

export default function FilterBar({
  searchValue,
  onSearchChange,
  searchPlaceholder = 'Search…',
  filterDefs,
  filterValues,
  onFiltersChange,
  onClear,
  hasActiveFilters,
}: {
  searchValue: string;
  onSearchChange: (value: string) => void;
  searchPlaceholder?: string;
  filterDefs?: FilterDef[];
  filterValues?: Filters;
  onFiltersChange?: (filters: Filters) => void;
  onClear?: () => void;
  hasActiveFilters?: boolean;
}) {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [text, setText] = useState(searchValue);
  const [lastSearchValue, setLastSearchValue] = useState(searchValue);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  // Adopt an externally-changed search term during render (not in an effect,
  // which would cascade). This is what makes "Clear filters" empty the box.
  if (searchValue !== lastSearchValue) {
    setLastSearchValue(searchValue);
    setText(searchValue);
  }

  // A keystroke still waiting out the debounce must not fire after the parent
  // already cleared the term.
  useEffect(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, [searchValue]);

  // Paint every keystroke immediately, but only push the settled term out
  // after a pause — so the caller can type a full word without one fetch per
  // character. The input is driven by local `text`, not by the debounced
  // `searchValue`, otherwise the visible text would lag behind the caret.
  const handleSearch = (value: string) => {
    setText(value);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      onSearchChange(value);
    }, SEARCH_DEBOUNCE_MS);
  };

  const localFilters = filterDefs ?? [];

  return (
    <Group
      gap="sm"
      align="center"
      wrap="wrap"
      className="mb-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2.5"
    >
      <TextInput
        placeholder={searchPlaceholder}
        value={text}
        leftSection={<MagnifyingGlass size={16} className="text-[var(--muted)]" />}
        onChange={(e) => handleSearch(e.currentTarget.value)}
        className="w-64"
        size="sm"
      />

      {localFilters.length > 0 && <div className="h-6 w-px bg-[var(--border)]" />}

      {localFilters.map((def) => {
        if (def.type === 'select') {
          return (
            <Select
              key={def.key}
              size="sm"
              placeholder={def.placeholder ?? def.label}
              clearable
              data={def.options}
              value={(filterValues?.[def.key] as string) ?? null}
              onChange={(value) =>
                onFiltersChange?.({ ...filterValues, [def.key]: value ?? null })
              }
              className="w-44"
            />
          );
        }
        if (def.type === 'multiselect') {
          return (
            <MultiSelect
              key={def.key}
              size="sm"
              placeholder={def.placeholder ?? def.label}
              data={def.options}
              value={(filterValues?.[def.key] as string[]) ?? []}
              onChange={(value) =>
                onFiltersChange?.({ ...filterValues, [def.key]: value })
              }
              className="w-48"
            />
          );
        }
        if (def.type === 'date') {
          return (
            <DatePickerInput
              key={def.key}
              size="sm"
              placeholder={def.label}
              onChange={(value) =>
                onFiltersChange?.({ ...filterValues, [def.key]: value })
              }
              className="w-48"
            />
          );
        }
        if (def.type === 'daterange') {
          const raw = (filterValues?.[def.key] as [Date | string | null, Date | string | null] | undefined) ?? [null, null];
          const value: [Date | null, Date | null] = [toDateValue(raw[0]), toDateValue(raw[1])];
          return (
            <DatePickerInput
              key={def.key}
              size="sm"
              type="range"
              clearable
              placeholder={def.label}
              value={value}
              onChange={(range) => {
                const nextRange: [Date | null, Date | null] = range
                  ? [toDateValue((range as [Date | string | null, Date | string | null])[0]), toDateValue((range as [Date | string | null, Date | string | null])[1])]
                  : [null, null];
                onFiltersChange?.({ ...filterValues, [def.key]: nextRange } as Filters);
              }}
              className="w-64"
            />
          );
        }
        if (def.type === 'rangedate') {
          const value = (filterValues?.[def.key] as DateRangeValue | undefined) ?? EMPTY_DATE_RANGE;
          return (
            <Group key={def.key} gap={6} wrap="nowrap">
              <SegmentedControl
                size="xs"
                value={value.mode}
                data={[
                  { value: 'all', label: 'All' },
                  { value: 'today', label: 'Today' },
                  { value: 'yesterday', label: 'Yesterday' },
                  { value: 'range', label: 'Range' },
                ]}
                onChange={(mode) =>
                  onFiltersChange?.({
                    ...filterValues,
                    [def.key]: { ...value, mode: mode as DateRangeValue['mode'] },
                  } as Filters)
                }
              />
              {value.mode === 'range' && (
                <DatePickerInput
                  size="sm"
                  type="range"
                  clearable
                  placeholder={def.label}
                  value={[value.from, value.to]}
                  onChange={(range) => {
                    if (!range) {
                      onFiltersChange?.({
                        ...filterValues,
                        [def.key]: { mode: 'range', from: null, to: null } as DateRangeValue,
                      } as Filters);
                      return;
                    }
                    const [from, to] = range as [Date | string | null, Date | string | null];
                    onFiltersChange?.({
                      ...filterValues,
                      [def.key]: { mode: 'range', from: toDateValue(from), to: toDateValue(to) } as DateRangeValue,
                    } as Filters);
                  }}
                  className="w-64"
                />
              )}
            </Group>
          );
        }
        return null;
      })}

      {(hasActiveFilters || searchValue) && onClear && (
        <button
          type="button"
          onClick={onClear}
          className="ml-auto inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-sm font-medium text-[var(--muted)] transition-colors hover:bg-black/5 hover:text-[var(--foreground)]"
        >
          <X size={14} />
          Clear filters
        </button>
      )}
    </Group>
  );
}