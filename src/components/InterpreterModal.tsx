import React from "react";
import { UserCheck, Video, X } from "lucide-react";
import { LiquidGlassButton } from "quick-liquid/react";
import { LiquidModal } from "./LiquidModal";

interface InterpreterModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConnect: () => void;
}

export const InterpreterModal: React.FC<InterpreterModalProps> = ({
  isOpen,
  onClose,
  onConnect,
}) => {
  return (
    <LiquidModal
      isOpen={isOpen}
      onClose={onClose}
      ariaLabel="Connect Certified ISL Interpreter"
      maxWidthClass="max-w-md"
    >
      <div className="p-4 bg-zinc-950/60 text-white border-b border-white/10 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2 font-bold text-xs uppercase tracking-wider text-white">
          <UserCheck className="w-4 h-4 text-emerald-400" />
          <span>Connect Certified ISL Interpreter</span>
        </div>
        <LiquidGlassButton
          onClick={onClose}
          aria-label="Close interpreter modal"
          className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </LiquidGlassButton>
      </div>

      <div className="p-5 space-y-4">
        <p className="text-xs text-zinc-300 leading-relaxed">
          Per RBI V-CIP accessibility rules, a Level-3 certified ISL interpreter can be bridged into the live video call at any time.
        </p>

        <div className="bg-zinc-950/70 p-3.5 rounded-xl border border-white/12 flex items-center gap-3">
          <div className="w-12 h-12 rounded-xl bg-white/8 border border-white/15 text-zinc-200 flex items-center justify-center font-bold text-lg">
            <UserCheck className="w-6 h-6 text-sky-400" />
          </div>
          <div>
            <h4 className="text-xs font-bold text-white">Ananya M.</h4>
            <p className="text-[11px] text-zinc-400 font-medium">
              Level-3 Certified ISL Interpreter (#INT-104)
            </p>
            <p className="text-[10px] text-emerald-400 font-mono mt-0.5 font-bold">
              ● Available (BKC Hub)
            </p>
          </div>
        </div>
      </div>

      <div className="p-4 bg-zinc-950/60 border-t border-white/10 flex justify-end gap-2 shrink-0">
        <LiquidGlassButton
          onClick={onClose}
          className="px-3.5 py-1.5 bg-white/8 hover:bg-white/14 border border-white/12 text-zinc-200 text-xs font-medium rounded-lg transition-colors cursor-pointer"
        >
          Cancel
        </LiquidGlassButton>
        <LiquidGlassButton
          onClick={() => {
            onConnect();
            onClose();
          }}
          className="px-4 py-1.5 bg-emerald-600/90 hover:bg-emerald-500 text-white font-bold text-xs rounded-lg flex items-center gap-1.5 shadow-sm shadow-emerald-950 border border-emerald-400/35 transition-colors cursor-pointer"
        >
          <Video className="w-4 h-4" />
          <span>Bridge Interpreter Feed</span>
        </LiquidGlassButton>
      </div>
    </LiquidModal>
  );
};
