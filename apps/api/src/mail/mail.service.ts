import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Resend } from 'resend';

const BRAND_NAVY = '#25397a';
const BRAND_LIME = '#d7df21';

/** How an agreement copy is framed: the original signed copy, or a replacement after an edit. */
export interface AgreementMailOptions {
  updated?: boolean;
}

/**
 * Transactional email via Resend (HTTP API — no SMTP egress concerns on Cloud
 * Run). When `RESEND_API_KEY` is unset, emails are logged instead of sent so
 * local development works without credentials; callers also surface the link
 * directly, so provisioning never hard-blocks on email delivery.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly from: string;
  private readonly client: Resend | null;

  constructor(config: ConfigService) {
    const apiKey = config.get<string>('RESEND_API_KEY');

    this.from = config.get<string>('MAIL_FROM') ?? 'LoanPilot <onboarding@resend.dev>';
    this.client = apiKey ? new Resend(apiKey) : null;
  }

  async sendInvite(email: string, name: string, acceptUrl: string): Promise<void> {
    await this.send(
      email,
      'You have been invited to LoanPilot',
      this.template({
        heading: `Welcome, ${name}`,
        body: 'An administrator has invited you to LoanPilot. Set your password to activate your account.',
        cta: 'Accept invitation',
        url: acceptUrl,
        note: 'This invitation expires in 7 days.',
      }),
    );
  }

  /** A borrower's one-time sign-in code for their lender's client portal. */
  async sendSignInCode(email: string, lenderName: string, code: string): Promise<void> {
    if (!this.client) {
      // Development has no mail key: the code is how a developer signs in.
      this.logger.log(`Sign-in code for ${email}: ${code}`);
    }

    await this.send(
      email,
      `${code} is your ${lenderName} sign-in code`,
      this.codeTemplate(lenderName, code),
    );
  }

  /**
   * A code sent to the contact already on file for an account, when someone
   * signing up says they are that person. Worded so the real owner who did not
   * ask for it knows to ignore it.
   */
  async sendClaimCode(email: string, lenderName: string, code: string): Promise<void> {
    if (!this.client) {
      this.logger.log(`Account confirmation code for ${email}: ${code}`);
    }

    await this.send(
      email,
      `${code} is your code to confirm it's you`,
      this.codeTemplate(lenderName, code, {
        heading: 'Confirm it’s you',
        body: `Someone signing in to ${lenderName.replace(/[<>&"]/g, '')} says this account is theirs. If that was you, enter this code to connect the new sign-in to your account.`,
        note: 'It expires in 5 minutes. If this wasn’t you, ignore this email: nothing changes without the code.',
      }),
    );
  }

  async sendPasswordReset(email: string, name: string, resetUrl: string): Promise<void> {
    await this.send(
      email,
      'Reset your LoanPilot password',
      this.template({
        heading: `Hi ${name}`,
        body: 'We received a request to reset your password. If this was you, choose a new one below.',
        cta: 'Reset password',
        url: resetUrl,
        note: 'This link expires in 1 hour. If you did not request it, you can ignore this email.',
      }),
    );
  }

  /**
   * Email the borrower their signed loan agreement PDF (NAMFISA requires the
   * borrower receive a copy at no cost). The PDF rides as an attachment.
   */
  async sendAgreement(
    email: string,
    name: string,
    lenderName: string,
    pdf: Buffer,
    fileName = 'Loan Agreement.pdf',
    options: AgreementMailOptions = {},
  ): Promise<void> {
    await this.send(
      email,
      options.updated
        ? `Your updated loan agreement — ${lenderName}`
        : `Your loan agreement — ${lenderName}`,
      this.template({
        heading: `Hi ${name}`,
        body: options.updated
          ? `Your loan agreement with ${lenderName} has been updated by our office (for example a correction to the amount, charges or dates). The attached copy replaces any earlier version — please keep it for your records and contact us if anything looks wrong.`
          : `Please find attached your signed loan agreement with ${lenderName}. Keep it for your records — you can request another copy at any time.`,
        cta: 'Contact us',
        url: 'mailto:' + (this.from.match(/<(.+)>/)?.[1] ?? this.from),
        note: 'This copy is provided at no cost in line with NAMFISA requirements.',
      }),
      [{ filename: fileName, content: pdf }],
    );
  }

  /** Email the borrower their signed collateral (pledge) agreement PDF. */
  async sendCollateralAgreement(
    email: string,
    name: string,
    lenderName: string,
    pdf: Buffer,
    fileName = 'Collateral Agreement.pdf',
    options: AgreementMailOptions = {},
  ): Promise<void> {
    await this.send(
      email,
      options.updated
        ? `Your updated collateral agreement — ${lenderName}`
        : `Your collateral agreement — ${lenderName}`,
      this.template({
        heading: `Hi ${name}`,
        body: options.updated
          ? `Your collateral agreement with ${lenderName} has been updated by our office to match a change to your loan. The attached copy replaces any earlier version — please keep it for your records and contact us if anything looks wrong.`
          : `Please find attached your signed collateral agreement with ${lenderName}, which secures your loan. Keep it for your records — you can request another copy at any time.`,
        cta: 'Contact us',
        url: 'mailto:' + (this.from.match(/<(.+)>/)?.[1] ?? this.from),
        note: 'This copy is provided at no cost.',
      }),
      [{ filename: fileName, content: pdf }],
    );
  }

  private async send(
    to: string,
    subject: string,
    html: string,
    attachments?: { filename: string; content: Buffer }[],
  ): Promise<void> {
    if (!this.client) {
      this.logger.warn(
        `[mail disabled] to=${to} subject="${subject}"${
          attachments ? ` (+${attachments.length} attachment)` : ''
        } — set RESEND_API_KEY to send`,
      );

      return;
    }

    const { error } = await this.client.emails.send({
      from: this.from,
      to,
      subject,
      html,
      ...(attachments
        ? { attachments: attachments.map((a) => ({ filename: a.filename, content: a.content })) }
        : {}),
    });

    if (error) {
      // Don't fail the request — the caller surfaces the link as a fallback.
      this.logger.error(`Resend failed for ${to}: ${error.message}`);
    }
  }

  private codeTemplate(
    lenderName: string,
    code: string,
    copy: { heading: string; body: string; note: string } = {
      heading: 'Your sign-in code',
      body: 'Enter this code to sign in.',
      note: 'It expires in 5 minutes. Never share it with anyone. If you did not ask for it, you can ignore this email.',
    },
  ): string {
    const safeName = lenderName.replace(/[<>&"]/g, '');

    return `<!doctype html>
<html>
  <body style="margin:0;background:#f7f6f3;font-family:Arial,Helvetica,sans-serif;color:#16191c;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 0;">
      <tr><td align="center">
        <table role="presentation" width="480" cellpadding="0" cellspacing="0"
               style="background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #ececec;">
          <tr><td style="padding:28px;">
            <p style="margin:0 0 6px;font-size:13px;color:#8a9099;">${safeName}</p>
            <h1 style="margin:0 0 12px;font-size:20px;">${copy.heading}</h1>
            <p style="margin:0 0 20px;font-size:15px;line-height:1.5;color:#3a3f45;">${copy.body}</p>
            <p style="margin:0;font-size:32px;font-weight:700;letter-spacing:8px;">${code}</p>
            <p style="margin:24px 0 0;font-size:12px;color:#8a9099;">${copy.note}</p>
          </td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`;
  }

  private template(parts: {
    heading: string;
    body: string;
    cta: string;
    url: string;
    note: string;
  }): string {
    return `<!doctype html>
<html>
  <body style="margin:0;background:#f7f6f3;font-family:Arial,Helvetica,sans-serif;color:#16191c;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 0;">
      <tr><td align="center">
        <table role="presentation" width="480" cellpadding="0" cellspacing="0"
               style="background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #ececec;">
          <tr><td style="background:${BRAND_NAVY};padding:20px 28px;">
            <span style="color:#ffffff;font-size:18px;font-weight:700;">Loan<span style="color:${BRAND_LIME};">Pilot</span></span>
          </td></tr>
          <tr><td style="padding:28px;">
            <h1 style="margin:0 0 12px;font-size:20px;">${parts.heading}</h1>
            <p style="margin:0 0 24px;font-size:15px;line-height:1.5;color:#3a3f45;">${parts.body}</p>
            <a href="${parts.url}"
               style="display:inline-block;background:${BRAND_NAVY};color:#ffffff;text-decoration:none;
                      padding:12px 22px;border-radius:9px;font-weight:600;font-size:15px;">${parts.cta}</a>
            <p style="margin:24px 0 0;font-size:12px;color:#8a9099;">${parts.note}</p>
            <p style="margin:8px 0 0;font-size:12px;color:#8a9099;word-break:break-all;">${parts.url}</p>
          </td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`;
  }
}
