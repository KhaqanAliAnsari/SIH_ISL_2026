import React, { useState, useEffect, useRef } from "react";
import { Edit3, CheckCircle2, X } from "lucide-react";
import { LiquidGlassButton } from "quick-liquid/react";
import { KYCField } from "../types";
import { LiquidModal } from "./LiquidModal";

interface EditFieldModalProps {
  field: KYCField | null;
  isOpen: boolean;
  onClose: () => void;
  onSave: (fieldId: string, newValue: string) => void;
}

export const EditFieldModal: React.FC<EditFieldModalProps> = ({
  field,
  isOpen,
  onClose,
  onSave,
}) => {
  const [val, setVal] = useState("");
  const lastFieldRef = useRef<KYCField | null>(null);

  if (field) {
    lastFieldRef.current = field;
  }
  const activeField = field ?? lastFieldRef.current;

  useEffect(() => {
    if (field) {
      setVal(field.confirmedValue || field.aiValue);
    }
  }, [field]);

  return (
    <LiquidModal
      isOpen={isOpen && !!field}
      onClose={onClose}
      ariaLabel={activeField ? `Manual Override — ${activeField.label}` : "Manual Override"}
      maxWidthClass="max-w-md"
    >
      <div className="p-4 bg-zinc-950/60 text-white border-b border-white/10 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2 font-bold text-xs uppercase tracking-wider text-white">
          <Edit3 className="w-4 h-4 text-sky-400" />
          <span>Manual Override — {activeField?.label ?? ""}</span>
        </div>
        <LiquidGlassButton
          onClick={onClose}
          aria-label="Close manual override"
          className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </LiquidGlassButton>
      </div>

      <div className="p-5 space-y-4">
        <div className="text-xs text-zinc-300">
          Original AI Suggestion:{" "}
          <span className="font-mono text-white font-bold bg-zinc-950/75 px-2 py-0.5 rounded-md border border-white/12">
            {activeField?.aiValue ?? ""}
          </span>
        </div>

        <div>
          <label className="block text-xs font-bold text-zinc-200 mb-1">
            Official Approved Record Value:
          </label>
          <input
            type="text"
            value={val}
            onChange={(e) => setVal(e.target.value)}
            className="w-full bg-zinc-950/75 border border-white/15 rounded-xl p-2.5 text-xs font-mono text-white placeholder-zinc-500 focus:outline-none focus:border-sky-400 focus:ring-1 focus:ring-sky-400 font-semibold"
          />
        </div>

        <p className="text-[11px] text-zinc-400 italic">
          Note: Manual edits are logged with your official employee signature in the V-CIP audit trail.
        </p>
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
            if (activeField) {
              onSave(activeField.id, val);
            }
            onClose();
          }}
          className="px-4 py-1.5 bg-emerald-600/90 hover:bg-emerald-500 text-white font-bold text-xs rounded-lg flex items-center gap-1.5 shadow-sm shadow-emerald-950 border border-emerald-400/35 transition-colors cursor-pointer"
        >
          <CheckCircle2 className="w-4 h-4" />
          <span>Save &amp; Approve</span>
        </LiquidGlassButton>
      </div>
    </LiquidModal>
  );
};
