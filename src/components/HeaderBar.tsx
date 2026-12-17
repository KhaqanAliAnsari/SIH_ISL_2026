import React from "react";
import {
  Building2,
  Video,
  AlertTriangle,
  CheckCircle2,
  UserCheck,
  Smartphone,
  Shield,
  Settings,
} from "lucide-react";
import { LiquidGlass, LiquidGlassButton, LiquidSegmented } from "quick-liquid/react";
import { SessionStatus, DemoState } from "../types";

interface HeaderBarProps {
  status: SessionStatus;
  demoState: DemoState;
  onSelectDemoState: (state: DemoState) => void;
  sessionId: string;
  timestamp: string;
  officialName: string;
  empId: string;
  branch: string;
  onOpenCustomerView: () => void;
  onOpenApiSettings: () => void;
  customerViewTriggerRef?: React.RefObject<HTMLButtonElement | null>;
  apiSettingsTriggerRef?: React.RefObject<HTMLButtonElement | null>;
}

const DEMO_OPTIONS = [
  { value: "normal_recognition" as const, label: "Normal" },
  { value: "liveness_code_step" as const, label: "Liveness" },
  { value: "low_confidence_or_escalated" as const, label: "Escalated" },
  { value: "session_complete" as const, label: "Complete" },
];

export const HeaderBar: React.FC<HeaderBarProps> = ({
  status,
  demoState,
  onSelectDemoState,
  sessionId,
  timestamp,
  officialName,
  empId,
  branch,
  onOpenCustomerView,
  onOpenApiSettings,
  customerViewTriggerRef,
  apiSettingsTriggerRef,
}) => {
  return (
    <LiquidGlass
      as="header"
      className="mx-3 mt-2.5 ql-bar border border-white/10 select-none shrink-0 z-20"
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
      <div className="w-full py-2 lg:py-0 lg:min-h-[3.75rem] px-3 lg:px-4 flex flex-wrap lg:flex-nowrap items-center justify-between gap-2">
        {/* Left: Bank Identity */}
        <div className="flex items-center gap-3">
          <div className="flex items-center justify-center w-9 h-9 rounded-xl border border-white/15 bg-white/6 text-white font-bold shadow-inner">
            <Shield className="w-5 h-5 text-sky-400" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-white text-sm tracking-tight hidden sm:block">
                INDUS APEX BANK
              </span>
              <span className="text-[10px] font-mono tracking-wider uppercase px-1.5 py-0.5 rounded-md bg-white/8 text-zinc-200 border border-white/12 font-semibold">
                V-CIP ASSIST VIEW
              </span>
            </div>
            <p className="text-xs text-zinc-400 flex items-center gap-2 font-mono mt-0.5">
              <span>
                Session ID: <span className="text-zinc-200">{sessionId}</span>
              </span>
              <span className="text-zinc-600">•</span>
              <span>{timestamp}</span>
            </p>
          </div>
        </div>

        {/* Center: Session Status & Quick Demo View */}
        <div className="flex items-center gap-3">
          {/* Status Pill (green=LIVE, amber=ESCALATED, blue=COMPLETED) */}
          <div>
            {status === "LIVE" && (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/12 text-emerald-300 border border-emerald-400/30 text-xs font-semibold">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
                <Video className="w-3.5 h-3.5" />
                <span>LIVE</span>
              </div>
            )}

            {status === "ESCALATED" && (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/12 text-amber-300 border border-amber-400/30 text-xs font-semibold">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
                <span>ESCALATED</span>
              </div>
            )}

            {status === "COMPLETED" && (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-500/12 text-sky-300 border border-sky-400/30 text-xs font-semibold">
                <CheckCircle2 className="w-3.5 h-3.5 text-sky-400" />
                <span>COMPLETED</span>
              </div>
            )}
          </div>

          {/* Demo Preset Switcher: LiquidSegmented on xl+, compact select on smaller screens */}
          <div className="hidden xl:flex items-center">
            <LiquidSegmented
              options={DEMO_OPTIONS}
              value={demoState}
              onChange={onSelectDemoState}
              ariaLabel="Demo workflow state"
              glass={false}
              hoverFollower
              stretch={0.2}
            />
          </div>

          <div className="flex xl:hidden items-center opacity-80 hover:opacity-100 transition-opacity">
            <select
              value={demoState}
              onChange={(e) => onSelectDemoState(e.target.value as DemoState)}
              className="text-[10px] bg-zinc-950/80 border border-white/12 text-zinc-300 hover:text-white rounded-lg px-2 py-1 outline-none font-mono cursor-pointer transition-colors"
              title="Demo State (Dev Mode)"
              aria-label="Demo workflow state"
            >
              <option value="normal_recognition">Demo: Normal Field</option>
              <option value="liveness_code_step">Demo: Liveness Step</option>
              <option value="low_confidence_or_escalated">Demo: Escalated</option>
              <option value="session_complete">Demo: Session Complete</option>
            </select>
          </div>
        </div>

        {/* Right: Official Name Tag & Customer View Toggle */}
        <div className="flex items-center gap-2.5">
          <LiquidGlassButton
            ref={customerViewTriggerRef}
            onClick={onOpenCustomerView}
            className="px-2.5 py-1.5 bg-white/6 hover:bg-white/10 border border-white/12 rounded-lg text-xs text-zinc-100 font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
            title="Inspect the Customer's Call Screen"
          >
            <Smartphone className="w-3.5 h-3.5 text-sky-400" />
            <span className="hidden sm:inline">Customer Screen Preview</span>
          </LiquidGlassButton>

          <LiquidGlassButton
            ref={apiSettingsTriggerRef}
            onClick={onOpenApiSettings}
            className="p-1.5 bg-white/6 hover:bg-white/10 border border-white/12 rounded-lg text-zinc-300 hover:text-amber-300 transition-colors cursor-pointer"
            title="Configure API Keys (Judges Mode)"
            aria-label="Configure API Keys"
          >
            <Settings className="w-4 h-4" />
          </LiquidGlassButton>

          <div className="text-right hidden sm:block border-l border-white/10 pl-3">
            <div className="text-xs font-bold text-white flex items-center justify-end gap-1">
              <UserCheck className="w-3.5 h-3.5 text-zinc-400" />
              <span>{officialName}</span>
              <span className="text-zinc-400 font-mono text-[11px]">
                ({empId})
              </span>
            </div>
            <div className="text-[11px] text-zinc-400 flex items-center justify-end gap-1 font-mono">
              <Building2 className="w-3 h-3 text-zinc-500" />
              <span>{branch}</span>
            </div>
          </div>
        </div>
      </div>
    </LiquidGlass>
  );
};
