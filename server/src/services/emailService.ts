import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

type AuthEmailKind = 'verify-email' | 'reset-password';

type MailTransport = ReturnType<typeof nodemailer.createTransport>;

let transporter: MailTransport | undefined;

// Outside production, a broken or missing SMTP setup must not block sign-up:
// the link is printed to the server console instead, so local development
// keeps working even when the mail provider rejects the credentials.
const canLogLinksInsteadOfSending = env.nodeEnv !== 'production';

function isEmailDeliveryConfigured(): boolean {
  return (
    Boolean(env.smtpHost && env.emailFrom) && Boolean(env.smtpUser) === Boolean(env.smtpPassword)
  );
}

function logLinkForDevelopment(kind: AuthEmailKind, email: string, url: URL, reason: string): void {
  console.warn(
    `[dev] ${reason}. ${kind === 'verify-email' ? 'Verification' : 'Password reset'} link for ${email}:\n  ${url.toString()}`,
  );
}

export function assertEmailDeliveryConfigured(): void {
  if (canLogLinksInsteadOfSending) return;
  if (!env.smtpHost || !env.emailFrom) {
    throw new ApiError(503, 'Email delivery is temporarily unavailable');
  }
  if (Boolean(env.smtpUser) !== Boolean(env.smtpPassword)) {
    throw new ApiError(503, 'Email delivery is temporarily unavailable');
  }
}

function getTransporter(): MailTransport {
  assertEmailDeliveryConfigured();
  transporter ??= nodemailer.createTransport({
    host: env.smtpHost,
    port: env.smtpPort,
    secure: env.smtpSecure,
    ...(env.smtpUser ? { auth: { user: env.smtpUser, pass: env.smtpPassword } } : {}),
  });
  return transporter;
}

export async function sendAuthEmail(
  kind: AuthEmailKind,
  email: string,
  token: string,
): Promise<void> {
  const path = kind === 'verify-email' ? '/verify-email' : '/reset-password';
  const subject =
    kind === 'verify-email' ? 'Verify your FormPulse email' : 'Reset your FormPulse password';
  const url = new URL(path, env.clientUrl);
  url.searchParams.set('token', token);
  const action = kind === 'verify-email' ? 'verify your email address' : 'reset your password';
  const lifetime =
    kind === 'verify-email'
      ? env.emailVerificationExpiresInSeconds
      : env.passwordResetExpiresInSeconds;
  const expiry =
    lifetime % 86400 === 0
      ? `${lifetime / 86400} days`
      : lifetime % 3600 === 0
        ? `${lifetime / 3600} hours`
        : lifetime % 60 === 0
          ? `${lifetime / 60} minutes`
          : `${lifetime} seconds`;

  if (!isEmailDeliveryConfigured()) {
    if (canLogLinksInsteadOfSending) {
      logLinkForDevelopment(kind, email, url, 'SMTP is not configured');
      return;
    }
    throw new ApiError(503, 'Email delivery is temporarily unavailable');
  }

  try {
    await getTransporter().sendMail({
      from: env.emailFrom,
      to: email,
      subject,
      text: `Use this link to ${action}: ${url.toString()}\nThis link expires in ${expiry}.`,
      html: `<p>Use this link to ${action}:</p><p><a href="${url.toString()}">${url.toString()}</a></p><p>This link expires in ${expiry}.</p>`,
    });
    console.info(`Sent the ${kind} email to ${email}`);
    if (canLogLinksInsteadOfSending) {
      // Also print the link locally, so a slow or spam-filtered email never blocks testing.
      logLinkForDevelopment(kind, email, url, 'Email sent');
    }
  } catch (error) {
    const reason = error instanceof Error && 'code' in error ? String(error.code) : 'unknown error';
    console.error(`Sending the ${kind} email failed (${reason})`);
    if (canLogLinksInsteadOfSending) {
      logLinkForDevelopment(kind, email, url, 'Email could not be sent');
      return;
    }
    throw new ApiError(503, 'Email delivery is temporarily unavailable');
  }
}
