'use client';

import React, { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { storage } from '@/lib/storage';

interface AuthGuardProps {
  children: React.ReactNode;
}

// Keep verified state in memory across SPA navigations so users don't see
// "Verifying Trader Session..." flashing every time they switch tabs/pages.
let sessionVerifiedInSpa = false;

export const AuthGuard: React.FC<AuthGuardProps> = ({ children }) => {
  const pathname = usePathname();
  const router = useRouter();

  // Public routes accessible immediately without trader session check
  const isPublicRoute =
    pathname === '/' ||
    pathname === '/welcome' ||
    pathname === '/join' ||
    pathname === '/store' ||
    pathname?.startsWith('/store') ||
    pathname?.startsWith('/s/') ||
    pathname?.startsWith('/waybill/') ||
    pathname?.startsWith('/admin');

  const [isAuthorized, setIsAuthorized] = useState<boolean>(() => isPublicRoute || sessionVerifiedInSpa);

  useEffect(() => {
    const checkAuth = () => {
      if (isPublicRoute) {
        setIsAuthorized(true);
        return;
      }

      const currentUser = storage.getCurrentUser();
      if (!currentUser) {
        sessionVerifiedInSpa = false;
        setIsAuthorized(false);
        router.replace('/');
      } else {
        sessionVerifiedInSpa = true;
        setIsAuthorized(true);
      }
    };

    checkAuth();

    const handleUpdate = () => checkAuth();
    window.addEventListener('chinux_data_updated', handleUpdate);
    return () => window.removeEventListener('chinux_data_updated', handleUpdate);
  }, [pathname, isPublicRoute, router]);

  if (isPublicRoute) {
    return <>{children}</>;
  }

  if (!isAuthorized) {
    return null;
  }

  return <>{children}</>;
};
