import crypto from 'crypto';

// Generate a cryptographically secure random token
export function generateToken(length: number = 32): string {
  return crypto.randomBytes(length).toString('hex');
}

// Generate a secure session token (64 bytes = 128 hex characters)
export function generateSessionToken(): string {
  return generateToken(64);
}

// Generate a magic link token (32 bytes = 64 hex characters)
export function generateMagicLinkToken(): string {
  return generateToken(32);
}

// Session configuration constants
export const SESSION_CONFIG = {
  CUSTOMER_EXPIRY_DAYS: 30,  // 30 days for customers
  AGENT_EXPIRY_DAYS: 7,      // 7 days for agents/admins/auditors
  AGENT_REMEMBER_ME_DAYS: 30, // 30 days for agents with remember me
  COOKIE_NAME: 'session-token'
} as const;

// Calculate session expiry date based on user role and remember me option
export function getSessionExpiryDate(userRole: string, rememberMe: boolean = false): Date {
  let days: number;
  
  if (userRole === 'customer') {
    days = SESSION_CONFIG.CUSTOMER_EXPIRY_DAYS;
  } else if (rememberMe) {
    days = SESSION_CONFIG.AGENT_REMEMBER_ME_DAYS;
  } else {
    days = SESSION_CONFIG.AGENT_EXPIRY_DAYS;
  }
  
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
}