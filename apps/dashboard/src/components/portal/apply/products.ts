import { LoanType, type PublicSite } from '@loan-pilot/domain';

/** A loan type offered on the application form. */
export interface ApplyFormProduct {
  type: LoanType;
  title: string;
  /** One short line under the title, e.g. "Repaid in 1 month · no collateral". */
  note: string;
}

const ALL_PRODUCTS: readonly ApplyFormProduct[] = [
  {
    type: LoanType.Payday,
    title: 'Payday & short-term',
    note: 'Repaid in 1 month · no collateral',
  },
  { type: LoanType.Business, title: 'Business loan', note: 'Up to 5 months · collateral optional' },
  {
    type: LoanType.Collateral,
    title: 'Collateral-backed',
    note: 'Up to 5 months · secured by an asset',
  },
];

/**
 * The loan types a lender advertises (Settings → Website), falling back to all
 * of them when the lender has not narrowed the list or the site is unknown.
 */
export const productsForSite = (site: PublicSite | null): ApplyFormProduct[] => {
  const wanted = site?.content.loanTypes?.length ? site.content.loanTypes : null;
  const offered = ALL_PRODUCTS.filter((product) => !wanted || wanted.includes(product.type));

  return offered.length > 0 ? offered : [...ALL_PRODUCTS];
};

const isLoanType = (value: string): value is LoanType =>
  ALL_PRODUCTS.some((product) => product.type === value);

/** Loan choices carried from a lender's calculator (`?type=&amount=&term=`). */
export interface ApplyStart {
  type?: LoanType;
  amount?: number;
  termMonths?: number;
}

/** Read the calculator's choices from the query string, ignoring anything invalid. */
export const parseApplyStart = (params: URLSearchParams): ApplyStart => {
  const type = params.get('type') ?? '';
  const amount = Number(params.get('amount'));
  const term = Number(params.get('term'));

  return {
    type: isLoanType(type) ? type : undefined,
    amount: Number.isInteger(amount) && amount >= 500 && amount <= 1_000_000 ? amount : undefined,
    termMonths: Number.isInteger(term) && term >= 1 && term <= 5 ? term : undefined,
  };
};
