import React, { useState, useEffect } from "react";
import { Key, Save, X, AlertCircle, CheckCircle2 } from "lucide-react";
import { LiquidGlassButton } from "quick-liquid/react";
import { LiquidModal } from "./LiquidModal";

interface ApiSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  triggerRef?: React.RefObject<HTMLElement | null>;
}

export const ApiSettingsModal: React.FC<ApiSettingsModalProps> = ({
  isOpen,
  onClose,
  triggerRef,
}) => {
  const [apiKey, setApiKey] = useState("");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (isOpen) {
      const stored = localStorage.getItem("SIH_GEMINI_API_KEY");
      if (stored) setApiKey(stored);
      setSaved(false);
    }
  }, [isOpen]);

  const handleSave = () => {
    localStorage.setItem("SIH_GEMINI_API_KEY", apiKey.trim());
    setSaved(true);
    setTimeout(() => {
      setSaved(false);
      onClose();
    }, 1500);
  };

  return (
    <LiquidModal
      isOpen={isOpen}
      onClose={onClose}
      triggerRef={triggerRef}
      ariaLabel="API Configuration (Judges)"
      maxWidthClass="max-w-md"
    >
      {/* Header */}
      <div className="bg-zinc-950/60 p-4 border-b border-white/10 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2 text-zinc-100">
          <Key className="w-5 h-5 text-amber-400" />
          <h2 className="font-bold">API Configuration (Judges)</h2>
        </div>
        <LiquidGlassButton
          onClick={onClose}
          aria-label="Close API Configuration"
          className="p-1.5 text-zinc-400 hover:text-white rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </LiquidGlassButton>
      </div>

      {/* Body */}
      <div className="p-5 space-y-4 text-sm text-zinc-300 overflow-y-auto custom-scrollbar">
        <div className="bg-amber-950/40 border border-amber-500/35 rounded-xl p-3 flex gap-3 text-amber-200/90">
          <AlertCircle className="w-5 h-5 shrink-0 text-amber-400" />
          <p className="text-xs leading-relaxed">
            <strong>Offline APK Mode:</strong> The Vercel backend proxy is unavailable in this standalone build. Please provide a valid Gemini API key to run the NLP engine locally.
          </p>
        </div>

        <div className="space-y-2">
          <label className="text-xs font-bold text-zinc-400 uppercase tracking-wider block">
            Gemini API Key
          </label>
          <input
            type="password"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder="AIzaSy..."
            className="w-full bg-zinc-950/75 border border-white/15 rounded-xl px-4 py-2.5 text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-amber-400 focus:ring-1 focus:ring-amber-400 transition-all font-mono"
          />
          <p className="text-[10px] text-zinc-500 text-right">
            Keys are stored in secure local storage on this device only.
          </p>
        </div>
      </div>

      {/* Footer */}
      <div className="p-4 bg-zinc-950/60 border-t border-white/10 flex justify-end gap-3 shrink-0">
        <LiquidGlassButton
          onClick={onClose}
          className="px-4 py-2 rounded-lg text-xs font-semibold text-zinc-300 hover:text-white hover:bg-white/10 border border-white/10 transition-colors cursor-pointer"
        >
          Cancel
        </LiquidGlassButton>
        <LiquidGlassButton
          onClick={handleSave}
          disabled={!apiKey.trim() || saved}
          className={`px-5 py-2 rounded-lg text-xs font-bold flex items-center gap-2 transition-all cursor-pointer ${
            saved
              ? "bg-emerald-600 text-white border border-emerald-400/40"
              : apiKey.trim()
              ? "bg-amber-600 hover:bg-amber-500 text-white shadow-md shadow-amber-900/20 border border-amber-400/35"
              : "bg-zinc-800/60 text-zinc-500 border border-white/8 cursor-not-allowed"
          }`}
        >
          {saved ? (
            <>
              <CheckCircle2 className="w-4 h-4" />
              <span>Saved</span>
            </>
          ) : (
            <>
              <Save className="w-4 h-4" />
              <span>Save Key</span>
            </>
          )}
        </LiquidGlassButton>
      </div>
    </LiquidModal>
  );
};
