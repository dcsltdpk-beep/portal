import "server-only";

// ---------------------------------------------------------------------------
// In-Memory Sliding Window Rate Limiter
// Prevents brute-force on authentication and spam flood on message dispatch.
// ---------------------------------------------------------------------------
type RateLimitRecord = { count: number; resetAt: number };
const limits = new Map<string, RateLimitRecord>();

// Cleanup stale rate limit records every 10 minutes to prevent memory leak
if (typeof setInterval !== "undefined") {
  setInterval(() => {
    const now = Date.now();
    for (const [key, record] of limits.entries()) {
      if (now > record.resetAt) limits.delete(key);
    }
  }, 10 * 60 * 1000).unref?.();
}

export function checkRateLimit(
  key: string,
  maxAttempts: number,
  windowSeconds: number
): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
  const now = Date.now();
  const windowMs = windowSeconds * 1000;
  const record = limits.get(key);

  if (!record || now > record.resetAt) {
    limits.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: maxAttempts - 1, retryAfterSeconds: 0 };
  }

  if (record.count >= maxAttempts) {
    const retryAfterSeconds = Math.ceil((record.resetAt - now) / 1000);
    return { allowed: false, remaining: 0, retryAfterSeconds };
  }

  record.count += 1;
  return { allowed: true, remaining: maxAttempts - record.count, retryAfterSeconds: 0 };
}

// ---------------------------------------------------------------------------
// Input Sanitization & XSS Guards
// ---------------------------------------------------------------------------
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidUUID(id: unknown): id is string {
  return typeof id === "string" && UUID_REGEX.test(id.trim());
}

export function isValidEmail(email: unknown): email is string {
  return typeof email === "string" && EMAIL_REGEX.test(email.trim());
}

/** Strips dangerous tags (<script>, <iframe>, javascript:, onload) and trims to max length */
export function sanitizeText(input: unknown, maxLength = 10000): string {
  if (typeof input !== "string") return "";
  let clean = input
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
    .replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, "")
    .replace(/javascript:/gi, "")
    .replace(/on\w+\s*=/gi, "")
    .trim();
  return clean.slice(0, maxLength);
}
