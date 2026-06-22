import { describe, expect, it } from 'vitest';
import { doSignupPasswordsMatch, getSignupPasswordError, hasValidSignupPasswordLength, SIGNUP_PASSWORD_MIN_LENGTH } from '../src/lib/authValidation';

describe('signup password validation', () => {
  it('requires the backend minimum password length', () => {
    expect(hasValidSignupPasswordLength('a'.repeat(SIGNUP_PASSWORD_MIN_LENGTH - 1))).toBe(false);
    expect(hasValidSignupPasswordLength('a'.repeat(SIGNUP_PASSWORD_MIN_LENGTH))).toBe(true);
    expect(getSignupPasswordError('short', 'short')).toBe(`Password must be at least ${SIGNUP_PASSWORD_MIN_LENGTH} characters.`);
  });

  it('requires matching confirmation before signup', () => {
    expect(doSignupPasswordsMatch('valid-password', '')).toBe(false);
    expect(doSignupPasswordsMatch('valid-password', 'different-password')).toBe(false);
    expect(doSignupPasswordsMatch('valid-password', 'valid-password')).toBe(true);
    expect(getSignupPasswordError('valid-password', 'different-password')).toBe('Passwords must match before creating an account.');
  });

  it('accepts a long enough matching password', () => {
    expect(getSignupPasswordError('valid-password', 'valid-password')).toBeNull();
  });
});
