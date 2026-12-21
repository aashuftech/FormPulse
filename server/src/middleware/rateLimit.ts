import type { Request } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { ApiError } from '../utils/ApiError.js';

function createLimiter(windowMs: number, limit: number) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_request, _response, next) => {
      next(new ApiError(429, 'Too many requests. Please try again later.'));
    },
  });
}

export const apiRateLimit = createLimiter(15 * 60 * 1000, 300);
function loginAccountKey(request: Request): string {
  const email: unknown = request.body?.email;
  if (typeof email === 'string' && email.trim()) {
    return `email:${email.trim().toLowerCase()}`;
  }
  return `ip:${ipKeyGenerator(request.ip ?? '')}`;
}

// 5 failed login attempts per account (email) every 15 minutes. Successful logins
// do not count. A wider per-IP limit still stops one client guessing many accounts.
const loginAccountRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  keyGenerator: loginAccountKey,
  handler: (_request, _response, next) => {
    next(new ApiError(429, 'Too many login attempts. Please try again in 15 minutes.'));
  },
});
const loginIpRateLimit = createLimiter(15 * 60 * 1000, 30);

export const loginRateLimit = [loginIpRateLimit, loginAccountRateLimit];
export const registerRateLimit = createLimiter(60 * 60 * 1000, 5);
export const verifyEmailRateLimit = createLimiter(15 * 60 * 1000, 10);
export const resendVerificationRateLimit = createLimiter(60 * 60 * 1000, 5);
export const forgotPasswordRateLimit = createLimiter(60 * 60 * 1000, 5);
export const resetPasswordRateLimit = createLimiter(15 * 60 * 1000, 10);
