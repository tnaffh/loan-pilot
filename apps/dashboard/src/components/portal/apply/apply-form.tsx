'use client';

'use no memo';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Controller,
  useFieldArray,
  useForm,
  useWatch,
  type DefaultValues,
  type FieldErrors,
  type FieldPath,
} from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Plus,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  AFFORDABILITY_OUTCOME_COPY,
  APPLICATION_DOCUMENT_SLOTS,
  APPLICATION_STEP_FIELDS,
  APPLICATION_STEPS,
  BANK_ACCOUNT_TYPES,
  DocumentKind,
  EMPLOYMENT_TYPE_OPTIONS,
  EmploymentType,
  GENDER_OPTIONS,
  MARITAL_STATUS_OPTIONS,
  LOAN_PURPOSE_LABELS,
  LoanType,
  NAMIBIAN_REGIONS,
  TERMS_VERSION,
  createApplicationSchema,
  formatNad,
  isDocumentSlotRequired,
  parseNamibianId,
  MAX_FILES_PER_DOCUMENT_SLOT,
  toCents,
  quoteWithPricing,
  DRAFT_EXCLUDED_KEYS,
  parseApplicationDraft,
  type ApplicationDraftView,
  type CreateApplicationInput,
  type PortalMe,
  type PricingConfig,
} from '@loan-pilot/domain';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { FileUpload } from '@/components/ui/file-upload';
import { Input } from '@/components/ui/input';
import { SignaturePad } from '@/components/ui/signature-pad';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { PhotoUpload } from '@/components/ui/photo-upload';
import { DateOfBirthField } from '@/components/date-of-birth-field';
import { TermsContent } from '@/components/applications/terms-content';
import { FormField } from '@/components/portal/apply/form-field';
import type { ApplyFormProduct, ApplyStart } from '@/components/portal/apply/products';
import { cn } from '@/lib/utils';
import { ApiError, apiFetch, uploadDocument } from '@/lib/api';

/** POST /applications — note: this one reports money in major N$ units. */
interface ApplicationResult {
  id: string;
  status: string;
  affordability: 'pass' | 'review' | 'fail';
  affordabilityRatio: number;
  quotedTotal: number;
  quotedInstalment: number;
  submittedAt: string;
}

const STEPS = APPLICATION_STEPS;
const STEP_FIELDS = APPLICATION_STEP_FIELDS;
const DOCUMENT_SLOTS = APPLICATION_DOCUMENT_SLOTS;
/** The step that holds the supporting documents ("References & docs"). */
const DOCUMENTS_STEP = 3;

interface ApplyFormProps {
  /** Slug of the client's lender (for its public pricing). */
  tenant: string;
  /** The client's session token: an application belongs to the signed-in client. */
  token: string;
  products: readonly ApplyFormProduct[];
  /** What the portal knows about the client, to prefill their details. */
  me: PortalMe;
  /** Loan choices carried from the lender's calculator. */
  start: ApplyStart;
  /** The client's saved, unfinished application, to carry on from. */
  draft: ApplicationDraftView | null;
  /** Throw the draft away and start again with a blank form. */
  onStartOver: () => void;
}

type SaveState = 'idle' | 'saving' | 'saved' | 'failed';

const EXCLUDED_FROM_DRAFT: ReadonlySet<string> = new Set(DRAFT_EXCLUDED_KEYS);

/** Save the form as the client's draft: their answers, never signatures or consents. */
const saveDraft = (
  token: string,
  values: Record<string, unknown>,
  step: number,
): Promise<ApplicationDraftView> =>
  apiFetch<ApplicationDraftView>('/portal/draft', {
    method: 'PUT',
    body: {
      data: Object.fromEntries(
        Object.entries(values).filter(([key]) => !EXCLUDED_FROM_DRAFT.has(key)),
      ),
      step,
    },
    token,
  });

const TIME_FORMAT = new Intl.DateTimeFormat('en-NA', { hour: '2-digit', minute: '2-digit' });
const DAY_FORMAT = new Intl.DateTimeFormat('en-NA', { day: 'numeric', month: 'long' });

/** How long typing must pause before the draft is saved. */
const SAVE_DELAY_MS = 1500;

/** The lender's public pricing, or null so the estimate falls back to a fee-less one. */
const fetchPricing = (tenant: string): Promise<PricingConfig | null> =>
  apiFetch<PricingConfig>('/applications/pricing', { tenant }).catch(() => null);

/**
 * The loan application, inside the client portal. It is the public sites' old
 * form: same five steps and checks, shared with the mobile app through the
 * domain. Being signed in, the client's details are prefilled from their
 * account and the email they signed in with is fixed.
 */
export const ApplyForm = ({
  tenant,
  token,
  products,
  me,
  start,
  draft,
  onStartOver,
}: ApplyFormProps) => {
  const saved = draft ? parseApplicationDraft(draft.data) : null;
  const resumeStep = draft ? Math.min(Math.max(draft.step, 0), APPLICATION_STEPS.length - 1) : 0;
  const [step, setStep] = useState(resumeStep);
  // The furthest step reached, so the stepper only lets people go back to
  // steps they have already been through.
  const [furthest, setFurthest] = useState(resumeStep);
  const [saveState, setSaveState] = useState<SaveState>(draft ? 'saved' : 'idle');
  const [savedAt, setSavedAt] = useState<string | null>(draft?.updatedAt ?? null);
  const saveTimer = useRef<number | null>(null);
  // Once submitted, nothing may re-save the draft the API has just removed.
  const submitted = useRef(false);
  // True while the date of birth on the form is the one read from the ID number.
  const [dobFromId, setDobFromId] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);
  // The step (and outcome) last scrolled to; the first render is not a change.
  const shownView = useRef<string | null>(null);
  const [result, setResult] = useState<ApplicationResult | null>(null);
  // Several files per slot: a statement often comes as one PDF per month.
  const [docs, setDocs] = useState<Partial<Record<DocumentKind, File[]>>>({});
  const [docErrors, setDocErrors] = useState<Partial<Record<DocumentKind, string>>>({});
  const [collateralPhotos, setCollateralPhotos] = useState<File[]>([]);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [pricing, setPricing] = useState<PricingConfig | null>(null);

  useEffect(() => {
    fetchPricing(tenant).then(setPricing);
  }, [tenant]);

  const person = me.borrower ?? me.profile;
  const initialType =
    start.type && products.some((product) => product.type === start.type)
      ? start.type
      : (products[0]?.type ?? LoanType.Payday);
  // Locked to the login: it is how the client signs in and is reached.
  const emailLocked = Boolean(me.email);

  const blank = {
    loanType: initialType,
    amount: start.amount ?? 5000,
    termMonths: initialType === LoanType.Payday ? 1 : (start.termMonths ?? 1),
    purpose: '',
    purposeCategory: undefined,
    firstName: person?.firstName ?? '',
    lastName: person?.lastName ?? '',
    idNumber: person?.idNumber ?? '',
    dateOfBirth: me.profile?.dateOfBirth ?? '',
    phone: person?.phone ?? me.phone ?? '',
    email: me.email ?? me.borrower?.email ?? '',
    address: {
      label: 'Residential',
      street: '',
      suburb: '',
      city: '',
      region: '',
      country: 'Namibia',
    },
    postalSameAsResidential: true,
    // Left undefined so the optional postal address doesn't validate an empty
    // object while it's hidden; it's populated only when the box is unticked.
    postalAddress: undefined,
    maritalStatus: '',
    gender: undefined,
    employmentType: EmploymentType.PermanentlyEmployed,
    employer: '',
    employerPhone: '',
    employerAddress: '',
    employeeNo: '',
    occupation: '',
    monthlyIncome: 0,
    bankAccount: {
      bankName: '',
      accountNumber: '',
      branchName: '',
      branchCode: '',
      accountHolderName: '',
      accountType: 'Savings',
    },
    // Only the first reference is required; a second is optional (added on demand).
    references: [{ name: '', phone: '' }],
    // Undefined while hidden so the optional collateral object isn't validated
    // for non-collateral loans; required-when-collateral is enforced in zod.
    collateral: undefined,
    tcVersion: TERMS_VERSION,
    signature: { dataUrl: '' },
    initials: { dataUrl: '' },
    // consent & tcAccepted intentionally omitted — default unchecked so the gates are
    // real, and a draft never keeps them.
  } satisfies DefaultValues<CreateApplicationInput>;
  // A saved draft wins over the prefill, except the email that is the login.
  const initial: DefaultValues<CreateApplicationInput> = saved
    ? {
        ...blank,
        ...saved,
        address: { ...blank.address, ...saved.address },
        bankAccount: { ...blank.bankAccount, ...saved.bankAccount },
        references: (saved.references?.length ? saved.references : blank.references).map(
          (reference) => ({ name: reference.name ?? '', phone: reference.phone ?? '' }),
        ),
        email: emailLocked ? blank.email : (saved.email ?? blank.email),
        tcVersion: TERMS_VERSION,
        signature: { dataUrl: '' },
        initials: { dataUrl: '' },
        consent: undefined,
        tcAccepted: undefined,
      }
    : blank;

  const form = useForm<CreateApplicationInput>({
    resolver: zodResolver(createApplicationSchema),
    mode: 'onBlur',
    defaultValues: initial,
  });

  const {
    register,
    control,
    handleSubmit,
    trigger,
    setValue,
    getValues,
    formState: { errors, isSubmitting },
  } = form;

  const { fields, append, remove } = useFieldArray({ control, name: 'references' });

  const [watchedType, watchedAmountRaw, watchedTermRaw] = useWatch({
    control,
    name: ['loanType', 'amount', 'termMonths'],
  });
  const watchedAmount = Number(watchedAmountRaw) || 0;
  const watchedTerm = Number(watchedTermRaw) || 1;
  const isCollateral = watchedType === LoanType.Collateral;
  const postalSameAsResidential = useWatch({ control, name: 'postalSameAsResidential' });
  // Payday loans are repaid in a single month; the term isn't applicant-adjustable.
  const isPayday = watchedType === LoanType.Payday;

  useEffect(() => {
    if (isPayday && watchedTerm !== 1) {
      setValue('termMonths', 1);
    }
  }, [isPayday, watchedTerm, setValue]);
  const estimate =
    watchedAmount >= 500
      ? quoteWithPricing(pricing, {
          amount: watchedAmount,
          termMonths: watchedTerm,
          type: watchedType,
        })
      : null;

  // Every step change starts the applicant at the top of the new step. Without
  // this the page keeps its scroll position, so pressing Continue at the bottom
  // of one step lands at the bottom of the next.
  useEffect(() => {
    const view = `${step}:${result ? 'done' : 'form'}`;
    const previous = shownView.current;

    shownView.current = view;

    // Compared by value, not "skip the first run": development runs effects
    // twice on mount, which would otherwise scroll a freshly opened page.
    if (previous === null || previous === view) return;

    const card = cardRef.current;

    if (!card) return;
    // 'instant', not 'auto': the page sets scroll-behavior: smooth for anchor
    // links, and here that would rewind the whole previous step on screen.
    card.scrollIntoView({ block: 'start', behavior: 'instant' });
    card.querySelector<HTMLElement>('[data-step-heading]')?.focus({ preventScroll: true });
  }, [step, result]);

  // The step the next autosave records (read from the watch subscription).
  const stepRef = useRef(resumeStep);

  useEffect(() => {
    stepRef.current = step;
  }, [step]);

  const persist = (atStep: number): void => {
    if (submitted.current) return;
    setSaveState('saving');
    saveDraft(token, form.getValues(), atStep)
      .then((view) => {
        if (submitted.current) return;
        setSaveState('saved');
        setSavedAt(view.updatedAt);
      })
      .catch(() => setSaveState('failed'));
  };

  // Save a couple of seconds after the client stops typing, so an abandoned
  // application can be picked up later (on any device).
  useEffect(() => {
    const subscription = form.watch(() => {
      if (submitted.current) return;

      if (saveTimer.current) window.clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(() => {
        if (submitted.current) return;
        setSaveState('saving');
        saveDraft(token, form.getValues(), stepRef.current)
          .then((view) => {
            if (submitted.current) return;
            setSaveState('saved');
            setSavedAt(view.updatedAt);
          })
          .catch(() => setSaveState('failed'));
      }, SAVE_DELAY_MS);
    });

    return () => {
      subscription.unsubscribe();

      if (saveTimer.current) window.clearTimeout(saveTimer.current);
    };
  }, [form, token]);

  const goTo = (target: number): void => {
    setStep(target);
    setFurthest((current) => Math.max(current, target));
    // Moving between steps saves straight away, with the step to reopen on.
    persist(target);
  };

  /** Bring the first field with an error into view and put the cursor in it. */
  const focusFirstError = (): void => {
    // Wait for the error messages to render.
    window.setTimeout(() => {
      // Looked up in the document rather than through the card ref: this runs
      // from submit handlers that are created during render.
      const message = document.querySelector<HTMLElement>('[data-apply-form] [data-field-error]');
      const field = message?.parentElement;

      if (!field) return;
      field.scrollIntoView({ block: 'center', behavior: 'smooth' });
      field
        .querySelector<HTMLElement>('input, select, textarea, button, [tabindex]')
        ?.focus({ preventScroll: true });
    }, 50);
  };

  const next = async () => {
    const valid = await trigger(STEP_FIELDS[step]);
    // Documents upload separately from the form, so they are checked here: the
    // applicant should find out on this step, not after signing.
    const docsValid =
      step === DOCUMENTS_STEP ? validateDocs() : step === 0 ? validateCollateralPhotos() : true;

    if (valid && docsValid) {
      goTo(Math.min(step + 1, STEPS.length - 1));

      return;
    }

    focusFirstError();

    // The first problem is now in view and focused; the toast only says how
    // many there are, so it does not bury the form under a list.
    const messages = collectStepErrors(form.formState.errors, STEP_FIELDS[step] ?? []);
    const { toast } = await import('sonner');

    toast.error(
      !valid
        ? messages.length > 1
          ? `${messages.length} fields need your attention`
          : (messages[0] ?? 'Please fix the highlighted field')
        : 'Please add the required files',
    );
  };

  const back = () => goTo(Math.max(step - 1, 0));

  // A Namibian ID number starts with the date of birth. Fill it in for the
  // applicant unless they have already entered one themselves.
  const prefillDateOfBirth = (idNumber: string): void => {
    const parsed = parseNamibianId(idNumber);

    if (!parsed.isNamibianId || !parsed.dateOfBirth) return;
    const current = getValues('dateOfBirth');

    if (current === parsed.dateOfBirth) return;

    if (!current || dobFromId) {
      setValue('dateOfBirth', parsed.dateOfBirth, { shouldValidate: true, shouldDirty: true });
      setDobFromId(true);
    }
  };

  /** Collect every validation message under the given step's field roots, so a
   * blocked "Continue" can list them (some failing fields may be off-screen). */
  const collectStepErrors = (
    errs: FieldErrors<CreateApplicationInput>,
    fieldsForStep: readonly FieldPath<CreateApplicationInput>[],
  ): string[] => {
    const messages: string[] = [];
    const seen = new Set<string>();
    const visit = (node: unknown): void => {
      if (!node || typeof node !== 'object') return;
      const entries = Object.entries(node);
      const message = entries.find(([key]) => key === 'message')?.[1];

      if (typeof message === 'string' && !seen.has(message)) {
        seen.add(message);
        messages.push(message);
      }

      for (const [key, value] of entries) {
        if (key === 'message' || key === 'type' || key === 'ref') continue;
        visit(value);
      }
    };

    const roots = new Set(fieldsForStep.map((field) => field.split('.')[0] ?? field));

    for (const [root, value] of Object.entries(errs)) {
      if (roots.has(root)) visit(value);
    }

    return messages;
  };

  /** First step that owns a field with a validation error, so a blocked submit
   * jumps back to it instead of failing silently. */
  const stepOfFirstError = (errs: FieldErrors<CreateApplicationInput>): number => {
    const erroredRoots = new Set(Object.keys(errs));
    const index = STEP_FIELDS.findIndex((fields) =>
      fields.some((field) => erroredRoots.has(field.split('.')[0] ?? field)),
    );

    return index === -1 ? step : index;
  };

  const onInvalid = async (errs: FieldErrors<CreateApplicationInput>) => {
    const target = stepOfFirstError(errs);

    goTo(target);
    // Surface the errors on the destination step's fields.
    await trigger(STEP_FIELDS[target]);
    focusFirstError();
    const { toast } = await import('sonner');

    toast.error(`Please fix the highlighted fields in "${STEPS[target]}" before submitting.`);
  };

  /** Whether a slot is required for the current loan type. Collateral loans make
   * payslip & bank statement optional (the collateral secures the loan instead). */
  const slotRequired = (slot: (typeof DOCUMENT_SLOTS)[number]): boolean =>
    isDocumentSlotRequired(slot, watchedType);

  /** Required supporting documents aren't part of the zod schema (they upload
   * separately), so gate them here. Returns true when all required files are
   * attached, otherwise sets per-slot errors. */
  const validateDocs = (): boolean => {
    const errs: Partial<Record<DocumentKind, string>> = {};

    for (const slot of DOCUMENT_SLOTS) {
      if (slotRequired(slot) && (docs[slot.kind] ?? []).length === 0) {
        errs[slot.kind] = 'This document is required';
      }
    }

    setDocErrors(errs);

    return Object.keys(errs).length === 0;
  };

  /** Collateral loans need at least one photo of the asset (asked on the first step). */
  const validateCollateralPhotos = (): boolean => {
    const missing = isCollateral && collateralPhotos.length < 1;

    setPhotoError(missing ? 'At least one photo of the collateral is required' : null);

    return !missing;
  };

  const onSubmit = handleSubmit(async (values) => {
    if (!validateCollateralPhotos()) {
      goTo(0);
      focusFirstError();
      const { toast } = await import('sonner');

      toast.error('Please add a photo of the collateral before submitting.');

      return;
    }

    if (!validateDocs()) {
      goTo(DOCUMENTS_STEP);
      focusFirstError();
      const { toast } = await import('sonner');

      toast.error('Please attach the required documents before submitting.');

      return;
    }

    submitted.current = true;

    if (saveTimer.current) window.clearTimeout(saveTimer.current);

    try {
      const response = await apiFetch<ApplicationResult>('/applications', {
        method: 'POST',
        body: values,
        token,
      });
      const upload = (kind: DocumentKind, file: File): Promise<void> =>
        uploadDocument(`/applications/${response.id}/documents`, { kind, file }, { token });

      // Best-effort: upload any chosen documents + collateral photos against the
      // new application.
      const chosen = DOCUMENT_SLOTS.flatMap((slot) =>
        (docs[slot.kind] ?? []).map((file) => ({ kind: slot.kind, file })),
      );
      const uploads = [
        ...chosen.map(({ kind, file }) => upload(kind, file)),
        ...collateralPhotos.map((file) => upload(DocumentKind.CollateralPhoto, file)),
      ];

      if (uploads.length > 0) {
        const outcomes = await Promise.allSettled(uploads);

        if (outcomes.some((outcome) => outcome.status === 'rejected')) {
          const { toast } = await import('sonner');

          toast.warning('Application submitted, but some documents failed to upload.', {
            description: 'Our team will follow up with you about the missing files.',
          });
        }
      }

      setResult(response);
    } catch (error) {
      // Not submitted after all: keep saving the draft.
      submitted.current = false;
      const { toast } = await import('sonner');

      if (error instanceof ApiError) {
        toast.error(error.message, {
          description: error.issues.map((issue) => issue.message).join(', ') || undefined,
        });

        return;
      }

      toast.error('We could not submit your application. Please try again.');
    }
  }, onInvalid);

  if (result) {
    const Icon = result.affordability === 'fail' ? XCircle : CheckCircle2;
    const tone =
      result.affordability === 'pass'
        ? 'text-emerald-600 dark:text-emerald-400'
        : result.affordability === 'fail'
          ? 'text-destructive'
          : 'text-amber-600 dark:text-amber-400';

    return (
      <Card ref={cardRef} className="scroll-mt-20">
        <CardContent className="space-y-6 py-12 text-center">
          <Icon className={cn('mx-auto size-14', tone)} />
          <div className="space-y-2">
            <h2
              className="text-2xl font-semibold tracking-tight outline-none"
              tabIndex={-1}
              data-step-heading
            >
              Application received
            </h2>
            <p className="mx-auto max-w-md text-muted-foreground">
              {AFFORDABILITY_OUTCOME_COPY[result.affordability]}
            </p>
          </div>
          <div className="mx-auto grid max-w-sm grid-cols-2 gap-4 rounded-xl bg-muted p-5 text-left">
            <div>
              <div className="text-xs text-muted-foreground">Reference</div>
              <div className="font-mono text-sm">{result.id.slice(0, 10)}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Status</div>
              <div className="text-sm capitalize">{result.status}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Estimated total</div>
              <div className="text-sm font-semibold">{formatNad(toCents(result.quotedTotal))}</div>
            </div>
            <div>
              <div className="text-xs text-muted-foreground">Per month</div>
              <div className="text-sm font-semibold">
                {formatNad(toCents(result.quotedInstalment))}
              </div>
            </div>
          </div>
          <p className="mx-auto max-w-md text-sm text-muted-foreground">
            You can follow your application from your account. We will contact you if we need
            anything else.
          </p>
          <Button nativeButton={false} render={<Link href="/" />}>
            Back to my account
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card ref={cardRef} className="scroll-mt-20" data-apply-form>
      <CardContent className="px-5 py-7 sm:px-10 sm:py-10">
        {draft ? (
          <div className="mb-7 flex flex-col gap-3 rounded-lg border border-primary/20 bg-primary/5 p-4 text-sm sm:flex-row sm:items-center sm:justify-between">
            <p>
              <span className="font-medium">Welcome back.</span>{' '}
              <span className="text-muted-foreground">
                We kept your answers from {DAY_FORMAT.format(new Date(draft.updatedAt))}. Add your
                documents and sign again before you submit.
              </span>
            </p>
            <Button type="button" variant="ghost" size="sm" onClick={onStartOver}>
              Start over
            </Button>
          </div>
        ) : null}

        {/* Stepper */}
        <nav aria-label="Application progress">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <p className="text-sm text-muted-foreground">
              Step {step + 1} of {STEPS.length}
              <span className="font-medium text-foreground"> · {STEPS[step]}</span>
            </p>
            <p
              className={cn(
                'flex items-center gap-1.5 text-xs text-muted-foreground',
                saveState === 'failed' && 'text-destructive',
              )}
              aria-live="polite"
            >
              {saveState === 'saving' ? (
                <>
                  <Loader2 className="size-3 animate-spin" /> Saving…
                </>
              ) : saveState === 'saved' && savedAt ? (
                <>
                  <CheckCircle2 className="size-3 text-emerald-600 dark:text-emerald-400" />
                  Saved {TIME_FORMAT.format(new Date(savedAt))}
                </>
              ) : saveState === 'failed' ? (
                'Not saved. We’ll try again as you type.'
              ) : (
                'Your answers save as you go'
              )}
            </p>
          </div>
          <ol className="mt-3 grid grid-cols-5 gap-1.5 sm:gap-3">
            {STEPS.map((label, index) => {
              const done = index < step;
              const current = index === step;
              const reachable = index <= furthest && !current;

              return (
                <li key={label}>
                  <button
                    type="button"
                    disabled={!reachable}
                    onClick={() => goTo(index)}
                    aria-current={current ? 'step' : undefined}
                    aria-label={`Step ${index + 1}: ${label}${done ? ' (completed)' : ''}`}
                    className={cn(
                      'group flex w-full flex-col gap-2 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
                      reachable ? 'cursor-pointer' : 'cursor-default',
                    )}
                  >
                    <span
                      className={cn(
                        'h-1.5 w-full rounded-full transition-colors',
                        done || current ? 'bg-primary' : 'bg-muted',
                      )}
                    />
                    <span className="flex items-center gap-1.5">
                      <span
                        className={cn(
                          'flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold',
                          current && 'bg-primary text-primary-foreground',
                          done && 'bg-primary/15 text-primary',
                          !current && !done && 'bg-muted text-muted-foreground',
                        )}
                      >
                        {done ? <Check className="size-3" /> : index + 1}
                      </span>
                      <span
                        className={cn(
                          'hidden text-xs leading-tight sm:block',
                          current ? 'font-medium text-foreground' : 'text-muted-foreground',
                          reachable && 'group-hover:text-foreground',
                        )}
                      >
                        {label}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        <div className="mt-8 border-t pt-8">
          <form onSubmit={onSubmit} noValidate>
            {step === 0 && (
              <div className="space-y-6">
                <div className="space-y-1">
                  <h2
                    className="text-xl font-semibold tracking-tight outline-none sm:text-2xl"
                    tabIndex={-1}
                    data-step-heading
                  >
                    What do you need?
                  </h2>
                  <p className="text-muted-foreground">
                    Choose your loan type and how much you would like to borrow.
                  </p>
                </div>

                <Controller
                  control={control}
                  name="loanType"
                  render={({ field }) => (
                    <RadioGroup
                      value={field.value}
                      onValueChange={field.onChange}
                      aria-label="Loan type"
                      className={cn(
                        'grid gap-3',
                        products.length > 2 ? 'sm:grid-cols-3' : 'sm:grid-cols-2',
                      )}
                    >
                      {products.map((product) => (
                        <label
                          key={product.type}
                          className={cn(
                            'flex cursor-pointer flex-col rounded-xl border p-4 transition-colors',
                            field.value === product.type
                              ? 'border-primary bg-primary/5 ring-1 ring-primary/20'
                              : 'hover:border-muted-foreground/40',
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium">{product.title}</span>
                            <RadioGroupItem value={product.type} />
                          </div>
                          <span className="mt-1 text-xs text-muted-foreground">{product.note}</span>
                        </label>
                      ))}
                    </RadioGroup>
                  )}
                />

                <div className="grid gap-5 sm:grid-cols-2">
                  <FormField
                    label="Amount needed (N$)"
                    htmlFor="amount"
                    error={errors.amount?.message}
                  >
                    <Input
                      id="amount"
                      type="number"
                      inputMode="numeric"
                      min={500}
                      step={500}
                      {...register('amount', { valueAsNumber: true })}
                    />
                  </FormField>
                  <FormField
                    label="Repayment term"
                    htmlFor="termMonths"
                    error={errors.termMonths?.message}
                    description={isPayday ? 'Payday loans are repaid in one month.' : undefined}
                  >
                    <Controller
                      control={control}
                      name="termMonths"
                      render={({ field }) => (
                        <Select
                          value={String(field.value)}
                          onValueChange={(value) => field.onChange(Number(value))}
                          disabled={isPayday}
                        >
                          <SelectTrigger id="termMonths" className="w-full">
                            <SelectValue placeholder="Select term">
                              {(value: string | null) =>
                                value ? `${value} month${value === '1' ? '' : 's'}` : 'Select term'
                              }
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            {(isPayday ? [1] : [1, 2, 3, 4, 5]).map((month) => (
                              <SelectItem key={month} value={String(month)}>
                                {month} month{month > 1 ? 's' : ''}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    />
                  </FormField>
                </div>

                <div className="grid gap-5 sm:grid-cols-2">
                  <FormField
                    label="What is it for?"
                    htmlFor="purposeCategory"
                    optional
                    error={errors.purposeCategory?.message}
                  >
                    <Controller
                      control={control}
                      name="purposeCategory"
                      render={({ field }) => (
                        <Select value={field.value || undefined} onValueChange={field.onChange}>
                          <SelectTrigger id="purposeCategory" className="w-full">
                            <SelectValue placeholder="Select" />
                          </SelectTrigger>
                          <SelectContent>
                            {Object.entries(LOAN_PURPOSE_LABELS).map(([value, label]) => (
                              <SelectItem key={value} value={value}>
                                {label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    />
                  </FormField>
                  <FormField
                    label="Tell us more"
                    htmlFor="purpose"
                    optional
                    error={errors.purpose?.message}
                  >
                    <Input
                      id="purpose"
                      placeholder="e.g. medical bill, school fees, stock"
                      {...register('purpose')}
                    />
                  </FormField>
                </div>

                {estimate && (
                  <div className="rounded-xl bg-muted p-5 text-sm">
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">Estimated total to repay</span>
                      <span className="text-xl font-semibold tabular-nums">
                        {formatNad(estimate.totalCents)}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      {formatNad(estimate.instalmentCents)} per month over {watchedTerm} month
                      {watchedTerm > 1 ? 's' : ''}
                    </div>
                  </div>
                )}

                {isCollateral && (
                  <div className="space-y-5 rounded-xl border p-5">
                    <div className="space-y-1">
                      <h3 className="text-base font-semibold">Collateral</h3>
                      <p className="text-sm text-muted-foreground">
                        Tell us about the asset you are putting up as security, and add clear photos
                        of it.
                      </p>
                    </div>
                    <div className="grid gap-5 sm:grid-cols-2">
                      <FormField
                        label="Item / asset"
                        htmlFor="collateral.item"
                        error={errors.collateral?.item?.message}
                        description="e.g. Toyota Corolla 2015, laptop, generator"
                      >
                        <Input id="collateral.item" {...register('collateral.item')} />
                      </FormField>
                      <FormField
                        label="Identification"
                        htmlFor="collateral.identifier"
                        error={errors.collateral?.identifier?.message}
                        description="Serial no., car registration, VIN, etc."
                      >
                        <Input id="collateral.identifier" {...register('collateral.identifier')} />
                      </FormField>
                      <FormField
                        label="Condition"
                        htmlFor="collateral.condition"
                        error={errors.collateral?.condition?.message}
                        description="e.g. Good, Fair, as new"
                      >
                        <Input id="collateral.condition" {...register('collateral.condition')} />
                      </FormField>
                      <FormField
                        label="Estimated value (N$)"
                        htmlFor="collateral.estimatedValue"
                        optional
                        error={errors.collateral?.estimatedValue?.message}
                      >
                        <Input
                          id="collateral.estimatedValue"
                          type="number"
                          inputMode="numeric"
                          min={0}
                          {...register('collateral.estimatedValue', { valueAsNumber: true })}
                        />
                      </FormField>
                      <FormField
                        label="Brief description"
                        htmlFor="collateral.description"
                        error={errors.collateral?.description?.message}
                        className="sm:col-span-2"
                      >
                        <Input
                          id="collateral.description"
                          placeholder="Colour, make/model, condition notes, accessories…"
                          {...register('collateral.description')}
                        />
                      </FormField>
                    </div>
                    <FormField label="Photos of the collateral" error={photoError ?? undefined}>
                      <PhotoUpload
                        value={collateralPhotos}
                        onChange={(files) => {
                          setCollateralPhotos(files);

                          if (files.length > 0) setPhotoError(null);
                        }}
                      />
                    </FormField>
                  </div>
                )}
              </div>
            )}

            {step === 1 && (
              <div className="space-y-6">
                <div className="space-y-1">
                  <h2
                    className="text-xl font-semibold tracking-tight outline-none sm:text-2xl"
                    tabIndex={-1}
                    data-step-heading
                  >
                    Personal details
                  </h2>
                  <p className="text-muted-foreground">
                    Exactly as they appear on your Namibian ID or passport.
                  </p>
                </div>
                <div className="grid gap-5 sm:grid-cols-2">
                  <FormField
                    label="First name"
                    htmlFor="firstName"
                    error={errors.firstName?.message}
                  >
                    <Input id="firstName" autoComplete="given-name" {...register('firstName')} />
                  </FormField>
                  <FormField label="Surname" htmlFor="lastName" error={errors.lastName?.message}>
                    <Input id="lastName" autoComplete="family-name" {...register('lastName')} />
                  </FormField>
                  <FormField
                    label="ID / Passport number"
                    htmlFor="idNumber"
                    error={errors.idNumber?.message}
                    description="Namibian 11-digit ID or your passport number"
                  >
                    <Input
                      id="idNumber"
                      autoComplete="off"
                      {...register('idNumber', {
                        onChange: (event: React.ChangeEvent<HTMLInputElement>) =>
                          prefillDateOfBirth(event.target.value),
                      })}
                    />
                  </FormField>
                  <FormField
                    label="Date of birth"
                    htmlFor="dateOfBirth"
                    error={errors.dateOfBirth?.message}
                    description={
                      dobFromId
                        ? 'Filled in from your ID number — please check it is right.'
                        : 'A Namibian ID number fills this in for you.'
                    }
                  >
                    <Controller
                      control={control}
                      name="dateOfBirth"
                      render={({ field, fieldState }) => (
                        <DateOfBirthField
                          id="dateOfBirth"
                          value={field.value}
                          onChange={(value) => {
                            setDobFromId(false);
                            field.onChange(value);
                          }}
                          onBlur={field.onBlur}
                          invalid={Boolean(fieldState.error)}
                        />
                      )}
                    />
                  </FormField>
                  <FormField
                    label="Phone"
                    htmlFor="phone"
                    error={errors.phone?.message}
                    description="e.g. 081 123 4567"
                  >
                    <Input
                      id="phone"
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      {...register('phone')}
                    />
                  </FormField>
                  <FormField
                    label="Email"
                    htmlFor="email"
                    error={errors.email?.message}
                    description={emailLocked ? 'The email you sign in with.' : undefined}
                  >
                    <Input
                      id="email"
                      type="email"
                      inputMode="email"
                      autoComplete="email"
                      readOnly={emailLocked}
                      aria-readonly={emailLocked}
                      className={cn(emailLocked && 'bg-muted text-muted-foreground')}
                      {...register('email')}
                    />
                  </FormField>
                  <FormField label="Gender" htmlFor="gender" optional>
                    <Controller
                      control={control}
                      name="gender"
                      render={({ field }) => (
                        <Select value={field.value || undefined} onValueChange={field.onChange}>
                          <SelectTrigger id="gender" className="w-full">
                            <SelectValue placeholder="Select" />
                          </SelectTrigger>
                          <SelectContent>
                            {GENDER_OPTIONS.map((option) => (
                              <SelectItem key={option} value={option}>
                                {option}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    />
                  </FormField>
                  <FormField label="Marital status" htmlFor="maritalStatus" optional>
                    <Controller
                      control={control}
                      name="maritalStatus"
                      render={({ field }) => (
                        <Select value={field.value || undefined} onValueChange={field.onChange}>
                          <SelectTrigger id="maritalStatus" className="w-full">
                            <SelectValue placeholder="Select" />
                          </SelectTrigger>
                          <SelectContent>
                            {MARITAL_STATUS_OPTIONS.map((option) => (
                              <SelectItem key={option} value={option}>
                                {option}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    />
                  </FormField>
                </div>

                <div className="space-y-1 border-t pt-6">
                  <h3 className="text-base font-semibold">Where you live</h3>
                  <p className="text-sm text-muted-foreground">Your current home address.</p>
                </div>
                <div className="grid gap-5 sm:grid-cols-2">
                  <FormField
                    label="Street address"
                    htmlFor="address.street"
                    error={errors.address?.street?.message}
                    className="sm:col-span-2"
                  >
                    <Input
                      id="address.street"
                      autoComplete="street-address"
                      placeholder="e.g. 12 Acacia Street"
                      {...register('address.street')}
                    />
                  </FormField>
                  <FormField label="Suburb" htmlFor="address.suburb" optional>
                    <Input id="address.suburb" {...register('address.suburb')} />
                  </FormField>
                  <FormField
                    label="City / town"
                    htmlFor="address.city"
                    error={errors.address?.city?.message}
                  >
                    <Input id="address.city" {...register('address.city')} />
                  </FormField>
                  <FormField label="Region" htmlFor="address.region" optional>
                    <Controller
                      control={control}
                      name="address.region"
                      render={({ field }) => (
                        <Select value={field.value || undefined} onValueChange={field.onChange}>
                          <SelectTrigger id="address.region" className="w-full">
                            <SelectValue placeholder="Select region" />
                          </SelectTrigger>
                          <SelectContent>
                            {NAMIBIAN_REGIONS.map((region) => (
                              <SelectItem key={region} value={region}>
                                {region}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    />
                  </FormField>
                  <FormField
                    label="Country"
                    htmlFor="address.country"
                    error={errors.address?.country?.message}
                  >
                    <Input id="address.country" {...register('address.country')} />
                  </FormField>
                </div>

                <div className="space-y-3 border-t pt-4">
                  <Controller
                    control={control}
                    name="postalSameAsResidential"
                    render={({ field }) => (
                      <label className="flex items-center gap-3 text-sm">
                        <Checkbox
                          checked={field.value ?? false}
                          onCheckedChange={(checked) => {
                            field.onChange(checked === true);

                            // Drop any entered postal address so it can't linger
                            // as a hidden, half-filled (and failing) value.
                            if (checked === true) setValue('postalAddress', undefined);
                          }}
                        />
                        <span>My postal address is the same as my residential address</span>
                      </label>
                    )}
                  />
                  {!postalSameAsResidential && (
                    <div className="grid gap-5 sm:grid-cols-2">
                      <FormField
                        label="Postal street / PO Box"
                        htmlFor="postalAddress.street"
                        error={errors.postalAddress?.street?.message}
                        className="sm:col-span-2"
                      >
                        <Input
                          id="postalAddress.street"
                          placeholder="e.g. PO Box 123"
                          {...register('postalAddress.street')}
                        />
                      </FormField>
                      <FormField label="Suburb" htmlFor="postalAddress.suburb" optional>
                        <Input id="postalAddress.suburb" {...register('postalAddress.suburb')} />
                      </FormField>
                      <FormField
                        label="City / town"
                        htmlFor="postalAddress.city"
                        error={errors.postalAddress?.city?.message}
                      >
                        <Input id="postalAddress.city" {...register('postalAddress.city')} />
                      </FormField>
                      <FormField label="Region" htmlFor="postalAddress.region" optional>
                        <Controller
                          control={control}
                          name="postalAddress.region"
                          render={({ field }) => (
                            <Select value={field.value || undefined} onValueChange={field.onChange}>
                              <SelectTrigger id="postalAddress.region" className="w-full">
                                <SelectValue placeholder="Select region" />
                              </SelectTrigger>
                              <SelectContent>
                                {NAMIBIAN_REGIONS.map((region) => (
                                  <SelectItem key={region} value={region}>
                                    {region}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          )}
                        />
                      </FormField>
                      <FormField
                        label="Country"
                        htmlFor="postalAddress.country"
                        error={errors.postalAddress?.country?.message}
                      >
                        <Input id="postalAddress.country" {...register('postalAddress.country')} />
                      </FormField>
                    </div>
                  )}
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-6">
                <div className="space-y-1">
                  <h2
                    className="text-xl font-semibold tracking-tight outline-none sm:text-2xl"
                    tabIndex={-1}
                    data-step-heading
                  >
                    Employment &amp; bank
                  </h2>
                  <p className="text-muted-foreground">
                    We use this to assess affordability — you always keep at least 50% of your
                    income.
                  </p>
                </div>
                <div className="grid gap-5 sm:grid-cols-2">
                  <FormField
                    label="Employment type"
                    htmlFor="employmentType"
                    error={errors.employmentType?.message}
                  >
                    <Controller
                      control={control}
                      name="employmentType"
                      render={({ field }) => (
                        <Select value={field.value} onValueChange={field.onChange}>
                          <SelectTrigger id="employmentType" className="w-full">
                            <SelectValue placeholder="Select" />
                          </SelectTrigger>
                          <SelectContent>
                            {EMPLOYMENT_TYPE_OPTIONS.map((option) => (
                              <SelectItem key={option.value} value={option.value}>
                                {option.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    />
                  </FormField>
                  <FormField
                    label="Monthly income (N$)"
                    htmlFor="monthlyIncome"
                    error={errors.monthlyIncome?.message}
                  >
                    <Input
                      id="monthlyIncome"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      step={100}
                      {...register('monthlyIncome', { valueAsNumber: true })}
                    />
                  </FormField>
                  <FormField label="Employer" htmlFor="employer" error={errors.employer?.message}>
                    <Input id="employer" {...register('employer')} />
                  </FormField>
                  <FormField
                    label="Occupation"
                    htmlFor="occupation"
                    error={errors.occupation?.message}
                  >
                    <Input id="occupation" {...register('occupation')} />
                  </FormField>
                  <FormField label="Employer telephone" htmlFor="employerPhone" optional>
                    <Input
                      id="employerPhone"
                      type="tel"
                      inputMode="tel"
                      {...register('employerPhone')}
                    />
                  </FormField>
                  <FormField label="Payslip / employee no." htmlFor="employeeNo" optional>
                    <Input id="employeeNo" {...register('employeeNo')} />
                  </FormField>
                  <FormField
                    label="Employer address"
                    htmlFor="employerAddress"
                    optional
                    className="sm:col-span-2"
                  >
                    <Input id="employerAddress" {...register('employerAddress')} />
                  </FormField>
                </div>

                <div className="space-y-1 pt-2">
                  <h3 className="text-base font-semibold">Bank account</h3>
                  <p className="text-sm text-muted-foreground">
                    Where we will pay out and collect.
                  </p>
                </div>
                <div className="grid gap-5 sm:grid-cols-2">
                  <FormField
                    label="Bank name"
                    htmlFor="bankAccount.bankName"
                    error={errors.bankAccount?.bankName?.message}
                  >
                    <Input id="bankAccount.bankName" {...register('bankAccount.bankName')} />
                  </FormField>
                  <FormField
                    label="Account holder name"
                    htmlFor="bankAccount.accountHolderName"
                    error={errors.bankAccount?.accountHolderName?.message}
                  >
                    <Input
                      id="bankAccount.accountHolderName"
                      {...register('bankAccount.accountHolderName')}
                    />
                  </FormField>
                  <FormField
                    label="Account number"
                    htmlFor="bankAccount.accountNumber"
                    error={errors.bankAccount?.accountNumber?.message}
                  >
                    <Input
                      id="bankAccount.accountNumber"
                      inputMode="numeric"
                      {...register('bankAccount.accountNumber')}
                    />
                  </FormField>
                  <FormField
                    label="Account type"
                    htmlFor="bankAccount.accountType"
                    error={errors.bankAccount?.accountType?.message}
                  >
                    <Controller
                      control={control}
                      name="bankAccount.accountType"
                      render={({ field }) => (
                        <Select value={field.value} onValueChange={field.onChange}>
                          <SelectTrigger id="bankAccount.accountType" className="w-full">
                            <SelectValue placeholder="Select" />
                          </SelectTrigger>
                          <SelectContent>
                            {BANK_ACCOUNT_TYPES.map((type) => (
                              <SelectItem key={type} value={type}>
                                {type}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    />
                  </FormField>
                  <FormField label="Branch name" htmlFor="bankAccount.branchName" optional>
                    <Input id="bankAccount.branchName" {...register('bankAccount.branchName')} />
                  </FormField>
                  <FormField label="Branch code" htmlFor="bankAccount.branchCode" optional>
                    <Input id="bankAccount.branchCode" {...register('bankAccount.branchCode')} />
                  </FormField>
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-6">
                <div className="space-y-1">
                  <h2
                    className="text-xl font-semibold tracking-tight outline-none sm:text-2xl"
                    tabIndex={-1}
                    data-step-heading
                  >
                    References &amp; documents
                  </h2>
                  <p className="text-muted-foreground">
                    Give us one person we may contact about you, then attach your documents. A photo
                    taken with your phone is fine.
                  </p>
                </div>

                <div className="space-y-4">
                  <h3 className="text-base font-semibold">Someone we may contact</h3>
                  {fields.map((fieldItem, index) => (
                    <div key={fieldItem.id} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
                      <FormField
                        label={index === 0 ? 'Full name' : `Reference ${index + 1} full name`}
                        htmlFor={`ref-name-${index}`}
                        error={errors.references?.[index]?.name?.message}
                      >
                        <Input id={`ref-name-${index}`} {...register(`references.${index}.name`)} />
                      </FormField>
                      <FormField
                        label="Their phone number"
                        htmlFor={`ref-phone-${index}`}
                        error={errors.references?.[index]?.phone?.message}
                      >
                        <Input
                          id={`ref-phone-${index}`}
                          type="tel"
                          inputMode="tel"
                          {...register(`references.${index}.phone`)}
                        />
                      </FormField>
                      <div className="flex items-end pb-0.5">
                        {fields.length > 1 && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={`Remove reference ${index + 1}`}
                            onClick={() => remove(index)}
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                  {fields.length < 4 && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => append({ name: '', phone: '' })}
                    >
                      <Plus className="size-4" /> Add another reference
                    </Button>
                  )}
                  {typeof errors.references?.message === 'string' && (
                    <p className="text-xs text-destructive" data-field-error>
                      {errors.references.message}
                    </p>
                  )}
                </div>

                <div className="space-y-3">
                  <div className="space-y-1">
                    <h3 className="text-base font-semibold">Supporting documents</h3>
                    <p className="text-sm text-muted-foreground">
                      PDF, JPG or PNG — add several files if a document comes in parts (e.g. one
                      statement per month, or the front and back of your ID). Your ID document is
                      required.{' '}
                      {isCollateral
                        ? 'For collateral loans, payslip and bank statement are optional.'
                        : 'A latest payslip and 3-month bank statement are also required.'}
                    </p>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    {DOCUMENT_SLOTS.map((slot) => (
                      <FormField
                        key={slot.kind}
                        label={slot.label}
                        optional={!slotRequired(slot)}
                        error={docErrors[slot.kind]}
                      >
                        <FileUpload
                          value={docs[slot.kind] ?? []}
                          max={MAX_FILES_PER_DOCUMENT_SLOT}
                          onChange={(files) => {
                            setDocs((current) => ({ ...current, [slot.kind]: files }));
                            setDocErrors((current) => ({ ...current, [slot.kind]: undefined }));
                          }}
                        />
                      </FormField>
                    ))}
                  </div>
                </div>

                <Controller
                  control={control}
                  name="consent"
                  render={({ field }) => (
                    <label className="flex items-start gap-3 rounded-xl border p-4 text-sm">
                      <Checkbox
                        checked={field.value ?? false}
                        onCheckedChange={(checked) => field.onChange(checked === true)}
                        className="mt-0.5"
                      />
                      <span className="text-muted-foreground">
                        I confirm the information provided is accurate and I agree to an
                        affordability assessment and credit check in line with NAMFISA requirements.
                      </span>
                    </label>
                  )}
                />
                {errors.consent?.message && (
                  <p className="-mt-3 text-xs text-destructive" data-field-error>
                    {errors.consent.message}
                  </p>
                )}
              </div>
            )}

            {step === 4 && (
              <div className="space-y-6">
                <div className="space-y-1">
                  <h2
                    className="text-xl font-semibold tracking-tight outline-none sm:text-2xl"
                    tabIndex={-1}
                    data-step-heading
                  >
                    Review &amp; sign
                  </h2>
                  <p className="text-muted-foreground">
                    Check your details, read the Terms &amp; Conditions, then sign to complete your
                    application.
                  </p>
                </div>

                <dl className="grid gap-x-6 gap-y-3 rounded-xl bg-muted p-5 text-sm sm:grid-cols-2">
                  {[
                    {
                      label: 'Loan',
                      value: `${formatNad(toCents(watchedAmount))} over ${watchedTerm} month${
                        watchedTerm > 1 ? 's' : ''
                      }`,
                      step: 0,
                    },
                    {
                      label: 'Estimated total to repay',
                      value: estimate ? formatNad(estimate.totalCents) : '—',
                      step: 0,
                    },
                    {
                      label: 'Applicant',
                      value: `${getValues('firstName')} ${getValues('lastName')}`.trim() || '—',
                      step: 1,
                    },
                    { label: 'Phone', value: getValues('phone') || '—', step: 1 },
                    { label: 'Employer', value: getValues('employer') || '—', step: 2 },
                    {
                      label: 'Paid into',
                      value:
                        [getValues('bankAccount.bankName'), getValues('bankAccount.accountNumber')]
                          .filter(Boolean)
                          .join(' · ') || '—',
                      step: 2,
                    },
                  ].map((row) => (
                    <div key={row.label} className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <dt className="text-xs text-muted-foreground">{row.label}</dt>
                        <dd className="truncate font-medium">{row.value}</dd>
                      </div>
                      <button
                        type="button"
                        onClick={() => goTo(row.step)}
                        className="shrink-0 text-xs font-medium text-primary hover:underline"
                      >
                        Edit
                      </button>
                    </div>
                  ))}
                </dl>

                <div className="max-h-80 overflow-y-auto rounded-xl border bg-muted/20 p-6">
                  <TermsContent />
                </div>

                <Controller
                  control={control}
                  name="tcAccepted"
                  render={({ field }) => (
                    <label className="flex items-start gap-3 rounded-xl border p-4 text-sm">
                      <Checkbox
                        checked={field.value ?? false}
                        onCheckedChange={(checked) => field.onChange(checked === true)}
                        className="mt-0.5"
                      />
                      <span className="text-muted-foreground">
                        I have read, understood and agree to the Terms &amp; Conditions above
                        (version {TERMS_VERSION}).
                      </span>
                    </label>
                  )}
                />
                {errors.tcAccepted?.message && (
                  <p className="-mt-3 text-xs text-destructive" data-field-error>
                    {errors.tcAccepted.message}
                  </p>
                )}

                <div className="space-y-2">
                  <div className="text-sm font-medium">Your signature</div>
                  <Controller
                    control={control}
                    name="signature.dataUrl"
                    render={({ field }) => (
                      <SignaturePad
                        value={field.value ?? null}
                        onChange={(dataUrl) => field.onChange(dataUrl ?? '')}
                      />
                    )}
                  />
                  {errors.signature?.dataUrl?.message && (
                    <p className="text-xs text-destructive" data-field-error>
                      {errors.signature.dataUrl.message}
                    </p>
                  )}
                </div>

                <div className="space-y-2">
                  <div className="text-sm font-medium">Your initials</div>
                  <p className="text-xs text-muted-foreground">
                    Every page of your loan agreement except the signature page is initialled. We
                    print these initials on those pages for you.
                  </p>
                  <Controller
                    control={control}
                    name="initials.dataUrl"
                    render={({ field }) => (
                      <SignaturePad
                        variant="initials"
                        value={field.value ?? null}
                        onChange={(dataUrl) => field.onChange(dataUrl ?? '')}
                      />
                    )}
                  />
                  {errors.initials?.dataUrl?.message && (
                    <p className="text-xs text-destructive" data-field-error>
                      {errors.initials.dataUrl.message}
                    </p>
                  )}
                </div>
              </div>
            )}

            <div className="mt-10 flex items-center justify-between gap-3 border-t pt-6">
              <Button type="button" variant="ghost" onClick={back} disabled={step === 0}>
                <ChevronLeft /> Back
              </Button>
              {/* Distinct keys: if React reused one <button> for both, it would
                  turn into type="submit" while the click that pressed Continue is
                  still being handled, and the browser would submit the form. */}
              {step < STEPS.length - 1 ? (
                <Button key="continue" type="button" onClick={next}>
                  <span className="sm:hidden">Continue</span>
                  <span className="hidden sm:inline">Continue to {STEPS[step + 1]}</span>
                  <ChevronRight />
                </Button>
              ) : (
                <Button key="submit" type="submit" disabled={isSubmitting}>
                  {isSubmitting ? <Loader2 className="animate-spin" /> : null}
                  Submit application
                </Button>
              )}
            </div>
          </form>
        </div>
      </CardContent>
    </Card>
  );
};
