import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { AuthGuard } from '@nestjs/passport';
import type { Request, Response } from 'express';
import { firstValueFrom, isObservable } from 'rxjs';

/** What rides through Google and back in the OAuth `state` parameter. */
export interface OAuthState {
  /** Slug of the lender whose sign-in page started the flow, when there was one. */
  tenant: string | null;
}

const STATE_TTL = '10m';

/**
 * Wraps the Passport 'google' guard. It degrades gracefully when Google isn't
 * configured (no GOOGLE_CLIENT_ID) — the strategy isn't registered then, so we
 * redirect to the login page instead of 500-ing — and it carries the lender the
 * user is signing in to through the round trip as a signed, short-lived
 * `state`, so the callback knows which lender's clients to look among and a
 * forged callback cannot choose one.
 */
@Injectable()
export class GoogleAuthGuard extends AuthGuard('google') implements CanActivate {
  constructor(
    private readonly config: ConfigService,
    private readonly jwt: JwtService,
  ) {
    super();
  }

  override async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();
    const dashboard = (this.config.get<string>('DASHBOARD_URL') ?? 'http://localhost:3001').replace(
      /\/+$/,
      '',
    );

    if (!this.config.get<string>('GOOGLE_CLIENT_ID')) {
      res.redirect(`${dashboard}/login?error=google_disabled`);

      return false;
    }

    // The return leg carries `code` (or `error` when the user declined).
    const returning = typeof req.query.code === 'string' || typeof req.query.error === 'string';
    const state = returning ? this.readState(req) : null;
    const failed = (): false => {
      const tenant = state?.tenant ? `&tenant=${encodeURIComponent(state.tenant)}` : '';

      res.redirect(`${dashboard}/login?error=oauth${tenant}`);

      return false;
    };

    // Refuse a callback whose state we did not sign before spending a code on it.
    if (returning && !state) {
      return failed();
    }

    try {
      const outcome = super.canActivate(context);

      return isObservable(outcome) ? await firstValueFrom(outcome) : await outcome;
    } catch (error) {
      // A declined consent screen or a rejected code is the user's to retry on
      // the sign-in page, not a raw 401 from the API.
      if (returning) {
        return failed();
      }

      throw error;
    }
  }

  /** Passed to passport-oauth2's authenticate(); only used on the outbound leg. */
  override getAuthenticateOptions(context: ExecutionContext): { state: string } {
    const req = context.switchToHttp().getRequest<Request>();
    const tenant = typeof req.query.tenant === 'string' ? req.query.tenant.toLowerCase() : null;
    const state: OAuthState = {
      tenant: tenant && /^[a-z0-9-]{1,40}$/.test(tenant) ? tenant : null,
    };

    return { state: this.jwt.sign(state, { expiresIn: STATE_TTL }) };
  }

  /** Read the state Google echoed back; null when missing, forged or expired. */
  readState(req: Request): OAuthState | null {
    const raw = typeof req.query.state === 'string' ? req.query.state : null;

    if (!raw) {
      return null;
    }

    try {
      const payload = this.jwt.verify<OAuthState>(raw);

      return { tenant: typeof payload.tenant === 'string' ? payload.tenant : null };
    } catch {
      return null;
    }
  }
}
