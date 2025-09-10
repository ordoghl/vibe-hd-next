import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { verifyPassword } from '@/lib/auth/password';
import { createSession, getSessionCookieOptions } from '@/lib/auth/session';
import { SESSION_CONFIG, getSessionExpiryDate } from '@/lib/auth/tokens';
import { verifyTotp } from '@/lib/auth/totp';

export async function POST(request: NextRequest) {
  try {
    const { email, password, totpToken, rememberMe } = await request.json();

    if (!email || !password) {
      return NextResponse.json(
        { error: 'Email and password are required' },
        { status: 400 }
      );
    }

    // Find user by email
    const user = await prisma.user.findUnique({
      where: { email: email.toLowerCase() },
    });

    if (!user) {
      return NextResponse.json(
        { error: 'Invalid credentials' },
        { status: 401 }
      );
    }

    // Check if user is agent, admin, or auditor
    if (!['agent', 'admin', 'auditor'].includes(user.role)) {
      return NextResponse.json(
        { error: 'Password authentication not available for this account type' },
        { status: 403 }
      );
    }

    // Check if account is active
    if (!user.isActive) {
      return NextResponse.json(
        { error: 'Account is deactivated' },
        { status: 403 }
      );
    }

    // Verify password
    if (!user.passwordHash) {
      return NextResponse.json(
        { error: 'Password not set for this account' },
        { status: 401 }
      );
    }

    const isPasswordValid = await verifyPassword(password, user.passwordHash);
    if (!isPasswordValid) {
      return NextResponse.json(
        { error: 'Invalid credentials' },
        { status: 401 }
      );
    }

    // Check 2FA if enabled
    if (user.totpSecret) {
      if (!totpToken) {
        return NextResponse.json(
          { 
            error: 'Two-factor authentication required',
            requiresTotp: true 
          },
          { status: 200 }
        );
      }

      const isTotpValid = verifyTotp(totpToken, user.totpSecret);
      if (!isTotpValid) {
        return NextResponse.json(
          { error: 'Invalid two-factor authentication code' },
          { status: 401 }
        );
      }
    }

    // Create session using centralized session management
    const sessionToken = await createSession(user.id, user.role, rememberMe);
    const expiresAt = getSessionExpiryDate(user.role, rememberMe);

    // Set session cookie
    const response = NextResponse.json({
      success: true,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
      },
    });

    response.cookies.set(
      SESSION_CONFIG.COOKIE_NAME, 
      sessionToken, 
      getSessionCookieOptions(expiresAt)
    );

    return response;
  } catch (error) {
    console.error('Login error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}