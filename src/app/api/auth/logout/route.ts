import { NextRequest, NextResponse } from 'next/server';
import { invalidateSession, invalidateAllUserSessions } from '@/lib/auth/session';
import { withAuth, type AuthenticatedRequest } from '@/lib/auth/middleware';
import { SESSION_CONFIG } from '@/lib/auth/tokens';

// POST /api/auth/logout - Logout current session
export const POST = withAuth(async (request: AuthenticatedRequest) => {
  try {
    const { logoutAll = false } = await request.json().catch(() => ({}));
    
    const user = request.user!;
    const sessionToken = request.cookies.get(SESSION_CONFIG.COOKIE_NAME)?.value;

    if (!sessionToken) {
      return NextResponse.json(
        { error: 'No active session found' },
        { status: 400 }
      );
    }

    let invalidatedCount = 0;

    if (logoutAll) {
      // Logout from all devices
      invalidatedCount = await invalidateAllUserSessions(user.id);
    } else {
      // Logout from current session only
      const success = await invalidateSession(sessionToken);
      invalidatedCount = success ? 1 : 0;
    }

    if (invalidatedCount === 0) {
      return NextResponse.json(
        { error: 'Failed to logout' },
        { status: 500 }
      );
    }

    // Create response
    const response = NextResponse.json({
      success: true,
      message: logoutAll 
        ? `Logged out from ${invalidatedCount} session(s)`
        : 'Logged out successfully'
    });

    // Clear session cookie
    response.cookies.set(SESSION_CONFIG.COOKIE_NAME, '', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      expires: new Date(0), // Expire immediately
      path: '/'
    });

    return response;
  } catch (error) {
    console.error('Logout error:', error);
    return NextResponse.json(
      { error: 'Failed to logout' },
      { status: 500 }
    );
  }
});

// GET /api/auth/logout - Alternative logout method for GET requests
export async function GET(request: NextRequest) {
  const sessionToken = request.cookies.get(SESSION_CONFIG.COOKIE_NAME)?.value;
  
  if (sessionToken) {
    await invalidateSession(sessionToken);
  }

  // Redirect to login page
  const response = NextResponse.redirect(new URL('/login', request.url));
  
  // Clear session cookie
  response.cookies.set(SESSION_CONFIG.COOKIE_NAME, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    expires: new Date(0), // Expire immediately
    path: '/'
  });

  return response;
}