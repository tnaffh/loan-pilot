'use client';

import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts';
import { formatNad } from '@loan-pilot/domain';
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  type ChartConfig,
} from '@/components/ui/chart';
import type { MonthlyPoint } from '@/lib/types';

// Two categorical series; the pair is validated for colour-blind separation in
// both themes (see docs/adr/0007-dashboard-charts.md).
const config = {
  collected: { label: 'Collected', theme: { light: '#257de0', dark: '#338ced' } },
  disbursed: { label: 'Paid out', theme: { light: '#f47230', dark: '#e76624' } },
} satisfies ChartConfig;

/** N$ 12,345 → "12k", N$ 1,200,000 → "1.2m": axis ticks only, never figures. */
const compact = (cents: number): string => {
  const dollars = cents / 100;

  if (Math.abs(dollars) >= 1_000_000) {
    return `${(dollars / 1_000_000).toFixed(1).replace(/\.0$/, '')}m`;
  }

  if (Math.abs(dollars) >= 1_000) {
    return `${Math.round(dollars / 1_000)}k`;
  }

  return String(Math.round(dollars));
};

interface TooltipRow {
  payload?: MonthlyPoint;
}

const MonthTooltip = ({ active, payload }: { active?: boolean; payload?: TooltipRow[] }) => {
  const point = payload?.[0]?.payload;

  if (!active || !point) {
    return null;
  }

  const net = point.collected - point.disbursed - point.expenses;

  return (
    <div className="min-w-[190px] rounded-lg border bg-popover p-3 text-xs shadow-md">
      <div className="mb-2 font-medium text-foreground">{point.label}</div>
      <dl className="space-y-1.5">
        <div className="flex items-center justify-between gap-4">
          <dt className="flex items-center gap-1.5 text-muted-foreground">
            <span className="size-2 rounded-[2px] bg-[#257de0] dark:bg-[#338ced]" />
            Collected
          </dt>
          <dd className="font-medium tabular-nums">{formatNad(point.collected)}</dd>
        </div>
        <div className="flex items-center justify-between gap-4">
          <dt className="flex items-center gap-1.5 text-muted-foreground">
            <span className="size-2 rounded-[2px] bg-[#f47230] dark:bg-[#e76624]" />
            Paid out
          </dt>
          <dd className="font-medium tabular-nums">{formatNad(point.disbursed)}</dd>
        </div>
        <div className="flex items-center justify-between gap-4">
          <dt className="pl-3.5 text-muted-foreground">Expenses</dt>
          <dd className="font-medium tabular-nums">{formatNad(point.expenses)}</dd>
        </div>
        <div className="flex items-center justify-between gap-4 border-t pt-1.5">
          <dt className="text-muted-foreground">Net cash</dt>
          <dd className="font-semibold tabular-nums">{formatNad(net)}</dd>
        </div>
      </dl>
    </div>
  );
};

/**
 * Money in against money out, month by month: collections beside loans paid
 * out, on one axis in N$. Expenses and the net sit in the tooltip so the plot
 * stays a two-series comparison.
 */
export const CashFlowChart = ({ data }: { data: MonthlyPoint[] }) => (
  <ChartContainer config={config} className="aspect-auto h-[260px] w-full">
    <BarChart data={data} margin={{ top: 8, left: 0, right: 4 }} barGap={2} barCategoryGap="28%">
      <CartesianGrid vertical={false} strokeDasharray="3 3" />
      <XAxis
        dataKey="label"
        tickLine={false}
        axisLine={false}
        tickMargin={8}
        minTickGap={16}
        // "Nov 2026" → "Nov"; January carries the year so the axis stays anchored.
        tickFormatter={(label: string) =>
          label.startsWith('Jan') ? label.replace(' 20', " '") : (label.split(' ')[0] ?? label)
        }
      />
      <YAxis
        tickLine={false}
        axisLine={false}
        width={44}
        tickFormatter={(value: number) => compact(value)}
        domain={[0, 'auto']}
      />
      <ChartTooltip cursor={{ fill: 'var(--muted)', opacity: 0.5 }} content={<MonthTooltip />} />
      <Bar
        dataKey="collected"
        fill="var(--color-collected)"
        radius={[4, 4, 0, 0]}
        maxBarSize={22}
        isAnimationActive={false}
      />
      <Bar
        dataKey="disbursed"
        fill="var(--color-disbursed)"
        radius={[4, 4, 0, 0]}
        maxBarSize={22}
        isAnimationActive={false}
      />
      <ChartLegend content={<ChartLegendContent />} />
    </BarChart>
  </ChartContainer>
);
