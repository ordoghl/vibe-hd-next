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
  COOKIE_NAME: 'session-token'
} as const;

// Calculate session expiry date based on user role
export function getSessionExpiryDate(userRole: string): Date {
  const days = userRole === 'customer' 
    ? SESSION_CONFIG.CUSTOMER_EXPIRY_DAYS 
    : SESSION_CONFIG.AGENT_EXPIRY_DAYS;
  
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
}