export const SIGNUP_PASSWORD_MIN_LENGTH = 8;

export function hasValidSignupPasswordLength(password: string): boolean {
  return password.length >= SIGNUP_PASSWORD_MIN_LENGTH;
}

export function doSignupPasswordsMatch(password: string, confirmPassword: string): boolean {
  return password.length > 0 && password === confirmPassword;
}

export function getSignupPasswordError(password: string, confirmPassword: string): string | null {
  if (!hasValidSignupPasswordLength(password)) {
    return `Password must be at least ${SIGNUP_PASSWORD_MIN_LENGTH} characters.`;
  }

  if (!doSignupPasswordsMatch(password, confirmPassword)) {
    return 'Passwords must match before creating an account.';
  }

  return null;
}
