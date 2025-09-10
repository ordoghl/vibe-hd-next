'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth, getRedirectUrl } from '@/lib/auth/client';

interface AuthWrapperProps {
  children: React.ReactNode;
  requireAuth?: boolean;
  allowedRoles?: string[];
}

export default function AuthWrapper({ 
  children, 
  requireAuth = false, 
  allowedRoles = [] 
}: AuthWrapperProps) {
  const { user, loading } = useAuth();
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;

    // Check for redirect based on authentication status and current path
    const redirectUrl = getRedirectUrl(user, pathname);
    if (redirectUrl) {
      router.push(redirectUrl);
      return;
    }

    // Check if authentication is required
    if (requireAuth && !user) {
      router.push('/login');
      return;
    }

    // Check role-based access
    if (user && allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
      // Redirect to appropriate dashboard based on role
      const dashboardUrl = getRedirectUrl(user, '/login') || '/dashboard';
      router.push(dashboardUrl);
      return;
    }
  }, [user, loading, pathname, router, requireAuth, allowedRoles]);

  // Show loading spinner while checking authentication
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto"></div>
          <p className="mt-4 text-gray-600">Loading...</p>
        </div>
      </div>
    );
  }

  // Don't render children if user should be redirected
  if (requireAuth && !user) {
    return null;
  }

  if (user && allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
    return null;
  }

  return <>{children}</>;
}