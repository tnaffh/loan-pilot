'use client';

import { Loader2 } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

export interface DecisionTarget {
  /** Applicant's full name. */
  name: string;
  /** Requested amount, already formatted. */
  amount: string;
  decision: 'approve' | 'decline';
}

/**
 * Asks before an application is decided. Approving creates the borrower and
 * disburses the loan in one step, so it must never happen on a stray click.
 */
export const DecisionConfirmDialog = ({
  target,
  busy,
  onConfirm,
  onCancel,
}: {
  target: DecisionTarget | null;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) => {
  const approving = target?.decision === 'approve';

  return (
    <AlertDialog open={target !== null} onOpenChange={(open) => (open ? null : onCancel())}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {approving ? 'Approve and disburse this loan?' : 'Decline this application?'}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {approving
              ? `${target?.name} becomes a borrower and a loan of ${target?.amount} is created on the book straight away.`
              : `${target?.name}'s application for ${target?.amount} will be marked declined.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant={approving ? 'default' : 'destructive'}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? <Loader2 className="animate-spin" /> : null}
            {approving ? 'Approve & disburse' : 'Decline'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};
