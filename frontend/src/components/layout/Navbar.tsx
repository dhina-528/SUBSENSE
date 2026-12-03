'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Menu,
  Search,
  Bell,
  Shield,
  Sparkles,
  Building2,
  ChevronRight,
  Home,
  ArrowRight,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { ProfileDropdown } from './ProfileDropdown';

interface NavbarProps {
  onToggleSidebar: () => void;
  onOpenNotifications: () => void;
  unreadCount?: number;
}

export function Navbar({
  onToggleSidebar,
  onOpenNotifications,
  unreadCount = 2,
}: NavbarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { currentUser, currentRole } = useAuth();
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);

  const searchDestinations = useMemo(() => {
    const items = [
      { label: 'Dashboard Overview', href: '/', keywords: 'overview mrr arr kpi home', roles: ['ADMIN', 'STAFF', 'CUSTOMER'] },
      { label: 'Subscriptions', href: '/subscriptions', keywords: 'sub active pause close renew', roles: ['ADMIN', 'STAFF', 'CUSTOMER'] },
      { label: 'Invoices', href: '/invoices', keywords: 'inv billing overdue draft paid', roles: ['ADMIN', 'STAFF', 'CUSTOMER'] },
      { label: 'Payments', href: '/payments', keywords: 'pay card ach transfer receipt', roles: ['ADMIN', 'STAFF', 'CUSTOMER'] },
      { label: 'Customers', href: '/customers', keywords: 'accounts client company tenant', roles: ['ADMIN', 'STAFF'] },
      { label: 'Products & Variants', href: '/products', keywords: 'catalog sku software service', roles: ['ADMIN', 'STAFF'] },
      { label: 'Subscription Plans', href: '/plans', keywords: 'tier recurring pricing billing frequency', roles: ['ADMIN', 'STAFF'] },
      { label: 'Quotations', href: '/quotations', keywords: 'quote proposal convert draft', roles: ['ADMIN', 'STAFF'] },
      { label: 'Discounts', href: '/discounts', keywords: 'promo coupon code', roles: ['ADMIN'] },
      { label: 'Taxes', href: '/taxes', keywords: 'gst vat rate compound', roles: ['ADMIN'] },
      { label: 'Analytics', href: '/analytics', keywords: 'arpa ltv revenue collection chart', roles: ['ADMIN', 'STAFF'] },
      { label: 'AI Assistant', href: '/intelligence/assistant', keywords: 'copilot ai chat intelligence', roles: ['ADMIN', 'STAFF'] },
      { label: 'Renewal Risk', href: '/intelligence/renewal-risk', keywords: 'churn risk expiry reminders', roles: ['ADMIN', 'STAFF'] },
      { label: 'Health Score', href: '/intelligence/health-score', keywords: 'health score operational', roles: ['ADMIN', 'STAFF'] },
      { label: 'Invoice Anomalies', href: '/intelligence/invoice-anomalies', keywords: 'anomaly fraud overdue duplicate', roles: ['ADMIN', 'STAFF'] },
      { label: 'Settings', href: '/settings', keywords: 'users staff rbac password policy', roles: ['ADMIN', 'STAFF', 'CUSTOMER'] },
    ].filter((i) => i.roles.includes(currentRole));

    const q = globalSearch.trim().toLowerCase();
    if (!q) return [];
    return items.filter(
      (i) => i.label.toLowerCase().includes(q) || i.keywords.toLowerCase().includes(q)
    );
  }, [globalSearch, currentRole]);

  // Generate dynamic breadcrumbs from path
  const nonRoutableSegments = new Set(['intelligence']);
  const pathSegments = pathname.split('/').filter(Boolean);
  const breadcrumbItems = pathSegments.map((segment, index) => {
    const href = '/' + pathSegments.slice(0, index + 1).join('/');
    const title = segment
      .replace(/-/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase());
    return { title, href, isRoutable: !nonRoutableSegments.has(segment) };
  });

  return (
    <header
      className="h-16 px-4 md:px-6 flex items-center justify-between sticky top-0 z-20"
      style={{
        background: '#2E2522',
        borderBottom: '1px solid rgba(232,218,213,0.10)',
        boxShadow: '0 2px 12px rgba(0,0,0,0.18)',
      }}
    >
      {/* Left: Mobile Toggle & Breadcrumbs */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          onClick={onToggleSidebar}
          className="p-2 rounded-lg text-stone-grey hover:text-ivory hover:bg-white/10 lg:hidden cursor-pointer shrink-0 transition-colors"
          aria-label="Toggle menu"
        >
          <Menu className="w-5 h-5" />
        </button>

        {/* Dynamic Breadcrumbs */}
        <nav className="flex items-center gap-1.5 text-xs text-stone-grey min-w-0">
          <Link
            href="/"
            className="flex items-center gap-1 hover:text-ivory transition-colors shrink-0"
          >
            <Home className="w-3.5 h-3.5" />
            <span className="hidden sm:inline font-medium text-stone-grey-light">Dashboard</span>
          </Link>

          {breadcrumbItems.length > 0 &&
            breadcrumbItems.map((item, idx) => (
              <React.Fragment key={item.href}>
                <ChevronRight className="w-3.5 h-3.5 text-stone-grey/40 shrink-0" />
                {idx === breadcrumbItems.length - 1 || !item.isRoutable ? (
                  <span className={idx === breadcrumbItems.length - 1 ? 'font-bold text-ivory/90 truncate' : 'text-stone-grey truncate'}>
                    {item.title}
                  </span>
                ) : (
                  <Link
                    href={item.href}
                    className="hover:text-ivory truncate transition-colors text-stone-grey"
                  >
                    {item.title}
                  </Link>
                )}
              </React.Fragment>
            ))}
        </nav>
      </div>

      {/* Right: Search, Role Badge, Notifications & Profile */}
      <div className="flex items-center gap-2.5 sm:gap-3.5 shrink-0">
        {/* Search Field */}
        <div className="relative w-44 md:w-64 hidden sm:block">
          <Search className="w-3.5 h-3.5 text-stone-grey absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={globalSearch}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && globalSearch.trim()) {
                const target = searchDestinations[0]?.href || `/subscriptions?search=${encodeURIComponent(globalSearch.trim())}`;
                router.push(target);
                setGlobalSearch('');
                setSearchFocused(false);
              }
            }}
            onChange={(e) => setGlobalSearch(e.target.value)}
            placeholder="Jump or search..."
            className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg text-ivory/80 placeholder:text-stone-grey/70 focus:outline-none focus:ring-1 focus:ring-crimson transition-colors"
            style={{
              background: 'rgba(255,255,255,0.07)',
              border: '1px solid rgba(232,218,213,0.15)',
            }}
          />
          {searchFocused && globalSearch.trim().length > 0 && (
            <div
              className="absolute right-0 top-10 w-72 rounded-xl py-1.5 z-40 shadow-xl"
              style={{
                background: '#EDE6DF',
                border: '1px solid #DDD0C9',
              }}
            >
              {searchDestinations.slice(0, 4).map((item) => (
                <button
                  key={item.href}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    router.push(item.href);
                    setGlobalSearch('');
                    setSearchFocused(false);
                  }}
                  className="w-full flex items-center justify-between px-3 py-2 text-xs text-espresso hover:bg-espresso/10 text-left cursor-pointer"
                >
                  <span className="font-semibold">{item.label}</span>
                  <ArrowRight className="w-3.5 h-3.5 text-crimson" />
                </button>
              ))}
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  router.push(`/subscriptions?search=${encodeURIComponent(globalSearch.trim())}`);
                  setGlobalSearch('');
                  setSearchFocused(false);
                }}
                className="w-full flex items-center justify-between px-3 py-2 text-xs text-crimson hover:bg-crimson/10 text-left border-t border-espresso/10 mt-1 cursor-pointer"
              >
                <span className="truncate">Find &ldquo;{globalSearch.trim()}&rdquo; in Subscriptions</span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0" />
              </button>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  router.push(`/invoices?search=${encodeURIComponent(globalSearch.trim())}`);
                  setGlobalSearch('');
                  setSearchFocused(false);
                }}
                className="w-full flex items-center justify-between px-3 py-2 text-xs text-espresso hover:bg-espresso/10 text-left cursor-pointer"
              >
                <span className="truncate">Find &ldquo;{globalSearch.trim()}&rdquo; in Invoices</span>
                <ArrowRight className="w-3.5 h-3.5 text-stone-grey shrink-0" />
              </button>
            </div>
          )}
        </div>

        {/* Role Indicator Badge */}
        <div
          className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs"
          style={{
            background: 'rgba(84,20,21,0.35)',
            border: '1px solid rgba(217,54,69,0.25)',
          }}
        >
          {currentRole === 'ADMIN' ? (
            <Shield className="w-3.5 h-3.5 text-crimson" />
          ) : currentRole === 'STAFF' ? (
            <Sparkles className="w-3.5 h-3.5 text-blush" />
          ) : (
            <Building2 className="w-3.5 h-3.5 text-stone-grey" />
          )}
          <span className="text-[10px] font-extrabold tracking-wider text-blush/90">
            {currentRole}
          </span>
        </div>

        {/* Notification Bell */}
        <button
          onClick={onOpenNotifications}
          className="relative p-2 rounded-lg text-stone-grey hover:text-ivory hover:bg-white/10 transition-colors cursor-pointer"
          aria-label="Notifications"
        >
          <Bell className="w-4 h-4" />
          {unreadCount > 0 && (
            <span
              className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-crimson"
              style={{ boxShadow: '0 0 0 2px #2E2522' }}
            />
          )}
        </button>

        {/* Separator */}
        <div className="w-px h-6 bg-white/10 hidden lg:block" />

        {/* User Profile Dropdown Button */}
        <div className="relative">
          <button
            onClick={() => setIsProfileOpen(!isProfileOpen)}
            className="flex items-center gap-2.5 pl-2 hover:opacity-90 transition-opacity cursor-pointer"
          >
            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-burgundy to-crimson text-ivory flex items-center justify-center font-bold text-xs shadow-sm shrink-0">
              {currentUser.name.charAt(0)}
            </div>
            <div className="hidden lg:block text-left text-xs">
              <p className="font-semibold text-ivory/90 leading-tight">
                {currentUser.name}
              </p>
              <p className="text-[10px] text-stone-grey font-mono">
                {currentUser.companyName || 'Brightloop Software'}
              </p>
            </div>
          </button>

          <ProfileDropdown
            isOpen={isProfileOpen}
            onClose={() => setIsProfileOpen(false)}
          />
        </div>
      </div>
    </header>
  );
}
