import speakeasy from 'speakeasy';
import QRCode from 'qrcode';

export interface TotpSetup {
  secret: string;
  qrCode: string;
  backupCodes: string[];
}

export function generateTotpSecret(): string {
  const secret = speakeasy.generateSecret({
    name: process.env.NEXT_PUBLIC_APP_NAME || 'Helpdesk',
    issuer: process.env.NEXT_PUBLIC_APP_NAME || 'Helpdesk',
    length: 32,
  });
  
  return secret.base32;
}

export async function generateQrCode(email: string, secret: string): Promise<string> {
  const otpauthUrl = speakeasy.otpauthURL({
    secret,
    label: email,
    issuer: process.env.NEXT_PUBLIC_APP_NAME || 'Helpdesk',
    encoding: 'base32',
  });

  return QRCode.toDataURL(otpauthUrl);
}

export function verifyTotp(token: string, secret: string): boolean {
  return speakeasy.totp.verify({
    secret,
    encoding: 'base32',
    token,
    window: 2, // Allow 2 time steps of tolerance
  });
}

export function generateBackupCodes(): string[] {
  const codes: string[] = [];
  for (let i = 0; i < 10; i++) {
    const code = Math.random().toString(36).substring(2, 10).toUpperCase();
    codes.push(code);
  }
  return codes;
}