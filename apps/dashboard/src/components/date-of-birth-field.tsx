'use client';

import { useId, useRef, useState } from 'react';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

interface Parts {
  day: string;
  month: string;
  year: string;
}

const EMPTY: Parts = { day: '', month: '', year: '' };

/** Split an ISO `YYYY-MM-DD` value into editable parts (leading zeros dropped). */
const partsFromIso = (value: string | undefined): Parts => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? '');

  return match
    ? { year: match[1] ?? '', month: String(Number(match[2])), day: String(Number(match[3])) }
    : EMPTY;
};

/**
 * The ISO date for a complete set of parts, or '' while any part is missing.
 * Whether the date is real (31 February) or old enough is left to the form's
 * schema, so the message appears with the field's other errors.
 */
const isoFromParts = ({ day, month, year }: Parts): string =>
  day && month && year.length === 4
    ? `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`
    : '';

const digits = (value: string, max: number): string => value.replace(/\D/g, '').slice(0, max);

interface DateOfBirthFieldProps {
  /** Id of the first control (day), so a `<label htmlFor>` lands on it. */
  id?: string;
  /** ISO `YYYY-MM-DD`, or '' when not yet complete. */
  value?: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  invalid?: boolean;
  className?: string;
}

/**
 * Date of birth as three fields — day, month, year — instead of a calendar:
 * nobody should page back forty years of months to find their birthday. Day
 * and year are shadcn inputs that open the numeric keyboard on phones; the
 * month is a shadcn select with the month names. Reads and writes an ISO
 * `YYYY-MM-DD` string and reports '' until all three parts are present.
 */
export const DateOfBirthField = ({
  id,
  value,
  onChange,
  onBlur,
  invalid,
  className,
}: DateOfBirthFieldProps) => {
  const fallbackId = useId();
  const baseId = id ?? fallbackId;
  const [parts, setParts] = useState<Parts>(() => partsFromIso(value));
  const [seenValue, setSeenValue] = useState(value);
  // While the month list is open, focus is in its popup (outside this group);
  // that is not the person leaving the field.
  const [monthOpen, setMonthOpen] = useState(false);
  const monthRef = useRef<HTMLButtonElement>(null);
  const yearRef = useRef<HTMLInputElement>(null);

  // Adopt a value set from outside (e.g. prefilled from an ID number) without
  // clobbering a half-typed date: our own edits report '' until complete.
  if (value !== seenValue) {
    setSeenValue(value);

    if (value && value !== isoFromParts(parts)) {
      setParts(partsFromIso(value));
    }
  }

  const update = (next: Parts): void => {
    const iso = isoFromParts(next);

    setParts(next);
    setSeenValue(iso);
    onChange(iso);
  };

  const onDay = (raw: string): void => {
    const day = digits(raw, 2);

    update({ ...parts, day });

    // Move on once the day can't get any longer ("4" could still become "14").
    if (day.length === 2 || Number(day) > 3) {
      monthRef.current?.focus();
    }
  };

  return (
    <div
      className={cn('grid grid-cols-[4.5rem_minmax(0,1fr)_5.5rem] gap-2', className)}
      role="group"
      aria-label="Date of birth"
      onBlur={(event) => {
        // Only when focus leaves the whole group, not between its parts.
        if (!monthOpen && !event.currentTarget.contains(event.relatedTarget)) {
          onBlur?.();
        }
      }}
    >
      <div className="space-y-1">
        <Input
          id={baseId}
          inputMode="numeric"
          autoComplete="bday-day"
          placeholder="DD"
          aria-label="Day"
          aria-invalid={invalid || undefined}
          maxLength={2}
          value={parts.day}
          onChange={(event) => onDay(event.target.value)}
        />
        <span className="block text-[11px] text-muted-foreground">Day</span>
      </div>
      <div className="space-y-1">
        <Select
          value={parts.month || null}
          open={monthOpen}
          onOpenChange={setMonthOpen}
          onValueChange={(month) => {
            update({ ...parts, month: month ?? '' });

            if (month && parts.year.length < 4) {
              // After the popup has closed and handed focus back.
              window.setTimeout(() => yearRef.current?.focus(), 0);
            }
          }}
        >
          <SelectTrigger
            ref={monthRef}
            id={`${baseId}-month`}
            aria-label="Month"
            aria-invalid={invalid || undefined}
            className="w-full"
          >
            <SelectValue placeholder="Month">
              {(month: string | null) => (month ? MONTHS[Number(month) - 1] : 'Month')}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {MONTHS.map((name, index) => (
              <SelectItem key={name} value={String(index + 1)}>
                {name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span className="block text-[11px] text-muted-foreground">Month</span>
      </div>
      <div className="space-y-1">
        <Input
          ref={yearRef}
          id={`${baseId}-year`}
          inputMode="numeric"
          autoComplete="bday-year"
          placeholder="YYYY"
          aria-label="Year"
          aria-invalid={invalid || undefined}
          maxLength={4}
          value={parts.year}
          onChange={(event) => update({ ...parts, year: digits(event.target.value, 4) })}
        />
        <span className="block text-[11px] text-muted-foreground">Year</span>
      </div>
    </div>
  );
};
