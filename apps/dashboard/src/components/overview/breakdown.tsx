import { cn } from '@/lib/utils';

export interface BreakdownRow {
  key: string;
  label: string;
  /** Sizes the bar. */
  value: number;
  /** Right-hand figure, already formatted. */
  display: string;
  /** Small note under the label (e.g. "3 loans"). */
  note?: string;
  /** Tailwind background class for the bar and the legend swatch. */
  tone: string;
}

/**
 * A part-to-whole bar with its rows listed underneath: one segmented bar, then
 * every part named with its figure. Reads faster than a donut and never relies
 * on colour alone — each row carries its own label and number.
 */
export const Breakdown = ({ rows, empty }: { rows: BreakdownRow[]; empty: string }) => {
  const total = rows.reduce((sum, row) => sum + row.value, 0);

  if (total <= 0) {
    return <p className="py-6 text-sm text-muted-foreground">{empty}</p>;
  }

  return (
    <div>
      <div
        className="flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full"
        role="img"
        aria-label={rows.map((row) => `${row.label}: ${row.display}`).join(', ')}
      >
        {rows
          .filter((row) => row.value > 0)
          .map((row) => (
            <span
              key={row.key}
              className={cn('h-full min-w-1 first:rounded-l-full last:rounded-r-full', row.tone)}
              style={{ width: `${(row.value / total) * 100}%` }}
              title={`${row.label}: ${row.display}`}
            />
          ))}
      </div>
      <ul className="mt-4 divide-y">
        {rows.map((row) => (
          <li key={row.key} className="flex items-center gap-3 py-2 text-sm">
            <span className={cn('size-2.5 shrink-0 rounded-[3px]', row.tone)} />
            <span className={cn('flex-1', row.value === 0 && 'text-muted-foreground')}>
              {row.label}
              {row.note ? (
                <span className="ml-2 text-xs text-muted-foreground">{row.note}</span>
              ) : null}
            </span>
            <span
              className={cn(
                'font-medium tabular-nums',
                row.value === 0 && 'font-normal text-muted-foreground',
              )}
            >
              {row.display}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
};
