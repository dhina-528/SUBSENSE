'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  ShieldCheck,
  Users,
  Lock,
  UserPlus,
  RefreshCw,
} from 'lucide-react';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { Button } from '@/components/ui/Button';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Modal } from '@/components/ui/Modal';
import { FeedbackBanner } from '@/components/ui/FeedbackBanner';
import { formatDate } from '@/lib/formatters';
import { useAuth } from '@/contexts/AuthContext';
import { apiRequest, BackendUser } from '@/lib/api';

type SettingsTab = 'organization' | 'team' | 'security';

export default function SettingsPage() {
  const { currentUser, currentRole, isAdmin } = useAuth();
  const [activeTab, setActiveTab] = useState<SettingsTab>('organization');

  // Team / RBAC state (Admin only)
  const [users, setUsers] = useState<BackendUser[]>([]);
  const [isLoadingUsers, setIsLoadingUsers] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Create Staff Modal
  const [isStaffModalOpen, setIsStaffModalOpen] = useState(false);
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [staffRole, setStaffRole] = useState<'STAFF' | 'ADMIN'>('STAFF');
  const [staffError, setStaffError] = useState<string | null>(null);
  const [isCreatingStaff, setIsCreatingStaff] = useState(false);

  // Company profile (local persistent display prefs for non-auth metadata)
  const [orgName, setOrgName] = useState('SUBSENSE Enterprise Operations');
  const [supportEmail, setSupportEmail] = useState('billing@subsense.io');
  const [fiscalCurrency, setFiscalCurrency] = useState('USD');

  const loadUsers = useCallback(async () => {
    if (!isAdmin) return;
    setIsLoadingUsers(true);
    setErrorMessage(null);
    try {
      const res = await apiRequest<{ data?: BackendUser[] } | BackendUser[]>('/auth/users');
      setUsers(Array.isArray(res) ? res : (res.data ?? []));
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to load RBAC user directory.'
      );
    } finally {
      setIsLoadingUsers(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setStaffError(null);
    if (!staffName.trim() || !staffEmail.trim()) {
      setStaffError('Name and email are required.');
      return;
    }
    if (staffPassword.length <= 8) {
      setStaffError('Password must be strictly longer than 8 characters (9+ chars with upper, lower, digit, and special character).');
      return;
    }
    setIsCreatingStaff(true);
    try {
      const res = await apiRequest<{ user?: BackendUser; data?: BackendUser } | BackendUser>(
        '/auth/register-staff',
        {
          method: 'POST',
          body: JSON.stringify({
            name: staffName.trim(),
            email: staffEmail.trim(),
            password: staffPassword,
            role: staffRole,
          }),
        }
      );
      const created = 'email' in res ? res : (res.user ?? res.data);
      setIsStaffModalOpen(false);
      setStaffName('');
      setStaffEmail('');
      setStaffPassword('');
      setSuccessMessage(
        created
          ? `Provisioned ${created.role} account for ${created.email}.`
          : 'Provisioned staff account.'
      );
      await loadUsers();
    } catch (err) {
      setStaffError(err instanceof Error ? err.message : 'Failed to create staff account.');
    } finally {
      setIsCreatingStaff(false);
    }
  };

  const handleToggleUserStatus = async (user: BackendUser) => {
    try {
      await apiRequest(`/auth/users/${user.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: !user.is_active }),
      });
      setSuccessMessage(
        `${user.email} is now ${!user.is_active ? 'ACTIVE' : 'DISABLED'}.`
      );
      await loadUsers();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to update user status.'
      );
    }
  };

  const handleChangeUserRole = async (
    user: BackendUser,
    nextRole: 'ADMIN' | 'STAFF' | 'CUSTOMER'
  ) => {
    if (user.role === nextRole) return;
    try {
      await apiRequest(`/auth/users/${user.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ role: nextRole }),
      });
      setSuccessMessage(`Updated role for ${user.email} to ${nextRole}.`);
      await loadUsers();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to update user role.');
    }
  };

  return (
    <DashboardShell>
      <div className="space-y-6 animate-in fade-in duration-200">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-blush">
          <div>
            <h1 className="text-2xl font-extrabold text-espresso tracking-tight">
              Workspace Settings &amp; RBAC Governance
            </h1>
            <p className="text-xs text-stone-grey mt-1">
              Manage authenticated session profile, organization defaults, password policy, and role-based user access.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <StatusBadge status={currentRole} />
          </div>
        </div>

        {errorMessage && (
          <FeedbackBanner
            variant="error"
            title="Settings API Error"
            message={errorMessage}
            onDismiss={() => setErrorMessage(null)}
            onRetry={loadUsers}
          />
        )}
        {successMessage && (
          <FeedbackBanner
            variant="success"
            message={successMessage}
            onDismiss={() => setSuccessMessage(null)}
          />
        )}

        {/* Navigation Tabs */}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => setActiveTab('organization')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
              activeTab === 'organization'
                ? 'bg-crimson text-white'
                : 'bg-white border border-blush text-espresso hover:bg-ivory'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" /> Organization &amp; Profile
          </button>
          {isAdmin && (
            <button
              onClick={() => setActiveTab('team')}
              className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                activeTab === 'team'
                  ? 'bg-crimson text-white'
                  : 'bg-white border border-blush text-espresso hover:bg-ivory'
              }`}
            >
              <Users className="w-3.5 h-3.5" /> Team &amp; RBAC Users ({users.length})
            </button>
          )}
          <button
            onClick={() => setActiveTab('security')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
              activeTab === 'security'
                ? 'bg-crimson text-white'
                : 'bg-white border border-blush text-espresso hover:bg-ivory'
            }`}
          >
            <Lock className="w-3.5 h-3.5" /> Security &amp; Password Policy
          </button>
        </div>

        {/* Organization & Profile Section */}
        {activeTab === 'organization' && (
          <div id="company-info" className="grid grid-cols-1 lg:grid-cols-2 gap-6 scroll-mt-20">
            <div className="editorial-card rounded-xl p-5 space-y-4">
              <div className="flex items-center gap-2 pb-3 border-b border-blush/60">
                <ShieldCheck className="w-4 h-4 text-crimson" />
                <h2 className="text-sm font-bold text-espresso uppercase tracking-wider">
                  Authenticated Identity
                </h2>
              </div>
              <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between py-2 border-b border-blush/50">
                  <span className="text-stone-grey">Full Name</span>
                  <span className="font-bold text-espresso">{currentUser.name}</span>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-blush/50">
                  <span className="text-stone-grey">Email Address</span>
                  <span className="font-mono text-espresso">{currentUser.email}</span>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-blush/50">
                  <span className="text-stone-grey">Assigned Role</span>
                  <StatusBadge status={currentRole} size="sm" />
                </div>
                <div className="flex items-center justify-between py-2">
                  <span className="text-stone-grey">Tenant Attribution</span>
                  <span className="font-semibold text-espresso">Team SENTINELS · KGiSL Institute of Technology</span>
                </div>
              </div>
            </div>

            <div className="editorial-card rounded-xl p-5 space-y-4">
              <div className="flex items-center gap-2 pb-3 border-b border-blush/60">
                <Building2 className="w-4 h-4 text-burgundy" />
                <h2 className="text-sm font-bold text-espresso uppercase tracking-wider">
                  Billing Entity Configuration
                </h2>
              </div>
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-espresso mb-1">Platform Organization</label>
                  <input
                    type="text"
                    value={orgName}
                    onChange={(e) => setOrgName(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-ivory border border-blush rounded-lg text-espresso"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-espresso mb-1">Finance Contact Email</label>
                    <input
                      type="email"
                      value={supportEmail}
                      onChange={(e) => setSupportEmail(e.target.value)}
                      className="w-full px-3 py-2 text-xs bg-ivory border border-blush rounded-lg text-espresso"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-espresso mb-1">Base Ledger Currency</label>
                    <input
                      type="text"
                      value={fiscalCurrency}
                      onChange={(e) => setFiscalCurrency(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono bg-ivory border border-blush rounded-lg text-espresso"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Admin User Directory & RBAC Section */}
        {activeTab === 'team' && isAdmin && (
          <div className="editorial-card rounded-xl overflow-hidden">
            <div className="p-4 border-b border-blush flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-espresso uppercase tracking-wider">
                  RBAC User Access Directory
                </h2>
                <p className="text-[11px] text-stone-grey mt-0.5">
                  Admin-only team provisioning (`POST /auth/register-staff`) and role/status control.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" onClick={loadUsers} className="gap-1.5">
                  <RefreshCw className="w-3.5 h-3.5" /> Refresh
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    setStaffError(null);
                    setIsStaffModalOpen(true);
                  }}
                  className="gap-1.5"
                >
                  <UserPlus className="w-3.5 h-3.5" /> Provision Staff
                </Button>
              </div>
            </div>

            {isLoadingUsers ? (
              <div className="p-8 text-center text-xs text-stone-grey">Loading team accounts...</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-ivory/70 border-b border-blush text-stone-grey font-bold text-[10.5px] uppercase">
                      <th className="py-3 px-4">User</th>
                      <th className="py-3 px-4">Role</th>
                      <th className="py-3 px-4">Created</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Governance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-blush/50">
                    {users.map((u) => (
                      <tr key={u.id} className="hover:bg-ivory/50">
                        <td className="py-3 px-4">
                          <p className="font-bold text-espresso">{u.name}</p>
                          <p className="text-[10.5px] font-mono text-stone-grey">{u.email}</p>
                        </td>
                        <td className="py-3 px-4">
                          <select
                            value={u.role}
                            onChange={(e) =>
                              handleChangeUserRole(
                                u,
                                e.target.value as 'ADMIN' | 'STAFF' | 'CUSTOMER'
                              )
                            }
                            className="px-2 py-1 text-xs font-semibold bg-ivory border border-blush rounded"
                          >
                            <option value="ADMIN">ADMIN</option>
                            <option value="STAFF">STAFF</option>
                            <option value="CUSTOMER">CUSTOMER</option>
                          </select>
                        </td>
                        <td className="py-3 px-4 font-mono text-stone-grey-dark">
                          {formatDate(u.created_at)}
                        </td>
                        <td className="py-3 px-4">
                          <StatusBadge status={u.is_active ? 'ACTIVE' : 'INACTIVE'} size="sm" />
                        </td>
                        <td className="py-3 px-4 text-right">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleToggleUserStatus(u)}
                            className="text-xs"
                          >
                            {u.is_active ? 'Deactivate' : 'Activate'}
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Security & Password Policy Section */}
        {activeTab === 'security' && (
          <div id="password-policy" className="editorial-card rounded-xl p-5 space-y-4 scroll-mt-20">
            <div className="flex items-center gap-2 pb-3 border-b border-blush/60">
              <Lock className="w-4 h-4 text-crimson" />
              <h2 className="text-sm font-bold text-espresso uppercase tracking-wider">
                Enforced Authentication &amp; Password Policy
              </h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="p-4 rounded-lg bg-ivory border border-blush space-y-2">
                <p className="font-bold text-espresso">Strict Credential Validation</p>
                <ul className="list-disc pl-4 space-y-1 text-stone-grey-dark">
                  <li>Password length strictly greater than 8 characters (9+ characters minimum)</li>
                  <li>At least one uppercase letter (`A-Z`) and one lowercase letter (`a-z`)</li>
                  <li>At least one numeric digit (`0-9`)</li>
                  <li>At least one special symbol (`!@#$%^&*...`)</li>
                </ul>
              </div>
              <div className="p-4 rounded-lg bg-ivory border border-blush space-y-2">
                <p className="font-bold text-espresso">JWT &amp; RBAC Isolation</p>
                <ul className="list-disc pl-4 space-y-1 text-stone-grey-dark">
                  <li>Signed HS256 access &amp; refresh tokens with explicit token purpose verification</li>
                  <li>Public sign-up creates strictly `CUSTOMER` accounts</li>
                  <li>Only `ADMIN` users can create `STAFF`/`ADMIN` accounts or configure Taxes &amp; Discounts</li>
                  <li>`CUSTOMER` accounts are automatically tenant-scoped on subscriptions, invoices, and payments</li>
                </ul>
              </div>
            </div>
          </div>
        )}

        <Modal
          isOpen={isStaffModalOpen}
          onClose={() => setIsStaffModalOpen(false)}
          title="Provision Staff or Admin Account"
          subtitle="Restricted to Admin users via /api/v1/auth/register-staff"
        >
          <form onSubmit={handleCreateStaff} className="space-y-4">
            {staffError && <FeedbackBanner variant="error" message={staffError} />}
            <div>
              <label className="block text-xs font-semibold text-espresso mb-1">Full Name *</label>
              <input
                type="text"
                required
                value={staffName}
                onChange={(e) => setStaffName(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-ivory border border-blush rounded-lg"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-espresso mb-1">Email *</label>
                <input
                  type="email"
                  required
                  value={staffEmail}
                  onChange={(e) => setStaffEmail(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-ivory border border-blush rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-espresso mb-1">Role *</label>
                <select
                  value={staffRole}
                  onChange={(e) => setStaffRole(e.target.value as 'STAFF' | 'ADMIN')}
                  className="w-full px-3 py-2 text-xs bg-ivory border border-blush rounded-lg"
                >
                  <option value="STAFF">STAFF</option>
                  <option value="ADMIN">ADMIN</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-espresso mb-1">
                Initial Password (&gt; 8 chars, upper, lower, number, special) *
              </label>
              <input
                type="password"
                required
                value={staffPassword}
                onChange={(e) => setStaffPassword(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-ivory border border-blush rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-blush">
              <Button type="button" variant="outline" size="sm" onClick={() => setIsStaffModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm" disabled={isCreatingStaff}>
                {isCreatingStaff ? 'Provisioning...' : 'Create Account'}
              </Button>
            </div>
          </form>
        </Modal>
      </div>
    </DashboardShell>
  );
}
