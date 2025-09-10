import { NextRequest, NextResponse } from 'next/server';
import { validateSession, type SessionUser } from './session';
import { SESSION_CONFIG } from './tokens';

export interface AuthenticatedRequest extends NextRequest {
  user?: SessionUser;
}

// Extract session token from request
function getSessionToken(request: NextRequest): string | null {
  // Try cookie first
  const cookieToken = request.cookies.get(SESSION_CONFIG.COOKIE_NAME)?.value;
  if (cookieToken) {
    return cookieToken;
  }

  // Try Authorization header as fallback
  const authHeader = request.headers.get('authorization');
  if (authHeader?.startsWith('Bearer ')) {
    return authHeader.substring(7);
  }

  return null;
}

// Middleware to authenticate user and attach to request
export async function authenticateUser(request: NextRequest): Promise<{
  user: SessionUser | null;
  response?: NextResponse;
}> {
  const sessionToken = getSessionToken(request);
  
  if (!sessionToken) {
    return { user: null };
  }

  const user = await validateSession(sessionToken);
  return { user };
}

// Create authentication middleware
export function withAuth(handler: (request: AuthenticatedRequest) => Promise<NextResponse>) {
  return async (request: NextRequest): Promise<NextResponse> => {
    const { user, response } = await authenticateUser(request);
    
    if (response) {
      return response;
    }

    if (!user) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      );
    }

    // Attach user to request
    (request as AuthenticatedRequest).user = user;
    
    return handler(request as AuthenticatedRequest);
  };
}

// Role-based access control middleware
export function withRoles(allowedRoles: string[]) {
  return function(handler: (request: AuthenticatedRequest) => Promise<NextResponse>) {
    return withAuth(async (request: AuthenticatedRequest): Promise<NextResponse> => {
      const user = request.user!; // We know user exists due to withAuth
      
      if (!allowedRoles.includes(user.role)) {
        return NextResponse.json(
          { error: 'Insufficient permissions' },
          { status: 403 }
        );
      }

      return handler(request);
    });
  };
}

// Convenience middleware functions for common role combinations
export const withCustomer = withRoles(['customer']);
export const withAgent = withRoles(['agent', 'admin']);
export const withAdmin = withRoles(['admin']);
export const withAuditor = withRoles(['auditor', 'admin']);
export const withAgentOrAuditor = withRoles(['agent', 'admin', 'auditor']);

// Optional authentication middleware (user may or may not be logged in)
export function withOptionalAuth(handler: (request: AuthenticatedRequest) => Promise<NextResponse>) {
  return async (request: NextRequest): Promise<NextResponse> => {
    const { user } = await authenticateUser(request);
    
    // Attach user to request (may be null)
    (request as AuthenticatedRequest).user = user || undefined;
    
    return handler(request as AuthenticatedRequest);
  };
}

// Owner-based access control (user can only access their own resources)
export function withOwnership(getUserIdFromRequest: (request: AuthenticatedRequest) => string | Promise<string>) {
  return function(handler: (request: AuthenticatedRequest) => Promise<NextResponse>) {
    return withAuth(async (request: AuthenticatedRequest): Promise<NextResponse> => {
      const user = request.user!;
      const resourceUserId = await getUserIdFromRequest(request);
      
      // Admins and auditors can access any resource
      if (['admin', 'auditor'].includes(user.role)) {
        return handler(request);
      }
      
      // Regular users can only access their own resources
      if (user.id !== resourceUserId) {
        return NextResponse.json(
          { error: 'Access denied: You can only access your own resources' },
          { status: 403 }
        );
      }

      return handler(request);
    });
  };
}

// Customer ownership for tickets (customers can only see their own tickets)
export function withTicketOwnership(getCustomerIdFromTicket: (request: AuthenticatedRequest) => string | Promise<string>) {
  return function(handler: (request: AuthenticatedRequest) => Promise<NextResponse>) {
    return withAuth(async (request: AuthenticatedRequest): Promise<NextResponse> => {
      const user = request.user!;
      
      // Agents, admins, and auditors can access all tickets
      if (['agent', 'admin', 'auditor'].includes(user.role)) {
        return handler(request);
      }
      
      // Customers can only access their own tickets
      if (user.role === 'customer') {
        const ticketCustomerId = await getCustomerIdFromTicket(request);
        
        if (user.id !== ticketCustomerId) {
          return NextResponse.json(
            { error: 'Access denied: You can only access your own tickets' },
            { status: 403 }
          );
        }
      }

      return handler(request);
    });
  };
}