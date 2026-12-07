'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { LoanType, formatNad, toCents } from '@loan-pilot/domain';
import { computeQuote, fetchPricingConfig, type PricingConfig } from '@/lib/pricing';
import { cn } from '@/lib/utils';

interface CalculatorProduct {
  type: LoanType;
  title: string;
}

interface LoanCalculatorProps {
  /** Slug of the lender whose rates are used. */
  tenant: string;
  products: readonly CalculatorProduct[];
  title?: string;
  /** Classes for the outer card, so each template frames it its own way. */
  className?: string;
  /** Classes for the headline figure. */
  figureClassName?: string;
  /** Classes for the call-to-action. */
  buttonClassName?: string;
}

const MIN_AMOUNT = 500;
const MAX_AMOUNT = 20000;
const TERMS = [1, 2, 3, 4, 5] as const;

/**
 * Live loan estimate, priced with the lender's own rates and fees by the same
 * domain function the application uses — so the figure here is the figure the
 * apply form shows. Styled entirely through theme tokens.
 */
export const LoanCalculator = ({
  tenant,
  products,
  title = 'Loan calculator',
  className,
  figureClassName,
  buttonClassName,
}: LoanCalculatorProps) => {
  const [type, setType] = useState<LoanType>(products[0]?.type ?? LoanType.Payday);
  const [amount, setAmount] = useState(5000);
  const [months, setMonths] = useState(1);
  const [config, setConfig] = useState<PricingConfig | null>(null);

  useEffect(() => {
    fetchPricingConfig(tenant).then(setConfig);
  }, [tenant]);

  // Payday loans are repaid in a single month.
  const termMonths = type === LoanType.Payday ? 1 : months;
  const result = computeQuote(config, { amount, termMonths, type });

  return (
    <div
      className={cn('w-full rounded-2xl border bg-card p-6 text-card-foreground sm:p-7', className)}
    >
      <h2 className="text-xl">{title}</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        An estimate with every charge included. Checking it does not commit you to anything.
      </p>

      {products.length > 1 ? (
        <div
          className="mt-5 grid gap-1 rounded-xl bg-muted p-1"
          style={{ gridTemplateColumns: `repeat(${products.length}, minmax(0, 1fr))` }}
          role="radiogroup"
          aria-label="Loan type"
        >
          {products.map((product) => (
            <button
              key={product.type}
              type="button"
              role="radio"
              aria-checked={type === product.type}
              onClick={() => setType(product.type)}
              className={cn(
                'rounded-lg px-2 py-2 text-xs font-medium capitalize transition-colors sm:text-sm',
                type === product.type
                  ? 'bg-card text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {product.type}
            </button>
          ))}
        </div>
      ) : null}

      <div className="mt-6 space-y-2">
        <div className="flex items-baseline justify-between gap-3 text-sm">
          <label htmlFor="calc-amount" className="font-medium text-muted-foreground">
            I want to borrow
          </label>
          <span className="font-heading text-2xl font-semibold tabular-nums">
            {formatNad(toCents(amount))}
          </span>
        </div>
        <input
          id="calc-amount"
          type="range"
          min={MIN_AMOUNT}
          max={MAX_AMOUNT}
          step={500}
          value={amount}
          onChange={(event) => setAmount(Number(event.target.value))}
          className="w-full accent-primary"
        />
        <div className="flex justify-between text-xs text-muted-foreground">
          <span>{formatNad(toCents(MIN_AMOUNT))}</span>
          <span>{formatNad(toCents(MAX_AMOUNT))}</span>
        </div>
      </div>

      <div className="mt-5 flex items-center justify-between gap-3 text-sm">
        <span className="font-medium text-muted-foreground">Pay back over</span>
        {type === LoanType.Payday ? (
          <span className="font-medium">1 month</span>
        ) : (
          <div className="flex gap-1" role="radiogroup" aria-label="Repayment term in months">
            {TERMS.map((term) => (
              <button
                key={term}
                type="button"
                role="radio"
                aria-checked={months === term}
                aria-label={`${term} month${term > 1 ? 's' : ''}`}
                onClick={() => setMonths(term)}
                className={cn(
                  'size-9 rounded-lg border text-sm font-medium tabular-nums transition-colors',
                  months === term
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {term}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="mt-6 rounded-xl bg-secondary p-5 text-secondary-foreground">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-sm">Total to repay</span>
          <span className={cn('font-heading text-3xl font-bold tabular-nums', figureClassName)}>
            {formatNad(result.totalCents)}
          </span>
        </div>
        <div className="mt-3 flex flex-wrap justify-between gap-x-4 gap-y-1 border-t border-current/15 pt-3 text-sm">
          <span>
            {termMonths > 1 ? `${termMonths} payments of ` : 'One payment of '}
            <strong className="tabular-nums">{formatNad(result.instalmentCents)}</strong>
          </span>
          <span>
            Charges <strong className="tabular-nums">{formatNad(result.financeChargeCents)}</strong>
          </span>
        </div>
      </div>

      <Link
        href={`/apply?${new URLSearchParams({
          type,
          amount: String(amount),
          term: String(termMonths),
        }).toString()}`}
        className={cn(
          'mt-5 flex h-11 items-center justify-center rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90',
          buttonClassName,
        )}
      >
        Start my application
      </Link>

      <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
        Illustration only, not an offer of credit. The final amount and term are confirmed after an
        affordability assessment.
      </p>
    </div>
  );
};
