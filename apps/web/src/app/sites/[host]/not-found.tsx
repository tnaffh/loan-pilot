import Link from 'next/link';

const NotFound = () => (
  <main className="flex min-h-[60svh] flex-1 flex-col items-center justify-center px-6 py-20 text-center">
    <p className="text-sm font-semibold uppercase tracking-[0.16em] text-muted-foreground">404</p>
    <h1 className="mt-3 text-3xl">Page not found</h1>
    <p className="mt-3 max-w-sm text-muted-foreground">
      There is nothing at this address. Check the link, or go back to the home page.
    </p>
    <Link href="/" className="mt-6 text-sm font-semibold text-primary hover:underline">
      Back to home
    </Link>
  </main>
);

export default NotFound;
