/**
 * Signup email policy (email_policy.js). DNS is stubbed – no network.
 * Run: node --test email_policy.test.js  (part of `npm test`)
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { checkSignupEmail, emailFormatProblem } from './email_policy.js';

const mxOk = async () => [{ exchange: 'mx.mail.example', priority: 10 }];
const dnsErr = (code) => async () => { throw Object.assign(new Error(code), { code }); };

test('format: rejects malformed, reserved and disposable addresses', () => {
  for (const bad of ['', 'plain', 'a@b', 'a@@b.com', 'a b@c.com', 'a..b@c.com', 'a@-c.com', `${'x'.repeat(65)}@c.com`, 'a@[1.2.3.4]']) {
    assert.equal(emailFormatProblem(bad), 'Enter a valid email', bad);
  }
  for (const reserved of ['a@example.com', 'a@foo.test', 'a@site.invalid', 'a@box.localhost', 'a@corp.local']) {
    assert.equal(emailFormatProblem(reserved), 'Use a real email address', reserved);
  }
  assert.equal(emailFormatProblem('a@mailinator.com'), 'Disposable email addresses are not accepted');
  assert.equal(emailFormatProblem('a@x.yopmail.com'), 'Disposable email addresses are not accepted');
  assert.equal(emailFormatProblem('student.name+tag@uni.edu.vn'), null);
});

test('MX: needs a usable MX record; null MX / NXDOMAIN rejected; resolver outage allowed with a warning', async () => {
  assert.equal(await checkSignupEmail('a@uni.edu.vn', { lookupMx: mxOk }), null);
  assert.equal(await checkSignupEmail('a@nomail.dev', { lookupMx: async () => [{ exchange: '.', priority: 0 }] }), "This email domain can't receive mail");
  assert.equal(await checkSignupEmail('a@nomail.dev', { lookupMx: async () => [] }), "This email domain can't receive mail");
  assert.equal(await checkSignupEmail('a@nope.dev', { lookupMx: dnsErr('ENOTFOUND') }), "This email domain can't receive mail");
  assert.equal(await checkSignupEmail('a@nope.dev', { lookupMx: dnsErr('ENODATA') }), "This email domain can't receive mail");
  const warnings = [];
  assert.equal(await checkSignupEmail('a@uni.dev', { lookupMx: dnsErr('ETIMEOUT'), warn: (w) => warnings.push(w) }), null);
  assert.equal(warnings.length, 1);
  // format problems short-circuit before any DNS call
  let called = false;
  assert.equal(await checkSignupEmail('a@foo.test', { lookupMx: async () => { called = true; return []; } }), 'Use a real email address');
  assert.equal(called, false);
});
