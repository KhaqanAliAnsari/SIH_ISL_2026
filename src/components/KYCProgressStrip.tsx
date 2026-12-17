import React from "react";
import { CheckCircle2, Loader2, AlertTriangle } from "lucide-react";
import { LiquidGlass, LiquidGlassButton } from "quick-liquid/react";
import { ProgressStep } from "../types";

interface KYCProgressStripProps {
  steps: ProgressStep[];
  currentStepIndex: number;
  onSelectStep: (index: number) => void;
}

export const KYCProgressStrip: React.FC<KYCProgressStripProps> = ({
  steps,
  currentStepIndex,
  onSelectStep,
}) => {
  return (
    <LiquidGlass
      className="mx-3 mb-2 ql-bar border border-white/10 select-none shrink-0 z-10 text-zinc-100"
      config={{
        material: "thin",
        appearance: "dark",
        borderRadius: 16,
        quality: "medium",
        blur: 10,
        tintOpacity: 0.16,
        refractionStrength: 14,
        bezelWidth: 22,
        thickness: 16,
        elevation: 1,
      }}
    >
      <div className="p-2.5 w-full">
        <div className="max-w-7xl mx-auto">
          {/* 7 Checkpoint Buttons */}
          <div className="flex items-stretch gap-2 overflow-x-auto pb-0.5 custom-scrollbar">
            {steps.map((step, idx) => {
              const isSelected = idx === currentStepIndex;

              if (isSelected) {
                // Current Step (Full Treatment)
                let badge = <Loader2 className="w-3.5 h-3.5 text-sky-400 animate-spin" />;
                let cardStyle =
                  "bg-sky-950/55 border-sky-400/75 text-sky-100 ring-1 ring-sky-400/30";

                if (step.status === "confirmed") {
                  badge = <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />;
                  cardStyle =
                    "bg-emerald-950/55 border-emerald-400/75 text-emerald-100 ring-1 ring-emerald-400/30";
                } else if (step.status === "needs_review") {
                  badge = <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />;
                  cardStyle =
                    "bg-amber-950/55 border-amber-400/75 text-amber-100 ring-1 ring-amber-400/30";
                } else if (step.status === "pending") {
                  badge = <span className="w-2 h-2 rounded-full bg-sky-400"></span>;
                  cardStyle = "bg-white/10 border-white/30 text-zinc-100";
                }

                return (
                  <LiquidGlassButton
                    key={step.id}
                    onClick={() => onSelectStep(idx)}
                    interactive={{ hoverScale: 1.01, hoverLift: 1.2 }}
                    className={`min-w-[160px] p-2 rounded-xl border text-left transition-colors flex flex-col justify-between cursor-pointer shadow-md shrink-0 ${cardStyle}`}
                  >
                    <div className="flex items-center justify-between mb-1 w-full">
                      <span className="text-[10px] font-mono font-bold uppercase opacity-80">
                        Step {idx + 1}
                      </span>
                      {badge}
                    </div>
                    <div className="text-xs font-bold truncate w-full">{step.label}</div>
                    <div className="text-[10px] opacity-75 truncate mt-0.5 w-full">
                      {step.description}
                    </div>
                  </LiquidGlassButton>
                );
              }

              // Minimal Treatment (Completed or Future)
              const isCompleted = step.status === "confirmed";

              return (
                <LiquidGlassButton
                  key={step.id}
                  onClick={() => onSelectStep(idx)}
                  interactive={{ hoverScale: 1.01, hoverLift: 1.2 }}
                  className={`min-w-[120px] px-3 py-2 rounded-xl border text-left transition-colors flex items-center gap-2 cursor-pointer shrink-0 ${
                    isCompleted
                      ? "bg-zinc-950/65 border-emerald-600/45 hover:bg-emerald-950/35 text-zinc-200 hover:border-emerald-500/60"
                      : "bg-zinc-950/50 border-white/8 hover:bg-white/8 text-zinc-400 hover:border-white/20 opacity-85"
                  }`}
                >
                  {isCompleted ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : (
                    <span className="w-1.5 h-1.5 rounded-full bg-zinc-500 shrink-0 ml-1"></span>
                  )}
                  <div
                    className={`text-xs truncate ${
                      isCompleted ? "font-semibold text-zinc-200" : "font-medium text-zinc-400"
                    }`}
                  >
                    {step.label}
                  </div>
                </LiquidGlassButton>
              );
            })}
          </div>
        </div>
      </div>
    </LiquidGlass>
  );
};
