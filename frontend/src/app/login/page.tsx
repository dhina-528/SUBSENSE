'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Lock, Mail, User as UserIcon, Building2, CheckCircle2, XCircle, ArrowRight } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { SubsenseLogo } from '@/components/ui/SubsenseLogo';
import { Button } from '@/components/ui/Button';
import { FeedbackBanner } from '@/components/ui/FeedbackBanner';
import { validatePasswordPolicy } from '@/lib/validation';
import { apiRequest, ApiError } from '@/lib/api';

type AuthMode = 'login' | 'register' | 'forgot' | 'reset';

export default function LoginPage() {
  const router = useRouter();
  const { isAuthenticated, isLoadingAuth, login, registerCustomer } = useAuth();

  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [billingAddress, setBillingAddress] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [devResetHint, setDevResetHint] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isLoadingAuth && isAuthenticated) {
      router.replace('/');
    }
  }, [isLoadingAuth, isAuthenticated, router]);

  const policyTarget = mode === 'reset' ? newPassword : password;
  const policyCheck = validatePasswordPolicy(policyTarget);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSubmitting(true);

    try {
      if (mode === 'login') {
        const user = await login(email.trim(), password);
        router.replace(user.role === 'CUSTOMER' ? '/subscriptions' : '/');
        return;
      }

      if (mode === 'register') {
        if (!policyCheck.isValid) {
          setError('Password must be >8 characters with uppercase, lowercase, number (0-9), and special character.');
          return;
        }
        await registerCustomer({
          name: name.trim(),
          email: email.trim(),
          password,
          company_name: companyName.trim() || undefined,
          billing_address: billingAddress.trim() || undefined,
        });
        setSuccess('Account created successfully. You may now sign in.');
        setMode('login');
        setPassword('');
        return;
      }

      if (mode === 'forgot') {
        const res = await apiRequest<{
          message: string;
          data?: { dev_reset_token?: string };
        }>('/auth/forgot-password', {
          method: 'POST',
          skipAuth: true,
          body: JSON.stringify({ email: email.trim() }),
        });
        const token = res.data?.dev_reset_token ?? null;
        setDevResetHint(token);
        if (token) setResetToken(token);
        setSuccess(
          token
            ? 'Development reset token generated (SMTP email delivery is disabled in dev).'
            : res.message
        );
        setMode('reset');
        return;
      }

      if (mode === 'reset') {
        if (!policyCheck.isValid) {
          setError('New password must be >8 characters with uppercase, lowercase, number (0-9), and special character.');
          return;
        }
        const res = await apiRequest<{ message: string }>('/auth/reset-password', {
          method: 'POST',
          skipAuth: true,
          body: JSON.stringify({
            email: email.trim(),
            token: resetToken.trim(),
            new_password: newPassword,
          }),
        });
        setSuccess(res.message);
        setMode('login');
        setPassword('');
        setNewPassword('');
        setDevResetHint(null);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.detail);
      } else {
        setError('Unable to reach SUBSENSE API server. Ensure the backend is running.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-ivory flex flex-col lg:flex-row">
      {/* Left Brand Panel */}
      <div className="lg:w-5/12 bg-[#27201E] text-ivory p-8 lg:p-12 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-[#E8DAD5]/10">
        <div>
          <SubsenseLogo size="lg" variant="dark" />
          <div className="mt-10 space-y-4">
            <span className="inline-block px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-widest bg-burgundy text-blush border border-crimson/40">
              Enterprise Billing &amp; Intelligence
            </span>
            <h1 className="text-3xl lg:text-4xl font-extrabold tracking-tight leading-tight">
              Turn Every Subscription Into Intelligent Revenue.
            </h1>
            <p className="text-xs sm:text-sm text-stone-grey leading-relaxed max-w-md">
              Unified B2B subscription lifecycles, automated recurring invoicing, renewal automation,
              and deterministic revenue intelligence.
            </p>
          </div>
        </div>

        {process.env.NODE_ENV !== 'production' &&
          process.env.NEXT_PUBLIC_APP_ENV !== 'production' && (
          <div className="mt-10 pt-6 border-t border-white/10 space-y-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-stone-grey">
              Local Development Seed Credentials
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 gap-2 text-[11px]">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setEmail('admin@subsense.io');
                  setPassword('Admin@Subsense123');
                  setError(null);
                }}
                className="text-left px-3 py-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 transition-colors cursor-pointer"
              >
                <span className="font-bold text-crimson">ADMIN:</span>{' '}
                <span className="font-mono text-ivory/90">admin@subsense.io</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setEmail('staff@subsense.io');
                  setPassword('Staff@Subsense123');
                  setError(null);
                }}
                className="text-left px-3 py-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 transition-colors cursor-pointer"
              >
                <span className="font-bold text-blush">STAFF:</span>{' '}
                <span className="font-mono text-ivory/90">staff@subsense.io</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setEmail('customer@apexlogistics.com');
                  setPassword('Client@Subsense123');
                  setError(null);
                }}
                className="text-left px-3 py-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 transition-colors cursor-pointer"
              >
                <span className="font-bold text-stone-grey-light">CUSTOMER:</span>{' '}
                <span className="font-mono text-ivory/90">customer@apexlogistics.com</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Right Form Workspace */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md editorial-card rounded-2xl p-6 sm:p-8 space-y-5">
          <div>
            <h2 className="text-xl font-extrabold text-espresso">
              {mode === 'login' && 'Sign In to SUBSENSE'}
              {mode === 'register' && 'Create Customer Account'}
              {mode === 'forgot' && 'Request Password Reset'}
              {mode === 'reset' && 'Reset Your Password'}
            </h2>
            <p className="text-xs text-stone-grey mt-1">
              {mode === 'login' && 'Enter your registered email and password to continue.'}
              {mode === 'register' && 'Register a self-service customer portal account.'}
              {mode === 'forgot' && 'Generate a signed 15-minute password reset token.'}
              {mode === 'reset' && 'Enter your reset token and new compliant password.'}
            </p>
          </div>

          <FeedbackBanner type="error" message={error} onDismiss={() => setError(null)} />
          <FeedbackBanner type="success" message={success} onDismiss={() => setSuccess(null)} />

          {devResetHint && mode === 'reset' && (
            <div className="p-3 rounded-lg bg-ivory border border-blush text-[11px] font-mono break-all text-espresso">
              <span className="font-bold text-crimson block mb-1">Dev Reset Token:</span>
              {devResetHint}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4 text-xs">
            {mode === 'register' && (
              <>
                <div>
                  <label className="block font-semibold text-espresso mb-1">Full Name</label>
                  <div className="relative">
                    <UserIcon className="w-3.5 h-3.5 text-stone-grey absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Elena Rostova"
                      className="w-full pl-9 pr-3 py-2 rounded-lg border border-blush bg-white text-espresso focus:outline-none focus:border-crimson"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-espresso mb-1">Company Name</label>
                    <div className="relative">
                      <Building2 className="w-3.5 h-3.5 text-stone-grey absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={companyName}
                        onChange={(e) => setCompanyName(e.target.value)}
                        placeholder="Lumina Studio"
                        className="w-full pl-9 pr-3 py-2 rounded-lg border border-blush bg-white text-espresso focus:outline-none focus:border-crimson"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block font-semibold text-espresso mb-1">Billing Address</label>
                    <input
                      type="text"
                      value={billingAddress}
                      onChange={(e) => setBillingAddress(e.target.value)}
                      placeholder="108 Mercer St, NY"
                      className="w-full px-3 py-2 rounded-lg border border-blush bg-white text-espresso focus:outline-none focus:border-crimson"
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="block font-semibold text-espresso mb-1">Email Address</label>
              <div className="relative">
                <Mail className="w-3.5 h-3.5 text-stone-grey absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@subsense.io"
                  className="w-full pl-9 pr-3 py-2 rounded-lg border border-blush bg-white text-espresso focus:outline-none focus:border-crimson"
                />
              </div>
            </div>

            {mode === 'reset' && (
              <div>
                <label className="block font-semibold text-espresso mb-1">Reset Token</label>
                <input
                  type="text"
                  required
                  value={resetToken}
                  onChange={(e) => setResetToken(e.target.value)}
                  placeholder="Paste signed reset token"
                  className="w-full px-3 py-2 rounded-lg border border-blush bg-white text-espresso font-mono focus:outline-none focus:border-crimson"
                />
              </div>
            )}

            {mode !== 'forgot' && (
              <div>
                <label className="block font-semibold text-espresso mb-1">
                  {mode === 'reset' ? 'New Password' : 'Password'}
                </label>
                <div className="relative">
                  <Lock className="w-3.5 h-3.5 text-stone-grey absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    value={mode === 'reset' ? newPassword : password}
                    onChange={(e) =>
                      mode === 'reset' ? setNewPassword(e.target.value) : setPassword(e.target.value)
                    }
                    placeholder="•••••••••"
                    className="w-full pl-9 pr-3 py-2 rounded-lg border border-blush bg-white text-espresso focus:outline-none focus:border-crimson"
                  />
                </div>
              </div>
            )}

            {(mode === 'register' || mode === 'reset') && (
              <div className="grid grid-cols-2 gap-1.5 p-2.5 rounded-lg bg-ivory border border-blush text-[10.5px]">
                <span className="flex items-center gap-1">
                  {policyCheck.minLength ? (
                    <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                  ) : (
                    <XCircle className="w-3 h-3 text-crimson" />
                  )}
                  &gt; 8 Characters
                </span>
                <span className="flex items-center gap-1">
                  {policyCheck.hasUppercase ? (
                    <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                  ) : (
                    <XCircle className="w-3 h-3 text-crimson" />
                  )}
                  Uppercase (A-Z)
                </span>
                <span className="flex items-center gap-1">
                  {policyCheck.hasLowercase ? (
                    <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                  ) : (
                    <XCircle className="w-3 h-3 text-crimson" />
                  )}
                  Lowercase (a-z)
                </span>
                <span className="flex items-center gap-1">
                  {policyCheck.hasNumber ? (
                    <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                  ) : (
                    <XCircle className="w-3 h-3 text-crimson" />
                  )}
                  Number (0-9)
                </span>
                <span className="flex items-center gap-1">
                  {policyCheck.hasSpecialChar ? (
                    <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                  ) : (
                    <XCircle className="w-3 h-3 text-crimson" />
                  )}
                  Special Char
                </span>
              </div>
            )}

            <Button
              type="submit"
              variant="primary"
              size="md"
              isLoading={submitting}
              className="w-full crimson-glow"
            >
              <span>
                {mode === 'login' && 'Sign In'}
                {mode === 'register' && 'Create Account'}
                {mode === 'forgot' && 'Generate Reset Token'}
                {mode === 'reset' && 'Update Password'}
              </span>
              <ArrowRight className="w-4 h-4" />
            </Button>
          </form>

          <div className="pt-3 border-t border-blush flex items-center justify-between text-[11px] text-stone-grey-dark flex-wrap gap-2">
            {mode !== 'login' ? (
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                  setSuccess(null);
                }}
                className="font-semibold text-crimson hover:underline cursor-pointer"
              >
                Back to Sign In
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError(null);
                  setSuccess(null);
                }}
                className="font-semibold text-crimson hover:underline cursor-pointer"
              >
                Register Customer Account
              </button>
            )}

            {mode === 'login' && (
              <button
                type="button"
                onClick={() => {
                  setMode('forgot');
                  setError(null);
                  setSuccess(null);
                }}
                className="hover:text-espresso underline cursor-pointer"
              >
                Forgot password?
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
