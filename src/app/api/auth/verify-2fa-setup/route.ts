import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { verifyTotp } from '@/lib/auth/totp';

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
    const { secret, totpToken } = await request.json();
    
    if (!secret || !totpToken) {
      return NextResponse.json(
        { error: 'Secret and TOTP token are required' },
        { status: 400 }
      );
    }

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

    // Verify the TOTP token with the provided secret
    const isTotpValid = verifyTotp(totpToken, secret);
    
    if (!isTotpValid) {
      return NextResponse.json(
        { error: 'Invalid verification code' },
        { status: 400 }
      );
    }

    // Save the secret to the user's account
    await prisma.user.update({
      where: { id: user.id },
      data: { totpSecret: secret },
    });

    return NextResponse.json({
      success: true,
      message: 'Two-factor authentication has been enabled successfully',
    });
  } catch (error) {
    console.error('2FA verification error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}