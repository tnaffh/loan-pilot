import Link from 'next/link';
import { ChevronLeft } from 'lucide-react';

/**
 * The one heading of a page: title, a single line of context, and the page's
 * primary action. `back` adds a way up for detail pages; `meta` sits beside the
 * title (a status badge, say).
 */
export const PageHeader = ({
  title,
  description,
  action,
  back,
  meta,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  back?: { href: string; label: string };
  meta?: React.ReactNode;
}) => (
  <div className="mb-5">
    {back ? (
      <Link
        href={back.href}
        className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ChevronLeft className="size-4" />
        {back.label}
      </Link>
    ) : null}
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          {meta}
        </div>
        {description ? <p className="mt-1 text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {action ? <div className="flex shrink-0 flex-wrap items-center gap-2">{action}</div> : null}
    </div>
  </div>
);
