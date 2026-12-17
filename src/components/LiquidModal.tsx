import React, { useEffect, useRef, useState, useCallback } from "react";
import { LiquidGlass, useLiquidFlow } from "quick-liquid/react";
import type { LiquidGlassConfig } from "quick-liquid/core";

interface LiquidModalProps {
  isOpen: boolean;
  onClose: () => void;
  ariaLabel: string;
  triggerRef?: React.RefObject<HTMLElement | null>;
  mode?: "drop" | "flow";
  maxWidthClass?: string;
  borderRadius?: number;
  glassConfig?: Partial<LiquidGlassConfig>;
  children: React.ReactNode;
}

/**
 * Top-layer native `<dialog>` wrapper driven by QuickLiquid `useLiquidFlow`
 * with a separate inner `LiquidGlass` surface so transforms and backdrop
 * filtering never interfere with each other.
 */
export const LiquidModal: React.FC<LiquidModalProps> = ({
  isOpen,
  onClose,
  ariaLabel,
  triggerRef,
  mode,
  maxWidthClass = "max-w-md",
  borderRadius = 20,
  glassConfig,
  children,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const lastFocusedRef = useRef<HTMLElement | null>(null);
  const closingRef = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const [glassActive, setGlassActive] = useState(isOpen);

  const resolvedMode = mode ?? (triggerRef?.current ? "flow" : "drop");
  const { openFrom, closeTo, cancel } = useLiquidFlow({
    mode: resolvedMode,
    contentSelector: ".ql-modal-body",
  });

  const handleRequestClose = useCallback(() => {
    const dialog = dialogRef.current;
    if (!dialog || !dialog.open || closingRef.current) {
      setGlassActive(false);
      onCloseRef.current();
      return;
    }
    closingRef.current = true;
    const trigger = triggerRef?.current ?? lastFocusedRef.current;
    void closeTo(trigger, dialog, () => {
      if (dialog.open) dialog.close();
      closingRef.current = false;
      setGlassActive(false);
      onCloseRef.current();
    });
  }, [closeTo, triggerRef]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen) {
      setGlassActive(true);
      if (!dialog.open) {
        closingRef.current = false;
        lastFocusedRef.current =
          document.activeElement instanceof HTMLElement
            ? document.activeElement
            : null;
        const trigger = triggerRef?.current ?? lastFocusedRef.current;
        void openFrom(trigger, dialog, () => {
          if (!dialog.open) dialog.showModal();
        });
      }
    } else if (dialog.open && !closingRef.current) {
      closingRef.current = true;
      const trigger = triggerRef?.current ?? lastFocusedRef.current;
      void closeTo(trigger, dialog, () => {
        if (dialog.open) dialog.close();
        closingRef.current = false;
        setGlassActive(false);
      });
    } else if (!dialog.open) {
      setGlassActive(false);
    }
  }, [isOpen, openFrom, closeTo, triggerRef]);

  useEffect(() => {
    return () => {
      cancel();
    };
  }, [cancel]);

  return (
    <dialog
      ref={dialogRef}
      aria-label={ariaLabel}
      className={`ql-dialog w-[calc(100vw-2rem)] ${maxWidthClass} text-white select-none`}
      style={{ borderRadius }}
      onCancel={(e) => {
        e.preventDefault();
        handleRequestClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) {
          handleRequestClose();
        }
      }}
      onClose={() => {
        closingRef.current = false;
        setGlassActive(false);
        const returnTo = triggerRef?.current ?? lastFocusedRef.current;
        if (returnTo && returnTo.isConnected) {
          returnTo.focus();
        }
      }}
    >
      <LiquidGlass
        active={glassActive}
        className="w-full ql-fill border border-white/12 shadow-2xl"
        config={{
          material: "thick",
          appearance: "dark",
          borderRadius,
          quality: "medium",
          blur: 20,
          tintOpacity: 0.22,
          refractionStrength: 14,
          elevation: 2,
          ...glassConfig,
        }}
      >
        <div className="ql-modal-body flex flex-col w-full max-h-[85dvh]">
          {children}
        </div>
      </LiquidGlass>
    </dialog>
  );
};
