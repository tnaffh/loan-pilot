import type { LucideIcon } from 'lucide-react';

/** What a list shows when it has nothing: why, and the next step. */
export const EmptyState = ({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) => (
  <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
    {Icon ? (
      <span className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <Icon className="size-5" />
      </span>
    ) : null}
    <p className="text-sm font-medium text-foreground">{title}</p>
    {description ? <p className="max-w-sm text-sm text-muted-foreground">{description}</p> : null}
    {action ? <div className="mt-2">{action}</div> : null}
  </div>
);
