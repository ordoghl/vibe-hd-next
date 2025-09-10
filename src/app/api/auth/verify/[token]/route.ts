import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { createSession, getSessionCookieOptions } from '@/lib/auth/session';
import { SESSION_CONFIG, getSessionExpiryDate } from '@/lib/auth/tokens';


export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await params;

    if (!token) {
      return NextResponse.json(
        { error: 'Token is required' },
        { status: 400 }
      );
    }

    // Find the magic link
    const magicLink = await prisma.magicLink.findUnique({
      where: { token }
    });

    // Check if magic link exists
    if (!magicLink) {
      return NextResponse.json(
        { error: 'Invalid or expired magic link' },
        { status: 400 }
      );
    }

    // Check if already used
    if (magicLink.used) {
      return NextResponse.json(
        { error: 'This magic link has already been used' },
        { status: 400 }
      );
    }

    // Check if expired
    if (magicLink.expiresAt < new Date()) {
      return NextResponse.json(
        { error: 'This magic link has expired' },
        { status: 400 }
      );
    }

    // Find or create user
    let user = await prisma.user.findUnique({
      where: { email: magicLink.email }
    });

    if (!user) {
      // Create new user as customer
      user = await prisma.user.create({
        data: {
          email: magicLink.email,
          role: 'customer',
          isActive: true
        }
      });
    }

    // Check if user is active
    if (!user.isActive) {
      return NextResponse.json(
        { error: 'Your account has been deactivated' },
        { status: 403 }
      );
    }

    // Mark magic link as used
    await prisma.magicLink.update({
      where: { id: magicLink.id },
      data: { used: true }
    });

    // Create new session using centralized session management
    const sessionToken = await createSession(user.id, user.role);
    const expiresAt = getSessionExpiryDate(user.role);

    // Determine redirect URL based on user role
    let redirectUrl = '/dashboard'; // Default for customers
    if (user.role === 'agent' || user.role === 'admin') {
      redirectUrl = '/agent/dashboard';
    } else if (user.role === 'auditor') {
      redirectUrl = '/audit/dashboard';
    }

    // Create response with redirect
    const response = NextResponse.redirect(new URL(redirectUrl, request.url));
    
    // Set session cookie using standardized options
    response.cookies.set(
      SESSION_CONFIG.COOKIE_NAME, 
      sessionToken, 
      getSessionCookieOptions(expiresAt)
    );

    return response;
  } catch (error) {
    console.error('Error verifying magic link:', error);
    return NextResponse.json(
      { error: 'Failed to verify magic link' },
      { status: 500 }
    );
  }
}