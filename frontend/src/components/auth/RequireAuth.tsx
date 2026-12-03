'use client';

import React, { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ShieldAlert, Loader2 } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { UserRole } from '@/types';

interface RequireAuthProps {
  children: React.ReactNode;
  allowedRoles?: UserRole[];
}

export function RequireAuth({ children, allowedRoles }: RequireAuthProps) {
  const { isAuthenticated, isLoadingAuth, currentRole } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!isLoadingAuth && !isAuthenticated) {
      router.replace('/login');
    }
  }, [isLoadingAuth, isAuthenticated, router]);

  if (isLoadingAuth) {
    return (
      <div className="min-h-screen bg-ivory flex flex-col items-center justify-center gap-3 text-espresso">
        <Loader2 className="w-7 h-7 animate-spin text-crimson" />
        <p className="text-xs font-semibold text-stone-grey-dark">
          Verifying SUBSENSE session...
        </p>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-ivory flex flex-col items-center justify-center gap-2 text-espresso">
        <Loader2 className="w-6 h-6 animate-spin text-crimson" />
        <p className="text-xs text-stone-grey-dark">Redirecting to sign in...</p>
      </div>
    );
  }

  if (allowedRoles && !allowedRoles.includes(currentRole)) {
    return (
      <div className="py-16 flex items-center justify-center">
        <div className="editorial-card rounded-2xl p-8 max-w-md w-full text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-crimson/10 text-crimson flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-espresso">Access Restricted</h2>
            <p className="text-xs text-stone-grey-dark mt-1 leading-relaxed">
              Your active role (<strong className="text-espresso">{currentRole}</strong>) is not
              authorized to view this module. Required role: {allowedRoles.join(' or ')}.
            </p>
          </div>
          <Link
            href={currentRole === 'CUSTOMER' ? '/subscriptions' : '/'}
            className="inline-flex items-center justify-center px-4 py-2 rounded-lg text-xs font-bold bg-crimson text-white hover:bg-crimson-hover transition-colors"
          >
            Return to Permitted Workspace
          </Link>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
