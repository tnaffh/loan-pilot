import type { ReactNode } from 'react';
import Link from 'next/link';
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';

export interface KpiTileProps {
  label: string;
  value: string;
  /** Plain supporting line under the value. */
  hint?: ReactNode;
  /** Change against the previous period; `good` says which way is welcome. */
  delta?: { text: string; direction: 'up' | 'down'; good: boolean };
  /** Colours the value when the figure itself is a warning. */
  tone?: 'default' | 'bad';
  href?: string;
}

/** One headline figure. Deliberately plain: label, number, one line of context. */
export const KpiTile = ({ label, value, hint, delta, tone = 'default', href }: KpiTileProps) => {
  const body = (
    <Card
      className={cn(
        'h-full gap-0 p-5 transition-colors',
        href && 'hover:border-foreground/25 hover:bg-muted/30',
      )}
    >
      <span className="text-sm text-muted-foreground">{label}</span>
      <span
        className={cn(
          'mt-2 text-[28px] leading-none font-semibold tracking-tight tabular-nums',
          tone === 'bad' && 'text-red-600 dark:text-red-400',
        )}
      >
        {value}
      </span>
      {hint || delta ? (
        <span className="mt-2.5 flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
          {delta ? (
            <span
              className={cn(
                'inline-flex items-center gap-0.5 font-medium',
                delta.good
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-red-600 dark:text-red-400',
              )}
            >
              {delta.direction === 'up' ? (
                <ArrowUpRight className="size-3.5" />
              ) : (
                <ArrowDownRight className="size-3.5" />
              )}
              {delta.text}
            </span>
          ) : null}
          {hint}
        </span>
      ) : null}
    </Card>
  );

  return href ? (
    <Link
      href={href}
      className="rounded-xl outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40"
    >
      {body}
    </Link>
  ) : (
    body
  );
};
