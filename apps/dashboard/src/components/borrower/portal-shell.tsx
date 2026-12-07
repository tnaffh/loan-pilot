'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { LogOut, Monitor, Moon, Sun } from 'lucide-react';
import { useTheme } from 'next-themes';
import type { SessionUser } from '@loan-pilot/domain';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { SwitchAccountItems } from '@/components/account-switcher';
import { InitialsAvatar } from '@/components/initials-avatar';
import { useAuth } from '@/lib/auth-context';
import { useTenantBranding } from '@/lib/tenant-theme';

/** Topbar-only chrome for the borrower portal (no sidebar). */
export const PortalShell = ({
  user,
  children,
}: {
  user: SessionUser;
  children: React.ReactNode;
}) => {
  const { logout } = useAuth();
  const { setTheme } = useTheme();
  const branding = useTenantBranding();
  const pathname = usePathname();
  const router = useRouter();
  // The portal is the home page plus the application form.
  const outside = pathname !== '/' && pathname !== '/apply' && !pathname.startsWith('/apply/');

  // Staff screens under other routes are not for clients (the API would refuse
  // or scope them anyway), so send them home.
  useEffect(() => {
    if (outside) router.replace('/');
  }, [outside, router]);

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-20 border-b bg-background/85 backdrop-blur print:hidden">
        <div className="mx-auto flex h-16 max-w-[940px] items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex size-8 items-center justify-center rounded-md bg-primary text-xs font-bold text-primary-foreground">
              {branding?.short ?? 'LP'}
            </span>
            <span className="text-sm font-semibold">{branding?.name ?? 'LoanPilot'}</span>
          </Link>
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label="Account menu"
              className="rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40"
            >
              <InitialsAvatar name={user.name || user.email || '?'} />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              <DropdownMenuGroup>
                <DropdownMenuLabel className="font-normal">
                  <div className="truncate text-sm font-medium text-foreground">
                    {user.name || 'Your account'}
                  </div>
                  <div className="truncate text-xs text-muted-foreground">
                    {user.email || user.phone || branding?.name}
                  </div>
                </DropdownMenuLabel>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <SwitchAccountItems />
              <DropdownMenuGroup>
                <DropdownMenuItem onClick={() => setTheme('light')}>
                  <Sun /> Light
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setTheme('dark')}>
                  <Moon /> Dark
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setTheme('system')}>
                  <Monitor /> System
                </DropdownMenuItem>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={logout}>
                <LogOut /> Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>
      <main className="mx-auto w-full max-w-[940px] px-4 py-6 sm:px-6 print:max-w-none print:p-0">
        {outside ? null : children}
      </main>
    </div>
  );
};
