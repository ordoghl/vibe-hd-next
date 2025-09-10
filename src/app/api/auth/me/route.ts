import { NextRequest, NextResponse } from 'next/server';
import { withOptionalAuth } from '@/lib/auth/middleware';

export const GET = withOptionalAuth(async (request) => {
  if (!request.user) {
    return NextResponse.json(
      { error: 'Not authenticated' },
      { status: 401 }
    );
  }

  return NextResponse.json({
    user: {
      id: request.user.id,
      email: request.user.email,
      name: request.user.name,
      role: request.user.role,
      isActive: request.user.isActive,
    },
  });
});