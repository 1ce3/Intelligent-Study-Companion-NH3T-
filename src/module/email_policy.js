/**
 * Signup email policy (node:dns only): strict format, no reserved / example / disposable domains,
 * and the domain must publish an MX record that can receive mail.
 * Applies at signup only – existing accounts and login keep the plain format check.
 * shortcut: no confirmation email (needs a mail provider); add a verification link when one is chosen.
 */

import { resolveMx } from 'node:dns/promises';

// RFC 5322-ish local part, dot-atom domain with a 2+ letter TLD; no quoted strings or IP literals.
const STRICT_EMAIL_RE = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@(?=.{4,253}$)([A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}$/;
const RESERVED_TLDS = new Set(['test', 'example', 'invalid', 'localhost', 'local', 'internal', 'lan', 'home', 'corp', 'onion']);
const RESERVED_DOMAINS = new Set(['example.com', 'example.net', 'example.org', 'test.com', 'email.com', 'domain.com']);
// Small, well-known throwaway providers. Not exhaustive by design.
const DISPOSABLE_DOMAINS = new Set([
  'mailinator.com', 'guerrillamail.com', 'guerrillamail.net', 'sharklasers.com', '10minutemail.com', 'temp-mail.org',
  'tempmail.com', 'throwawaymail.com', 'yopmail.com', 'trashmail.com', 'getnada.com', 'maildrop.cc', 'dispostable.com',
  'fakeinbox.com', 'mailnesia.com', 'mintemail.com', 'emailondeck.com', 'mohmal.com', 'tempail.com', 'burnermail.io',
]);
const DNS_TIMEOUT_MS = 3000;

/** Format + domain-list checks only (no network). → error message | null */
export function emailFormatProblem(email) {
  if (typeof email !== 'string' || email.length > 254 || !STRICT_EMAIL_RE.test(email) || email.includes('..')) return 'Enter a valid email';
  const domain = email.split('@')[1].toLowerCase();
  const tld = domain.split('.').pop();
  if (RESERVED_TLDS.has(tld) || RESERVED_DOMAINS.has(domain)) return 'Use a real email address';
  if (DISPOSABLE_DOMAINS.has(domain) || [...DISPOSABLE_DOMAINS].some((d) => domain.endsWith(`.${d}`))) return 'Disposable email addresses are not accepted';
  return null;
}

/**
 * Full signup check. → error message | null
 * DNS answers "no such domain / no MX / null MX" -> rejected. A DNS outage (timeout, refused) is logged and
 * allowed, so a resolver hiccup cannot block every signup.
 */
export async function checkSignupEmail(email, { lookupMx = resolveMx, warn = console.warn } = {}) {
  const problem = emailFormatProblem(email);
  if (problem) return problem;
  const domain = email.split('@')[1].toLowerCase();
  try {
    const mx = await Promise.race([
      lookupMx(domain),
      new Promise((_, rej) => setTimeout(() => rej(Object.assign(new Error('timeout'), { code: 'ETIMEOUT' })), DNS_TIMEOUT_MS)),
    ]);
    const usable = (mx || []).filter((r) => r && r.exchange && r.exchange !== '.');
    return usable.length ? null : "This email domain can't receive mail";
  } catch (err) {
    if (['ENOTFOUND', 'ENODATA', 'ENONAME', 'NXDOMAIN'].includes(err.code)) return "This email domain can't receive mail";
    warn(`[email] MX lookup unavailable (${err.code || 'error'}) – allowing signup`);
    return null;
  }
}
