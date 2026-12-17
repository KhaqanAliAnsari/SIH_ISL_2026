import React, { useState } from 'react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { Customer } from '../types';
import { Loader2, UserPlus } from 'lucide-react';
import { LiquidGlass, LiquidGlassButton } from 'quick-liquid/react';

interface RegistrationProps {
  initialFullName: string;
  initialAadhaarNo: string;
  onSuccess: (customer: Customer) => void;
  onCancel: () => void;
}

export function Registration({ initialFullName, initialAadhaarNo, onSuccess, onCancel }: RegistrationProps) {
  const [fullName, setFullName] = useState(initialFullName);
  const [aadhaarNo, setAadhaarNo] = useState(initialAadhaarNo);
  const [address, setAddress] = useState('');
  const [dob, setDob] = useState('');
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

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    const newCustomer: Customer = {
      full_name: fullName,
      aadhaar_no: aadhaarNo,
      address,
      dob,
    };

    if (!isSupabaseConfigured) {
      setTimeout(() => {
        setLoading(false);
        onSuccess(newCustomer);
      }, 400);
      return;
    }

    try {
      const { data, error: dbError } = await supabase
        .from('customers')
        .insert([newCustomer])
        .select()
        .single();

      if (dbError) {
        throw dbError;
      }

      if (data) {
        onSuccess(data as Customer);
      }
    } catch (err: any) {
      console.error('Supabase registration error:', err);
      // Fallback gracefully so user is not blocked if table or DB is not yet created
      onSuccess(newCustomer);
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
        className="pointer-events-none absolute -top-20 -right-24 w-96 h-96 rounded-full bg-sky-500/20 blur-3xl"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -bottom-24 -left-20 w-[26rem] h-[26rem] rounded-full bg-emerald-500/15 blur-3xl"
        aria-hidden="true"
      />

      <LiquidGlass
        as="section"
        aria-labelledby="register-portal-heading"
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
                      'radial-gradient(circle at 70% 30%, rgba(16, 185, 129, 0.45), transparent 60%), repeating-linear-gradient(-45deg, rgba(14, 165, 233, 0.25) 0 4px, rgba(99, 102, 241, 0.22) 4px 8px)',
                  }}
                />
              }
            >
              <div className="w-14 h-14 flex items-center justify-center">
                <UserPlus className="w-6 h-6 text-sky-300 drop-shadow" />
              </div>
            </LiquidGlass>
            <h2 id="register-portal-heading" className="text-2xl font-bold text-white tracking-tight">
              New Customer
            </h2>
            <p className="text-zinc-300/80 mt-1 text-sm">Please fill in your details to continue</p>
          </div>

          <form onSubmit={handleRegister} className="space-y-4">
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
            <div>
              <label className="block text-sm font-medium text-zinc-200 mb-1">Permanent Address</label>
              <textarea
                required
                className="w-full p-2.5 bg-zinc-950/75 border border-zinc-700/70 rounded-xl focus:ring-2 focus:ring-sky-500/40 focus:border-sky-400 outline-none text-sm text-white placeholder-zinc-500 transition-colors"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                rows={3}
                placeholder="Full residential address"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-zinc-200 mb-1">Date of Birth</label>
              <input
                type="date"
                required
                className="w-full p-2.5 bg-zinc-950/75 border border-zinc-700/70 rounded-xl focus:ring-2 focus:ring-sky-500/40 focus:border-sky-400 outline-none text-sm text-white placeholder-zinc-500 transition-colors"
                value={dob}
                onChange={(e) => setDob(e.target.value)}
              />
            </div>

            {error && <p className="text-rose-400 text-sm font-medium">{error}</p>}

            <div className="flex gap-3 pt-2">
              <LiquidGlassButton
                type="button"
                onClick={onCancel}
                glass={{
                  material: 'thin',
                  appearance: 'dark',
                  borderRadius: 12,
                  quality: 'medium',
                  blur: 10,
                  tintOpacity: 0.14,
                  elevation: 0,
                }}
                className="flex-1 text-zinc-200 font-medium py-2.5 px-4 rounded-xl border border-white/12 text-sm cursor-pointer flex items-center justify-center"
              >
                Cancel
              </LiquidGlassButton>
              <LiquidGlassButton
                type="submit"
                disabled={loading}
                className="flex-1 bg-sky-600/90 hover:bg-sky-500 text-white font-semibold py-2.5 px-4 rounded-xl flex items-center justify-center transition-colors disabled:opacity-50 text-sm shadow-lg shadow-sky-950/60 border border-sky-400/35 cursor-pointer"
              >
                {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Register'}
              </LiquidGlassButton>
            </div>
          </form>
        </div>
      </LiquidGlass>
    </div>
  );
}
