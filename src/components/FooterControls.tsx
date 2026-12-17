import React from "react";
import { Save, LogOut, FileText, Tag, ShieldCheck } from "lucide-react";
import { LiquidGlass, LiquidGlassButton } from "quick-liquid/react";

interface FooterControlsProps {
  notes: string;
  onNotesChange: (notes: string) => void;
  onSaveLater: () => void;
  onEndSession: () => void;
  onSubmitAudit: () => void;
  isAllConfirmed: boolean;
  auditTriggerRef?: React.RefObject<HTMLButtonElement | null>;
}

export const FooterControls: React.FC<FooterControlsProps> = ({
  notes,
  onNotesChange,
  onSaveLater,
  onEndSession,
  onSubmitAudit,
  isAllConfirmed,
  auditTriggerRef,
}) => {
  const quickTags = [
    "Aadhaar OCR Verified",
    "Customer signed name clearly",
    "Liveness digits confirmed",
  ];

  const addTag = (tag: string) => {
    if (!notes.includes(tag)) {
      onNotesChange(notes ? `${notes} • ${tag}` : tag);
    }
  };

  return (
    <LiquidGlass
      as="footer"
      className="mx-3 mb-2.5 ql-bar border border-white/10 select-none shrink-0 z-20 text-zinc-100"
      config={{
        material: "thin",
        appearance: "dark",
        borderRadius: 16,
        quality: "medium",
        blur: 12,
        tintOpacity: 0.16,
        refractionStrength: 16,
        bezelWidth: 24,
        thickness: 18,
        elevation: 1,
      }}
    >
      <div className="w-full py-2.5 lg:py-0 lg:min-h-[3.75rem] px-3 lg:px-4 flex flex-col lg:flex-row items-center justify-between gap-3">
        {/* Official Remarks Field */}
        <div className="flex items-center gap-2 lg:gap-3 w-full lg:flex-1 max-w-2xl lg:mr-4">
          <div className="flex items-center gap-1.5 text-zinc-300 text-xs font-bold shrink-0">
            <FileText className="w-4 h-4 text-zinc-400" />
            <span className="hidden sm:inline">Official Remarks:</span>
          </div>

          <input
            type="text"
            value={notes}
            onChange={(e) => onNotesChange(e.target.value)}
            placeholder="Type official session remarks, sign clarity observations, or document notes..."
            className="w-full bg-zinc-950/70 border border-white/12 rounded-lg px-3 py-1.5 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-sky-400/60 font-sans transition-colors"
          />

          <div className="hidden xl:flex items-center gap-1.5 shrink-0">
            {quickTags.slice(0, 2).map((tag, i) => (
              <LiquidGlassButton
                key={i}
                onClick={() => addTag(tag)}
                className="px-2 py-1 rounded-lg bg-white/6 hover:bg-white/10 text-[10px] text-zinc-200 border border-white/12 flex items-center gap-1 transition-colors cursor-pointer"
              >
                <Tag className="w-2.5 h-2.5 text-sky-400" />
                <span>{tag}</span>
              </LiquidGlassButton>
            ))}
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center justify-center gap-2 lg:gap-2.5 shrink-0 w-full lg:w-auto">
          <LiquidGlassButton
            onClick={onSaveLater}
            className="px-3 py-1.5 rounded-lg bg-white/6 hover:bg-white/10 border border-white/12 text-zinc-100 font-semibold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Save className="w-3.5 h-3.5 text-zinc-400" />
            <span className="hidden sm:inline">Save &amp; Continue Later</span>
          </LiquidGlassButton>

          {/* commit_approved_kyc_button */}
          <LiquidGlassButton
            ref={auditTriggerRef}
            onClick={onSubmitAudit}
            disabled={!isAllConfirmed}
            className={`px-4 py-1.5 rounded-lg font-bold text-xs flex items-center gap-1.5 transition-all ${
              isAllConfirmed
                ? "bg-emerald-600/90 hover:bg-emerald-500 text-white cursor-pointer shadow-sm shadow-emerald-950 border border-emerald-400/35"
                : "bg-zinc-800/50 text-zinc-500 border border-white/8 cursor-not-allowed opacity-60"
            }`}
            title={
              isAllConfirmed
                ? "Submit for RBI Concurrent Audit"
                : "Confirm all KYC fields first to enable audit submission"
            }
          >
            <ShieldCheck className="w-4 h-4" />
            <span>Submit for Concurrent Audit</span>
          </LiquidGlassButton>

          <LiquidGlassButton
            onClick={onEndSession}
            className="px-3 py-1.5 rounded-lg bg-rose-950/50 hover:bg-rose-900/60 border border-rose-700/60 text-rose-200 font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5 text-rose-400" />
            <span className="hidden sm:inline">End Session</span>
          </LiquidGlassButton>
        </div>
      </div>
    </LiquidGlass>
  );
};
