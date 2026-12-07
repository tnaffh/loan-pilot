import { LoanType, type PublicSite } from '@loan-pilot/domain';

/**
 * The words on a lender's landing page: whatever they wrote under Settings →
 * Website, with plain, true-for-any-lender copy wherever they left a blank.
 * Defaults make no claims a lender would have to earn (customer counts, payout
 * times, ratings) — only what the platform itself enforces.
 */

export interface SiteProduct {
  type: LoanType;
  title: string;
  blurb: string;
  /** One short line for tight spaces, e.g. a product card's footer. */
  note: string;
  term: string;
  collateral: string;
}

const ALL_PRODUCTS: readonly SiteProduct[] = [
  {
    type: LoanType.Payday,
    title: 'Payday & short-term',
    blurb:
      'Cover an unexpected cost — a medical bill, school fees, an emergency — and repay it on your next payday.',
    note: 'Repaid in 1 month · no collateral',
    term: '1 month',
    collateral: 'None',
  },
  {
    type: LoanType.Business,
    title: 'Business loans',
    blurb:
      'Working capital for stock, equipment or a contract, with repayments spread over a few months.',
    note: 'Up to 5 months · collateral optional',
    term: 'Up to 5 months',
    collateral: 'Optional',
  },
  {
    type: LoanType.Collateral,
    title: 'Collateral-backed',
    blurb: 'Borrow a larger amount secured against an asset such as a vehicle or equipment.',
    note: 'Up to 5 months · secured by an asset',
    term: 'Up to 5 months',
    collateral: 'Required',
  },
];

export const HOW_IT_WORKS = [
  {
    title: 'Apply online',
    body: 'Create your account with your email, then tell us how much you need and a few details about you. It takes about five minutes.',
  },
  {
    title: 'Affordability check',
    body: 'We check the loan fits your income. You always keep at least half of your take-home pay.',
  },
  {
    title: 'See your offer',
    body: 'Every cost is shown in writing before you sign. Accept only if it is right for you.',
  },
] as const;

export const REQUIREMENTS = [
  'Your Namibian ID or passport',
  'Your latest payslip',
  'Bank statements for the last 3 months',
] as const;

/** Promises the platform enforces for every lender (domain loan math and affordability). */
export const GUARANTEES = [
  { title: 'Costs shown upfront', body: 'The full amount to repay, in writing, before you sign.' },
  {
    title: 'Capped charges',
    body: 'Finance charges never exceed 30% of what you borrow, as the law requires.',
  },
  {
    title: 'Half your pay stays yours',
    body: 'We never lend an amount that leaves you with less than 50% of your take-home pay.',
  },
] as const;

const digitsOf = (value: string): string => value.replace(/[^\d+]/g, '');

/** A number in the international form WhatsApp links need (Namibian local numbers gain 264). */
const whatsappNumber = (value: string): string => {
  const digits = value.replace(/\D/g, '');

  return digits.startsWith('0') ? `264${digits.slice(1)}` : digits;
};

export interface SiteCopy {
  tagline: string;
  headline: string;
  subheadline: string;
  about: string;
  products: SiteProduct[];
  /** e.g. "NAMFISA licence 25/11/1471"; null when the lender has not entered one. */
  licenceLine: string | null;
  legalName: string;
  phone: { display: string; href: string } | null;
  whatsappUrl: string | null;
  email: string | null;
  address: string | null;
  hours: string | null;
}

export const siteCopy = (site: PublicSite): SiteCopy => {
  const { content, contact } = site;
  const wanted = content.loanTypes?.length ? content.loanTypes : null;
  const products = ALL_PRODUCTS.filter((product) => !wanted || wanted.includes(product.type));
  const town = contact.town?.trim() || null;
  const whatsappSource = content.whatsapp || contact.phone;
  const address = [contact.address?.trim(), town]
    .filter((part): part is string => Boolean(part))
    // A lender often types the town into the address already.
    .filter((part, index, parts) => index === 0 || !parts[0]?.includes(part))
    .join(', ');

  return {
    tagline: content.tagline || (town ? `Lending in ${town}` : 'Responsible lending'),
    headline: content.headline || 'Loans you can understand before you sign.',
    subheadline:
      content.subheadline ||
      `${site.name} offers short-term loans with every cost shown upfront and repayments checked against what you can afford.`,
    about:
      content.about ||
      `${site.name} is a Namibian microlender${town ? ` based in ${town}` : ''}. We lend responsibly: every application gets an affordability check, every cost is disclosed before you sign, and finance charges stay within the limits set by the Microlending Act.`,
    products: products.length > 0 ? products : [...ALL_PRODUCTS],
    licenceLine: site.licenceNo ? `NAMFISA licence ${site.licenceNo}` : null,
    legalName: site.legalName || site.name,
    phone: contact.phone
      ? { display: contact.phone, href: `tel:${digitsOf(contact.phone)}` }
      : null,
    whatsappUrl: whatsappSource ? `https://wa.me/${whatsappNumber(whatsappSource)}` : null,
    email: contact.email,
    address: address || null,
    hours: content.hours || null,
  };
};

/** One-line description for search engines and social cards. */
export const siteDescription = (site: PublicSite): string => {
  const copy = siteCopy(site);

  return copy.subheadline.length <= 160 ? copy.subheadline : `${copy.subheadline.slice(0, 157)}…`;
};
