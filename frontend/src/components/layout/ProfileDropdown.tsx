'use client';

import React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import {
  Settings,
  Lock,
  LogOut,
  ShieldCheck,
} from 'lucide-react';

interface ProfileDropdownProps {
  isOpen: boolean;
  onClose: () => void;
}

export function ProfileDropdown({ isOpen, onClose }: ProfileDropdownProps) {
  const router = useRouter();
  const { currentUser, currentRole, logout } = useAuth();

  if (!isOpen) return null;

  return (
    <>
      <div className="fixed inset-0 z-30" onClick={onClose} />
      <div
        className="absolute right-0 top-12 mt-2 w-72 rounded-xl py-2 z-40 animate-in fade-in zoom-in-95 duration-150"
        style={{
          background: '#EDE6DF',
          border: '1px solid #DDD0C9',
          boxShadow: '0 8px 32px rgba(53,44,41,0.18), 0 2px 8px rgba(53,44,41,0.10)',
        }}
      >
        {/* User Card */}
        <div className="px-4 py-3" style={{ borderBottom: '1px solid rgba(53,44,41,0.1)' }}>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-gradient-to-br from-burgundy to-crimson text-ivory flex items-center justify-center font-bold text-sm shadow-sm shrink-0">
              {currentUser.name.charAt(0)}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-espresso truncate">
                {currentUser.name}
              </p>
              <p className="text-[11px] text-stone-grey truncate font-mono">
                {currentUser.email}
              </p>
              <div className="mt-1 flex items-center gap-1.5">
                <span
                  className="text-[9.5px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full text-crimson"
                  style={{ background: 'rgba(217,54,69,0.10)', border: '1px solid rgba(217,54,69,0.2)' }}
                >
                  {currentRole} Role
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Active Session Status */}
        <div
          className="px-4 py-2.5 flex items-center justify-between text-[11px]"
          style={{ borderBottom: '1px solid rgba(53,44,41,0.10)', background: 'rgba(53,44,41,0.04)' }}
        >
          <span className="font-semibold text-stone-grey-dark flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
            JWT Session Active
          </span>
          <span className="text-[10px] font-mono text-stone-grey">RBAC Enforced</span>
        </div>

        {/* Navigation links */}
        <div className="p-1 text-xs">
          <Link
            href="/settings#company-info"
            onClick={onClose}
            className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-espresso transition-colors hover:bg-espresso/10"
          >
            <Settings className="w-4 h-4 text-stone-grey" />
            <span>Account Settings</span>
          </Link>
          <Link
            href="/settings#password-policy"
            onClick={onClose}
            className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-espresso transition-colors hover:bg-espresso/10"
          >
            <Lock className="w-4 h-4 text-stone-grey" />
            <span>Password &amp; Security</span>
          </Link>
          <button
            onClick={async () => {
              await logout();
              onClose();
              router.push('/login');
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-crimson hover:bg-crimson/10 transition-colors text-left cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>
    </>
  );
}
