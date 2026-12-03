'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Sidebar } from './Sidebar';
import { Navbar } from './Navbar';
import { NotificationPanel, NotificationItem } from './NotificationPanel';
import { RequireAuth } from '@/components/auth/RequireAuth';
import { UserRole } from '@/types/auth';
import { useAuth } from '@/contexts/AuthContext';
import { apiRequest, BackendNotification } from '@/lib/api';

interface DashboardShellProps {
  children: React.ReactNode;
  allowedRoles?: UserRole[];
}

function formatNotificationTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Recently';
  const diffSec = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function DashboardShell({ children, allowedRoles }: DashboardShellProps) {
  const { isAuthenticated } = useAuth();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  const loadNotifications = useCallback(async () => {
    if (!isAuthenticated) {
      setNotifications([]);
      return;
    }
    try {
      const data = await apiRequest<BackendNotification[]>('/notifications?limit=25');
      setNotifications(
        data.map((n) => ({
          id: n.id,
          title: n.title,
          message: n.message,
          type: n.type,
          time: formatNotificationTime(n.created_at),
          read: n.is_read,
        }))
      );
    } catch {
      // Non-blocking header poll
    }
  }, [isAuthenticated]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  const handleMarkAsRead = async (id: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, read: true } : n))
    );
    try {
      await apiRequest(`/notifications/${id}/read`, { method: 'PATCH' });
    } catch {
      await loadNotifications();
    }
  };

  const handleMarkAllAsRead = async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    try {
      await apiRequest('/notifications/mark-all-read', { method: 'POST' });
    } catch {
      await loadNotifications();
    }
  };

  const handleClearAll = async () => {
    setNotifications([]);
    try {
      await apiRequest('/notifications/clear', { method: 'DELETE' });
    } catch {
      await loadNotifications();
    }
  };

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <RequireAuth allowedRoles={allowedRoles}>
      <div className="flex min-h-screen bg-ivory text-espresso">
        {/* Dark Espresso Sidebar */}
        <Sidebar
          isOpen={isSidebarOpen}
          onClose={() => setIsSidebarOpen(false)}
        />

        {/* Main Workspace (Warm Ivory) */}
        <div className="flex-1 flex flex-col min-w-0 min-h-screen">
          <Navbar
            onToggleSidebar={() => setIsSidebarOpen(!isSidebarOpen)}
            onOpenNotifications={() => {
              setIsNotificationsOpen(true);
              loadNotifications();
            }}
            unreadCount={unreadCount}
          />

          <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto w-full">
            {children}
          </main>
        </div>

        {/* Slide-out Notifications Panel */}
        <NotificationPanel
          isOpen={isNotificationsOpen}
          onClose={() => setIsNotificationsOpen(false)}
          notifications={notifications}
          onMarkAsRead={handleMarkAsRead}
          onMarkAllAsRead={handleMarkAllAsRead}
          onClearAll={handleClearAll}
        />
      </div>
    </RequireAuth>
  );
}
