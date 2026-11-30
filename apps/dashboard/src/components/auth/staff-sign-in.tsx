'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import { type LoginInput, loginSchema } from '@loan-pilot/domain';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { FormField } from '@/components/form-field';
import { GoogleIcon } from '@/components/auth/google-icon';
import { ApiError, googleSignInUrl } from '@/lib/api';

/** Staff and platform sign-in: email + password, or Google for invited accounts. */
export const StaffSignIn = ({
  google,
  tenant,
  onSubmit,
}: {
  /** Whether Google sign-in is configured on this deployment. */
  google: boolean;
  tenant?: string | null;
  onSubmit: (input: LoginInput) => Promise<void>;
}) => {
  const [showPassword, setShowPassword] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const submit = handleSubmit(async (values) => {
    setFailure(null);

    try {
      await onSubmit(values);
    } catch (caught) {
      setFailure(caught instanceof ApiError ? caught.message : 'Could not sign in');
    }
  });

  return (
    <div className="space-y-5">
      {google ? (
        <>
          <Button
            type="button"
            variant="outline"
            className="h-10 w-full"
            onClick={() => {
              window.location.href = googleSignInUrl(tenant);
            }}
          >
            <GoogleIcon className="size-4" />
            Continue with Google
          </Button>
          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            <span className="h-px flex-1 bg-border" />
            or use your password
            <span className="h-px flex-1 bg-border" />
          </div>
        </>
      ) : null}

      <form onSubmit={submit} className="space-y-4" noValidate>
        {failure ? (
          <p
            role="alert"
            className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
          >
            {failure}
          </p>
        ) : null}
        <FormField label="Work email" htmlFor="email" error={errors.email?.message}>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            placeholder="you@company.com"
            {...register('email')}
          />
        </FormField>
        <FormField
          label={
            <span className="flex w-full items-center justify-between">
              Password
              <Link
                href="/forgot-password"
                className="text-xs font-normal text-muted-foreground hover:text-foreground hover:underline"
              >
                Forgot password?
              </Link>
            </span>
          }
          htmlFor="password"
          error={errors.password?.message}
        >
          <div className="relative">
            <Input
              id="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              className="pr-10"
              {...register('password')}
            />
            <button
              type="button"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-muted-foreground hover:text-foreground"
              onClick={() => setShowPassword((shown) => !shown)}
            >
              {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
        </FormField>
        <Button type="submit" className="h-10 w-full" disabled={isSubmitting}>
          {isSubmitting ? <Loader2 className="animate-spin" /> : null}
          Sign in
        </Button>
      </form>
    </div>
  );
};
