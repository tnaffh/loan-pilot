import { cn } from '@/lib/utils';

type Tone = 'default' | 'green' | 'red' | 'amber' | 'blue';

const TONE_CLASS: Record<Tone, string> = {
  default: 'text-foreground',
  green: 'text-emerald-600 dark:text-emerald-400',
  red: 'text-red-600 dark:text-red-400',
  amber: 'text-amber-600 dark:text-amber-400',
  blue: 'text-blue-600 dark:text-blue-400',
};

export interface StatItem {
  label: string;
  value: string;
  hint?: string;
  /** Colour the value only when it carries a signal (overdue, negative…). */
  tone?: Tone;
}

/**
 * A page's summary: up to four figures in one quiet row. No icons and no card
 * per figure — the numbers are the content. Pass only figures that help a
 * decision on the page.
 */
export const StatStrip = ({ items }: { items: StatItem[] }) => (
  <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border sm:grid-cols-4">
    {items.slice(0, 4).map((item) => (
      <div key={item.label} className="flex flex-col gap-1 bg-card px-4 py-3">
        <dt className="text-xs text-muted-foreground">{item.label}</dt>
        <dd
          className={cn(
            'text-xl leading-tight font-semibold tracking-tight tabular-nums',
            TONE_CLASS[item.tone ?? 'default'],
          )}
        >
          {item.value}
        </dd>
        {item.hint ? <span className="text-xs text-muted-foreground">{item.hint}</span> : null}
      </div>
    ))}
  </dl>
);
