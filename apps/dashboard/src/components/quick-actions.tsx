'use client';

import { Banknote, FilePlus2, Plus, Wallet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useCommand } from '@/components/command-provider';

/**
 * The topbar's single "New" menu: the three things a lender starts from
 * anywhere, each with its bare-key shortcut (n / a / p, handled globally by
 * the command provider).
 */
export const QuickActions = () => {
  const command = useCommand();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button size="sm" className="h-8">
            <Plus />
            New
          </Button>
        }
      />
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuGroup>
          <DropdownMenuItem onClick={() => command.openNewLoan()}>
            <Banknote /> Loan
            <DropdownMenuShortcut>N</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => command.openNewApplication()}>
            <FilePlus2 /> Application
            <DropdownMenuShortcut>A</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => command.openRecordPayment()}>
            <Wallet /> Payment
            <DropdownMenuShortcut>P</DropdownMenuShortcut>
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
