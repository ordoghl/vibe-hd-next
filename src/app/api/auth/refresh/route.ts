import { NextRequest, NextResponse } from 'next/server';
import { refreshSession, validateSession, getSessionCookieOptions } from '@/lib/auth/session';
import { SESSION_CONFIG, getSessionExpiryDate } from '@/lib/auth/tokens';

// POST /api/auth/refresh - Refresh current session
export async function POST(request: NextRequest) {
  try {
    const sessionToken = request.cookies.get(SESSION_CONFIG.COOKIE_NAME)?.value;
    
    if (!sessionToken) {
      return NextResponse.json(
        { error: 'No active session found' },
        { status: 401 }
      );
    }

    // Validate current session
    const user = await validateSession(sessionToken);
    
    if (!user) {
      return NextResponse.json(
        { error: 'Invalid or expired session' },
        { status: 401 }
      );
    }

    // Refresh the session
    const refreshed = await refreshSession(sessionToken);
    
    if (!refreshed) {
      return NextResponse.json(
        { error: 'Failed to refresh session' },
        { status: 500 }
      );
    }

    // Calculate new expiry date
    const newExpiresAt = getSessionExpiryDate(user.role);

    // Create response with updated session info
    const response = NextResponse.json({
      success: true,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role
      },
      expiresAt: newExpiresAt.toISOString()
    });

    // Update session cookie with new expiry
    response.cookies.set(
      SESSION_CONFIG.COOKIE_NAME, 
      sessionToken, 
      getSessionCookieOptions(newExpiresAt)
    );

    return response;
  } catch (error) {
    console.error('Session refresh error:', error);
    return NextResponse.json(
      { error: 'Failed to refresh session' },
      { status: 500 }
    );
  }
}

// GET /api/auth/session - Get current session info
export async function GET(request: NextRequest) {
  try {
    const sessionToken = request.cookies.get(SESSION_CONFIG.COOKIE_NAME)?.value;
    
    if (!sessionToken) {
      return NextResponse.json(
        { error: 'No active session found' },
        { status: 401 }
      );
    }

    // Validate current session
    const user = await validateSession(sessionToken);
    
    if (!user) {
      return NextResponse.json(
        { error: 'Invalid or expired session' },
        { status: 401 }
      );
    }

    return NextResponse.json({
      success: true,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role
      }
    });
  } catch (error) {
    console.error('Session info error:', error);
    return NextResponse.json(
      { error: 'Failed to get session info' },
      { status: 500 }
    );
  }
}