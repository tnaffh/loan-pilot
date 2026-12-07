'use client';

const NEXT_STORAGE_KEY = 'lp_next';

/**
 * Only same-site paths are honoured: `/apply?type=payday` yes, `//evil.example`
 * or `https://…` no, so a link to the sign-in page cannot bounce someone off-site.
 */
const safePath = (value: string | null): string | null =>
  value && value.startsWith('/') && !value.startsWith('//') && !value.includes('\\') ? value : null;

/** Remember where to go after signing in (survives the Google round trip). */
export const rememberNext = (value: string | null): void => {
  const path = safePath(value);

  if (path) {
    window.sessionStorage.setItem(NEXT_STORAGE_KEY, path);
  }
};

/** The remembered destination, once; `/` when there is none. */
export const consumeNext = (): string => {
  const path = safePath(window.sessionStorage.getItem(NEXT_STORAGE_KEY));

  window.sessionStorage.removeItem(NEXT_STORAGE_KEY);

  return path ?? '/';
};
