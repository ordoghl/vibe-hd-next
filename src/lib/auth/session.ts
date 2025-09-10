import { prisma } from '@/lib/prisma';
import { generateSessionToken, getSessionExpiryDate } from './tokens';

export interface SessionUser {
  id: string;
  email: string;
  name: string | null;
  role: string;
  isActive: boolean;
}

// Create a new session for a user
export async function createSession(userId: string, userRole: string, rememberMe: boolean = false): Promise<string> {
  // Clean up expired sessions for this user
  await prisma.session.deleteMany({
    where: {
      userId,
      expiresAt: { lte: new Date() }
    }
  });

  // Generate new session token
  const sessionToken = generateSessionToken();
  const expiresAt = getSessionExpiryDate(userRole, rememberMe);

  // Create session in database
  await prisma.session.create({
    data: {
      token: sessionToken,
      userId,
      expiresAt
    }
  });

  return sessionToken;
}

// Validate session token and return user data
export async function validateSession(sessionToken: string): Promise<SessionUser | null> {
  if (!sessionToken) {
    return null;
  }

  try {
    // Find session with user data
    const session = await prisma.session.findUnique({
      where: { token: sessionToken },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            name: true,
            role: true,
            isActive: true
          }
        }
      }
    });

    if (!session) {
      return null;
    }

    // Check if session is expired
    if (session.expiresAt <= new Date()) {
      // Clean up expired session
      await prisma.session.delete({
        where: { id: session.id }
      });
      return null;
    }

    // Check if user is active
    if (!session.user.isActive) {
      return null;
    }

    return session.user;
  } catch (error) {
    console.error('Error validating session:', error);
    return null;
  }
}

// Invalidate a specific session
export async function invalidateSession(sessionToken: string): Promise<boolean> {
  try {
    const result = await prisma.session.delete({
      where: { token: sessionToken }
    });
    return !!result;
  } catch (error) {
    console.error('Error invalidating session:', error);
    return false;
  }
}

// Invalidate all sessions for a user
export async function invalidateAllUserSessions(userId: string): Promise<number> {
  try {
    const result = await prisma.session.deleteMany({
      where: { userId }
    });
    return result.count;
  } catch (error) {
    console.error('Error invalidating user sessions:', error);
    return 0;
  }
}

// Clean up expired sessions (for maintenance tasks)
export async function cleanupExpiredSessions(): Promise<number> {
  try {
    const result = await prisma.session.deleteMany({
      where: {
        expiresAt: { lte: new Date() }
      }
    });
    return result.count;
  } catch (error) {
    console.error('Error cleaning up expired sessions:', error);
    return 0;
  }
}

// Refresh session expiry (extend session)
export async function refreshSession(sessionToken: string): Promise<boolean> {
  try {
    const session = await prisma.session.findUnique({
      where: { token: sessionToken },
      include: {
        user: {
          select: { role: true }
        }
      }
    });

    if (!session || session.expiresAt <= new Date()) {
      return false;
    }

    // Extend expiry
    const newExpiresAt = getSessionExpiryDate(session.user.role);
    
    await prisma.session.update({
      where: { token: sessionToken },
      data: { expiresAt: newExpiresAt }
    });

    return true;
  } catch (error) {
    console.error('Error refreshing session:', error);
    return false;
  }
}

// Get session cookie options
export function getSessionCookieOptions(expiresAt: Date) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    expires: expiresAt,
    path: '/'
  };
}