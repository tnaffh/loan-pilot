/** Shown in place of a lender's site while their account is suspended. */
export const Unavailable = ({ name }: { name: string }) => (
  <main className="flex min-h-svh flex-col items-center justify-center bg-white px-6 text-center text-[#16191c]">
    <h1 className="font-sans text-2xl font-semibold tracking-normal">{name}</h1>
    <p className="mt-3 max-w-sm text-[#5b6072]">
      This site is temporarily unavailable. Please check back later, or contact the lender directly.
    </p>
  </main>
);
