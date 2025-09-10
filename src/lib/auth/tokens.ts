import crypto from 'crypto';

export function generateToken(length: number = 32): string {
  return crypto.randomBytes(length).toString('hex');
}

export function generateSessionToken(): string {
  return generateToken(32);
}

export function generateMagicLinkToken(): string {
  return generateToken(32);
}