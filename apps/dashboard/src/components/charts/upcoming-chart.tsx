'use client';

import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts';
import { formatNad } from '@loan-pilot/domain';
import { ChartContainer, ChartTooltip, type ChartConfig } from '@/components/ui/chart';

export interface UpcomingWeek {
  weekStart: string;
  label: string;
  instalments: number;
  amount: number;
}

const config = {
  amount: { label: 'Due', theme: { light: '#257de0', dark: '#338ced' } },
} satisfies ChartConfig;

const WeekTooltip = ({
  active,
  payload,
}: {
  active?: boolean;
  payload?: { payload?: UpcomingWeek }[];
}) => {
  const week = payload?.[0]?.payload;

  if (!active || !week) {
    return null;
  }

  return (
    <div className="rounded-lg border bg-popover p-3 text-xs shadow-md">
      <div className="text-muted-foreground">Week of {week.label}</div>
      <div className="mt-1 text-sm font-semibold tabular-nums">{formatNad(week.amount)}</div>
      <div className="text-muted-foreground">
        {week.instalments} {week.instalments === 1 ? 'instalment' : 'instalments'}
      </div>
    </div>
  );
};

/** Instalments falling due per week over the coming weeks (cents). */
export const UpcomingChart = ({ data }: { data: UpcomingWeek[] }) => (
  <ChartContainer config={config} className="aspect-auto h-[190px] w-full">
    <BarChart data={data} margin={{ top: 8, left: 0, right: 4 }} barCategoryGap="30%">
      <CartesianGrid vertical={false} strokeDasharray="3 3" />
      <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} />
      <YAxis hide domain={[0, 'auto']} />
      <ChartTooltip cursor={{ fill: 'var(--muted)', opacity: 0.5 }} content={<WeekTooltip />} />
      <Bar
        dataKey="amount"
        fill="var(--color-amount)"
        radius={[4, 4, 0, 0]}
        maxBarSize={30}
        isAnimationActive={false}
      />
    </BarChart>
  </ChartContainer>
);
