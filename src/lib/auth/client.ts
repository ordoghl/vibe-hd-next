'use client';

import { useState, useEffect } from 'react';

export interface User {
  id: string;
  email: string;
  name: string | null;
  role: string;
  isActive: boolean;
}

// Client-side session validation
export async function getCurrentUser(): Promise<User | null> {
  try {
    const response = await fetch('/api/auth/me', {
      method: 'GET',
      credentials: 'include',
    });

    if (!response.ok) {
      return null;
    }

    const data = await response.json();
    return data.user;
  } catch (error) {
    console.error('Error fetching current user:', error);
    return null;
  }
}

// Client-side logout
export async function logout(): Promise<boolean> {
  try {
    const response = await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
    });

    return response.ok;
  } catch (error) {
    console.error('Error during logout:', error);
    return false;
  }
}

// Check if user is authenticated
export function useAuth() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const checkAuth = async () => {
      const currentUser = await getCurrentUser();
      setUser(currentUser);
      setLoading(false);
    };

    checkAuth();
  }, []);

  const refreshUser = async () => {
    setLoading(true);
    const currentUser = await getCurrentUser();
    setUser(currentUser);
    setLoading(false);
  };

  const handleLogout = async () => {
    const success = await logout();
    if (success) {
      setUser(null);
      window.location.href = '/login';
    }
    return success;
  };

  return {
    user,
    loading,
    isAuthenticated: !!user,
    refreshUser,
    logout: handleLogout,
  };
}

// Get the appropriate dashboard URL based on user role
export function getDashboardUrl(userRole: string): string {
  switch (userRole) {
    case 'agent':
    case 'admin':
      return '/agent/dashboard';
    case 'auditor':
      return '/audit/dashboard';
    default:
      return '/dashboard';
  }
}

// Check if user should be redirected to a different page
export function getRedirectUrl(user: User | null, currentPath: string): string | null {
  // If not authenticated and trying to access protected routes
  if (!user) {
    const publicPaths = ['/agent/login', '/agent/reset-password', '/login', '/'];
    const protectedPaths = ['/dashboard', '/agent', '/audit', '/tickets'];
    
    // Allow access to public paths
    if (publicPaths.some(path => currentPath.startsWith(path))) {
      return null;
    }
    
    // Redirect to login for protected paths
    if (protectedPaths.some(path => currentPath.startsWith(path))) {
      return '/login';
    }
    return null;
  }

  // If authenticated and trying to access login pages
  const loginPaths = ['/login', '/agent/login', '/'];
  if (loginPaths.some(path => currentPath === path)) {
    return getDashboardUrl(user.role);
  }

  // Role-based redirects
  if (user.role === 'customer' && currentPath.startsWith('/agent')) {
    return '/dashboard';
  }

  if (['agent', 'admin'].includes(user.role) && currentPath === '/dashboard') {
    return '/agent/dashboard';
  }

  if (user.role === 'auditor' && !currentPath.startsWith('/audit')) {
    return '/audit/dashboard';
  }

  return null;
}