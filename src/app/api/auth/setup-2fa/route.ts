import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { generateTotpSecret, generateQrCode, generateBackupCodes } from '@/lib/auth/totp';

// Get current user from session (you'll need to implement session middleware)
async function getCurrentUser(request: NextRequest) {
  const sessionToken = request.cookies.get('session-token')?.value;
  
  if (!sessionToken) {
    return null;
  }

  const session = await prisma.session.findUnique({
    where: { token: sessionToken },
    include: { user: true },
  });

  if (!session || session.expiresAt < new Date()) {
    return null;
  }

  return session.user;
}

export async function POST(request: NextRequest) {
  try {
    const user = await getCurrentUser(request);
    
    if (!user) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      );
    }

    // Check if user is agent or admin
    if (!['agent', 'admin'].includes(user.role)) {
      return NextResponse.json(
        { error: 'Two-factor authentication not available for this account type' },
        { status: 403 }
      );
    }

    // Check if 2FA is already enabled
    if (user.totpSecret) {
      return NextResponse.json(
        { error: 'Two-factor authentication is already enabled' },
        { status: 400 }
      );
    }

    // Generate TOTP secret and QR code
    const secret = generateTotpSecret();
    const qrCode = await generateQrCode(user.email, secret);
    const backupCodes = generateBackupCodes();

    // Store secret temporarily (will be confirmed in verify-2fa-setup)
    // For now, we'll return the setup data without saving to database
    return NextResponse.json({
      secret,
      qrCode,
      backupCodes,
    });
  } catch (error) {
    console.error('2FA setup error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}