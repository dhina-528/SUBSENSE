'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { User, UserRole } from '@/types';
import {
  apiRequest,
  BackendUser,
  clearStoredTokens,
  getStoredAccessToken,
  getStoredRefreshToken,
  setStoredTokens,
} from '@/lib/api';

export interface LinkedCustomerProfile {
  id: string;
  company_name: string;
  email: string;
  billing_address: string;
}

interface AuthContextType {
  currentUser: User;
  authenticatedUser: User | null;
  customerProfile: LinkedCustomerProfile | null;
  currentRole: UserRole;
  isAuthenticated: boolean;
  isLoadingAuth: boolean;
  login: (email: string, password: string) => Promise<User>;
  registerCustomer: (payload: {
    name: string;
    email: string;
    password: string;
    company_name?: string;
    phone?: string;
    billing_address?: string;
  }) => Promise<void>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
  isAdmin: boolean;
  isStaff: boolean;
  isCustomer: boolean;
  canConfigureDiscountsAndTaxes: boolean;
  canCreateStaffAccounts: boolean;
  canManageQuotations: boolean;
  canTriggerBillingRun: boolean;
}

const FALLBACK_GUEST_USER: User = {
  id: 'guest',
  name: 'Guest User',
  email: '',
  role: 'CUSTOMER',
  createdAt: '',
};

function mapBackendUser(u: BackendUser): User {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: (u.role?.toUpperCase() || 'CUSTOMER') as UserRole,
    createdAt: u.created_at,
  };
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [authenticatedUser, setAuthenticatedUser] = useState<User | null>(null);
  const [customerProfile, setCustomerProfile] = useState<LinkedCustomerProfile | null>(null);
  const [isLoadingAuth, setIsLoadingAuth] = useState(true);

  const refreshSession = useCallback(async () => {
    const token = getStoredAccessToken();
    if (!token) {
      setAuthenticatedUser(null);
      setCustomerProfile(null);
      setIsLoadingAuth(false);
      return;
    }

    try {
      const res = await apiRequest<{
        user?: BackendUser;
        data?: { user?: BackendUser; customer?: LinkedCustomerProfile | null };
      }>('/auth/me');
      const rawUser = res.data?.user ?? res.user;
      if (!rawUser) {
        clearStoredTokens();
        setAuthenticatedUser(null);
        setCustomerProfile(null);
      } else {
        setAuthenticatedUser(mapBackendUser(rawUser));
        setCustomerProfile(res.data?.customer ?? null);
      }
    } catch {
      clearStoredTokens();
      setAuthenticatedUser(null);
      setCustomerProfile(null);
    } finally {
      setIsLoadingAuth(false);
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  const login = useCallback(async (email: string, password: string): Promise<User> => {
    const res = await apiRequest<{
      access_token: string;
      refresh_token?: string;
      user: BackendUser;
    }>('/auth/login', {
      method: 'POST',
      skipAuth: true,
      body: JSON.stringify({ email, password }),
    });

    setStoredTokens(res.access_token, res.refresh_token);
    const mapped = mapBackendUser(res.user);
    setAuthenticatedUser(mapped);
    await refreshSession();
    return mapped;
  }, [refreshSession]);

  const registerCustomer = useCallback(
    async (payload: {
      name: string;
      email: string;
      password: string;
      company_name?: string;
      phone?: string;
      billing_address?: string;
    }) => {
      await apiRequest('/auth/register', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({ ...payload, role: 'CUSTOMER' }),
      });
    },
    []
  );

  const logout = useCallback(async () => {
    try {
      if (getStoredAccessToken()) {
        await apiRequest('/auth/logout', {
          method: 'POST',
          body: JSON.stringify({ refresh_token: getStoredRefreshToken() }),
        });
      }
    } catch {
      // Clear local session regardless of network failure
    } finally {
      clearStoredTokens();
      setAuthenticatedUser(null);
      setCustomerProfile(null);
    }
  }, []);

  const currentUser = authenticatedUser ?? FALLBACK_GUEST_USER;
  const currentRole = currentUser.role;
  const isAuthenticated = Boolean(authenticatedUser);

  const isAdmin = currentRole === 'ADMIN';
  const isStaff = currentRole === 'STAFF';
  const isCustomer = currentRole === 'CUSTOMER';

  const canConfigureDiscountsAndTaxes = isAdmin;
  const canCreateStaffAccounts = isAdmin;
  const canManageQuotations = isAdmin || isStaff;
  const canTriggerBillingRun = isAdmin || isStaff;

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        authenticatedUser,
        customerProfile,
        currentRole,
        isAuthenticated,
        isLoadingAuth,
        login,
        registerCustomer,
        logout,
        refreshSession,
        isAdmin,
        isStaff,
        isCustomer,
        canConfigureDiscountsAndTaxes,
        canCreateStaffAccounts,
        canManageQuotations,
        canTriggerBillingRun,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
