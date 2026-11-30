'use client';

import { Search } from 'lucide-react';
import { isLender } from '@loan-pilot/domain';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { SidebarTrigger } from '@/components/ui/sidebar';
import { Kbd } from '@/components/ui/kbd';
import { ModeToggle } from '@/components/mode-toggle';
import { QuickActions } from '@/components/quick-actions';
import { useCommand } from '@/components/command-provider';
import { useAuth } from '@/lib/auth-context';

/**
 * App chrome: sidebar toggle, search (⌘K), one "New" menu and the theme
 * switch. It carries no page title — each page states its own, once.
 */
export const AppTopbar = () => {
  const command = useCommand();
  const { user } = useAuth();
  const lender = Boolean(user && isLender(user.role));

  return (
    <header className="sticky top-0 z-20 flex h-12 shrink-0 items-center border-b bg-background/85 backdrop-blur">
      <div className="flex w-full items-center gap-2 px-4 md:px-6">
        <SidebarTrigger className="-ml-1" />
        <Separator orientation="vertical" className="mx-1 data-[orientation=vertical]:h-4" />
        <button
          type="button"
          onClick={command.openPalette}
          className="hidden h-8 w-full max-w-72 items-center gap-2 rounded-md border bg-background px-2.5 text-sm text-muted-foreground outline-none hover:bg-accent focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/30 sm:flex"
        >
          <Search className="size-4" />
          <span>Search or jump to…</span>
          <Kbd className="ml-auto">⌘K</Kbd>
        </button>

        <div className="ml-auto flex items-center gap-2">
          <Button
            variant="ghost"
            size="icon-sm"
            className="sm:hidden"
            aria-label="Search"
            onClick={command.openPalette}
          >
            <Search />
          </Button>
          {lender ? <QuickActions /> : null}
          <ModeToggle />
        </div>
      </div>
    </header>
  );
};
