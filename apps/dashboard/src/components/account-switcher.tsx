'use client';

import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Briefcase, Building2, Wallet } from 'lucide-react';
import type { AccountOption } from '@loan-pilot/domain';
import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import { ApiError, switchAccount } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useApi } from '@/lib/use-api';

const describe = (option: AccountOption): { title: string; hint: string } => {
  if (option.kind === 'platform') {
    return { title: 'LoanPilot console', hint: 'Platform operator' };
  }

  if (option.kind === 'staff') {
    return { title: option.tenantName ?? 'Staff workspace', hint: 'Staff workspace' };
  }

  return { title: option.tenantName ?? 'Client portal', hint: 'My loans' };
};

/**
 * Menu items for the other accounts the signed-in person owns: the staff
 * workspace of a loan officer who is also a client, or the client portal of a
 * staff member with a loan. Renders nothing when there is only the current one.
 */
export const SwitchAccountItems = () => {
  const router = useRouter();
  const { token, setSession } = useAuth();
  const { data } = useApi<AccountOption[]>('/auth/accounts');
  const others = (data ?? []).filter((option) => !option.current);

  if (others.length === 0) {
    return null;
  }

  const open = async (option: AccountOption): Promise<void> => {
    if (!token) return;

    try {
      const session = await switchAccount(
        token,
        option.userId ? { userId: option.userId } : { tenantSlug: option.tenantSlug ?? '' },
      );

      setSession(session.accessToken, session.user);
      router.replace('/');
    } catch (caught) {
      toast.error(caught instanceof ApiError ? caught.message : 'Could not switch accounts');
    }
  };

  return (
    <>
      <DropdownMenuGroup>
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
          Switch to
        </DropdownMenuLabel>
        {others.map((option) => {
          const { title, hint } = describe(option);
          const Icon =
            option.kind === 'client' ? Wallet : option.kind === 'platform' ? Building2 : Briefcase;

          return (
            <DropdownMenuItem
              key={option.userId ?? `${option.kind}:${option.tenantSlug}`}
              onClick={() => void open(option)}
            >
              <Icon />
              <span className="flex min-w-0 flex-col">
                <span className="truncate">{title}</span>
                <span className="text-xs text-muted-foreground">{hint}</span>
              </span>
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
    </>
  );
};
