import React, { useState } from 'react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { Customer } from '../types';
import { Loader2, Database, AlertCircle, Sparkles, CheckCircle2 } from 'lucide-react';
import { LiquidGlass, LiquidGlassButton } from 'quick-liquid/react';

interface LoginProps {
  onSuccess: (customer: Customer) => void;
  onRegister: (fullName: string, aadhaarNo: string) => void;
}

export function Login({ onSuccess, onRegister }: LoginProps) {
  const [fullName, setFullName] = useState('');
  const [aadhaarNo, setAadhaarNo] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const formatAadhaar = (value: string) => {
    const cleaned = value.replace(/\D/g, '');
    const truncated = cleaned.slice(0, 12);
    const match = truncated.match(/.{1,4}/g);
    return match ? match.join(' ') : '';
  };

  const handleAadhaarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setAadhaarNo(formatAadhaar(e.target.value));
  };

  const handleDemoLogin = () => {
    const demoCustomer: Customer = {
      full_name: 'Priya Sharma',
      aadhaar_no: '4829 1049 8821',
      address: 'Flat 402, Shanti Heights, Bandra West, Mumbai 400050',
      dob: '1995-06-15',
    };
    onSuccess(demoCustomer);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    // If Supabase is not configured, seamlessly use local demo flow
    if (!isSupabaseConfigured) {
      setTimeout(() => {
        setLoading(false);
        if (fullName.trim().toLowerCase() === 'priya sharma') {
          handleDemoLogin();
        } else {
          onRegister(fullName, aadhaarNo);
        }
      }, 400);
      return;
    }

    try {
      const { data, error: dbError } = await supabase
        .from('customers')
        .select('*')
        .eq('full_name', fullName)
        .eq('aadhaar_no', aadhaarNo)
        .single();

      if (dbError && dbError.code === 'PGRST116') {
        // Not found in DB, redirect to registration
        onRegister(fullName, aadhaarNo);
      } else if (dbError) {
        throw dbError;
      } else if (data) {
        onSuccess(data as Customer);
      }
    } catch (err: any) {
      console.error('Supabase login error:', err);
      const isNetworkErr = err?.name === 'TypeError' || err?.message?.includes('fetch') || err?.message?.includes('NetworkError');
      if (isNetworkErr) {
        setError('Cannot connect to Supabase. Check your VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env, or use Quick Demo Login.');
      } else {
        setError(err.message || 'An error occurred during database lookup');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative flex items-center justify-center min-h-screen ql-ambient-backdrop p-4 text-zinc-100 select-none overflow-hidden">
      {/* Architectural backdrop layers crossing behind glass bezels */}
      <div className="pointer-events-none absolute inset-0 ql-grid-lines opacity-90" aria-hidden="true" />
      <div className="pointer-events-none absolute inset-0 ql-diagonal-beams opacity-80" aria-hidden="true" />
      <div
        className="pointer-events-none absolute -top-24 -left-24 w-96 h-96 rounded-full bg-sky-500/20 blur-3xl"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -bottom-24 -right-20 w-[28rem] h-[28rem] rounded-full bg-indigo-500/20 blur-3xl"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-[0.07]"
        aria-hidden="true"
      >
        <div className="w-[36rem] h-[36rem] rounded-full border border-sky-300/60 flex items-center justify-center">
          <div className="w-[29rem] h-[29rem] rounded-full border border-dashed border-indigo-300/70" />
        </div>
      </div>

      <LiquidGlass
        as="section"
        aria-labelledby="login-portal-heading"
        className="relative z-10 w-full max-w-md border border-white/12 shadow-2xl"
        config={{
          material: 'regular',
          appearance: 'dark',
          borderRadius: 24,
          quality: 'high',
          blur: 18,
          tintOpacity: 0.16,
          refractionStrength: 18,
          bezelWidth: 30,
          thickness: 22,
          cursorTracking: true,
          elevation: 2,
        }}
        animateIn
      >
        <div className="p-8">
          {/* Header */}
          <div className="text-center mb-6">
            <LiquidGlass
              className="inline-flex items-center justify-center w-14 h-14 mb-3 border border-sky-400/30 mx-auto"
              config={{
                material: 'clear',
                appearance: 'dark',
                borderRadius: 16,
                quality: 'medium',
                blur: 1,
                refractionStrength: 24,
                magnification: 1.35,
                chromaticAberration: 0.25,
                elevation: 1,
              }}
              jiggle={0.7}
              opticalSource={
                <div
                  className="w-full h-full"
                  style={{
                    background:
                      'radial-gradient(circle at 30% 30%, rgba(56, 189, 248, 0.55), transparent 60%), repeating-linear-gradient(45deg, rgba(14, 165, 233, 0.25) 0 4px, rgba(99, 102, 241, 0.22) 4px 8px)',
                  }}
                />
              }
            >
              <div className="w-14 h-14 flex items-center justify-center">
                <Database className="w-6 h-6 text-sky-300 drop-shadow" />
              </div>
            </LiquidGlass>
            <h2 id="login-portal-heading" className="text-2xl font-bold text-white tracking-tight">
              SignKYC Customer Portal
            </h2>
            <p className="text-sm text-zinc-300/80 mt-1">
              Sign in to start your RBI-compliant Video-CIP session
            </p>
          </div>

          {/* Supabase Status Banner */}
          {!isSupabaseConfigured ? (
            <div className="mb-5 p-3.5 bg-amber-950/45 border border-amber-700/60 rounded-xl text-xs text-amber-200 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-amber-100">Supabase in Demo Mode</p>
                <p className="mt-0.5 text-amber-200/80">
                  Database keys are not configured in{' '}
                  <code className="bg-amber-900/60 px-1 py-0.5 rounded font-mono text-[11px] text-amber-100 border border-amber-700/60">
                    .env
                  </code>
                  . You can test immediately with <strong>Demo Login</strong> or type any name.
                </p>
              </div>
            </div>
          ) : (
            <div className="mb-5 p-2.5 bg-emerald-950/45 border border-emerald-700/60 rounded-xl text-xs text-emerald-200 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
              <span>Connected to Supabase project</span>
            </div>
          )}

          {/* Main Form */}
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-zinc-200 mb-1">Full Name</label>
              <input
                type="text"
                required
                className="w-full p-2.5 bg-zinc-950/75 border border-zinc-700/70 rounded-xl focus:ring-2 focus:ring-sky-500/40 focus:border-sky-400 outline-none text-sm text-white placeholder-zinc-500 transition-colors"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Priya Sharma"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-zinc-200 mb-1">Aadhaar Number</label>
              <input
                type="text"
                required
                maxLength={14}
                className="w-full p-2.5 bg-zinc-950/75 border border-zinc-700/70 rounded-xl focus:ring-2 focus:ring-sky-500/40 focus:border-sky-400 outline-none text-sm font-mono text-white placeholder-zinc-500 transition-colors"
                value={aadhaarNo}
                onChange={handleAadhaarChange}
                placeholder="e.g. 4829 1049 8821"
              />
            </div>

            {error && (
              <div className="p-3 bg-rose-950/50 border border-rose-700/70 rounded-xl text-xs text-rose-200 space-y-2">
                <p>{error}</p>
                <button
                  type="button"
                  onClick={handleDemoLogin}
                  className="text-xs font-semibold text-sky-400 underline hover:text-sky-300 block cursor-pointer"
                >
                  Click here to bypass and continue in Demo Mode →
                </button>
              </div>
            )}

            <LiquidGlassButton
              type="submit"
              disabled={loading}
              className="w-full bg-sky-600/90 hover:bg-sky-500 text-white font-semibold py-2.5 px-4 rounded-xl flex items-center justify-center transition-colors disabled:opacity-50 text-sm shadow-lg shadow-sky-950/60 border border-sky-400/35 cursor-pointer"
            >
              {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Continue to Verification'}
            </LiquidGlassButton>
          </form>

          {/* Quick Demo Bypass Button */}
          <div className="mt-6 pt-5 border-t border-white/10 text-center">
            <LiquidGlassButton
              type="button"
              onClick={handleDemoLogin}
              glass={{
                material: 'thin',
                appearance: 'dark',
                borderRadius: 12,
                quality: 'medium',
                blur: 10,
                tintOpacity: 0.14,
                elevation: 0,
              }}
              className="w-full py-2.5 px-3 text-zinc-100 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 border border-white/12 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-sky-400" />
              <span>Quick Demo Login (Priya Sharma)</span>
            </LiquidGlassButton>
          </div>
        </div>
      </LiquidGlass>
    </div>
  );
}
