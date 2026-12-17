import React, { useEffect, useState } from "react";
import { X, RefreshCw, Video, User, ShieldCheck } from "lucide-react";
import { LiquidGlass, LiquidGlassButton } from "quick-liquid/react";
import { LiquidModal } from "./LiquidModal";

interface CustomerSideModalProps {
  isOpen: boolean;
  onClose: () => void;
  reSignFieldLabel: string | null;
  livenessCode: string;
  livenessMatchIndex?: number;
  isLivenessStep: boolean;
  customerName: string;
  triggerRef?: React.RefObject<HTMLElement | null>;
}

export const CustomerSideModal: React.FC<CustomerSideModalProps> = ({
  isOpen,
  onClose,
  reSignFieldLabel,
  livenessCode,
  livenessMatchIndex = 0,
  isLivenessStep,
  customerName,
  triggerRef,
}) => {
  const [showReSignNotice, setShowReSignNotice] = useState(false);

  useEffect(() => {
    if (reSignFieldLabel) {
      setShowReSignNotice(true);
      const t = setTimeout(() => {
        setShowReSignNotice(false);
      }, 5000);
      return () => clearTimeout(t);
    }
  }, [reSignFieldLabel]);

  return (
    <LiquidModal
      isOpen={isOpen}
      onClose={onClose}
      triggerRef={triggerRef}
      ariaLabel="Customer Call View Simulation"
      maxWidthClass="max-w-xl"
    >
      {/* Header */}
      <div className="p-3 bg-zinc-950/60 border-b border-white/10 flex items-center justify-between text-xs font-mono shrink-0">
        <div className="flex items-center gap-2 text-zinc-200">
          <Video className="w-4 h-4 text-emerald-400" />
          <span className="font-bold text-white">CUSTOMER CALL VIEW (SIMULATION)</span>
          <span className="text-zinc-400">• Plain Video Session</span>
        </div>
        <LiquidGlassButton
          onClick={onClose}
          aria-label="Close customer call simulation"
          className="p-1.5 hover:bg-white/10 rounded-lg text-zinc-400 hover:text-white transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </LiquidGlassButton>
      </div>

      {/* Video Canvas Simulation */}
      <div className="relative bg-zinc-950/80 border-b border-white/10 h-80 flex flex-col items-center justify-center p-4 overflow-hidden">
        <div className="pointer-events-none absolute inset-0 ql-grid-lines opacity-60" aria-hidden="true" />
        {/* Plain customer feed */}
        <div className="relative z-10 w-24 h-24 rounded-full bg-zinc-900/90 border border-white/15 flex items-center justify-center mb-3 shadow-inner">
          <User className="w-12 h-12 text-zinc-300" />
        </div>
        <p className="relative z-10 font-bold text-sm text-white">{customerName}</p>
        <p className="relative z-10 text-xs text-zinc-400 font-mono mt-1">
          Indus Apex Video Call Stream
        </p>

        {/* RE-SIGN PROMPT OVERLAY */}
        {showReSignNotice && (
          <div className="absolute top-4 inset-x-6 bg-amber-500 text-zinc-950 px-4 py-2.5 rounded-xl shadow-lg flex items-center justify-between z-20 animate-bounce">
            <div className="flex items-center gap-2">
              <RefreshCw className="w-5 h-5 shrink-0" />
              <div>
                <p className="font-bold text-xs uppercase tracking-wider">
                  PLEASE SIGN AGAIN
                </p>
                <p className="text-xs font-medium">
                  The bank official requested a re-sign for:{" "}
                  <strong>{reSignFieldLabel}</strong>
                </p>
              </div>
            </div>
            <LiquidGlassButton
              onClick={() => setShowReSignNotice(false)}
              className="px-2 py-0.5 rounded text-xs font-bold underline cursor-pointer"
            >
              Dismiss
            </LiquidGlassButton>
          </div>
        )}

        {/* LIVENESS CODE DISPLAY */}
        {isLivenessStep && (
          <LiquidGlass
            className="absolute bottom-4 inset-x-6 border border-amber-400/50 text-center z-20 shadow-lg"
            config={{
              material: "thin",
              appearance: "dark",
              borderRadius: 14,
              quality: "medium",
              blur: 10,
              tintOpacity: 0.2,
              elevation: 1,
            }}
          >
            <div className="p-3">
              <span className="text-[10px] font-mono uppercase tracking-widest text-amber-300 font-bold block mb-1">
                LIVENESS VERIFICATION CODE — SIGN THESE DIGITS IN ORDER
              </span>
              <div className="flex justify-center gap-3 font-mono font-bold text-2xl py-1">
                {livenessCode.split("").map((digit, i) => {
                  const isMatched = i < livenessMatchIndex;
                  const isActive = i === livenessMatchIndex && livenessMatchIndex < livenessCode.length;
                  return (
                    <span
                      key={i}
                      className={`w-10 h-12 rounded-lg flex items-center justify-center shadow-inner transition-all duration-300 ${
                        isMatched
                          ? "bg-emerald-950/75 border border-emerald-400/80 text-emerald-300"
                          : isActive
                          ? "bg-amber-950/75 border border-amber-400/80 text-amber-200 animate-pulse"
                          : "bg-amber-950/60 border border-amber-700/70 text-amber-300"
                      }`}
                    >
                      {digit}
                    </span>
                  );
                })}
              </div>
            </div>
          </LiquidGlass>
        )}
      </div>

      {/* Footer info */}
      <div className="p-3 bg-zinc-950/60 border-t border-white/10 text-[11px] text-zinc-400 font-mono flex justify-between items-center shrink-0">
        <span>Customer Interface: Zero-AI Plain WebRTC Video</span>
        <span className="text-emerald-400 font-bold flex items-center gap-1">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" /> End-to-End Encrypted
        </span>
      </div>
    </LiquidModal>
  );
};
