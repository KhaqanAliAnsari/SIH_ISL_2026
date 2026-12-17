import React, { useEffect, useRef, useState } from "react";
import { LiquidPopover } from "quick-liquid";
import { LiquidGlass } from "quick-liquid/react";
import type { LiquidGlassConfig } from "quick-liquid/core";

interface LiquidPopoverPanelProps {
  isOpen: boolean;
  onClose: () => void;
  anchorRef?: React.RefObject<HTMLElement | null>;
  className?: string;
  origin?: string;
  borderRadius?: number;
  glassConfig?: Partial<LiquidGlassConfig>;
  children: React.ReactNode;
}

/**
 * Spring-blooming popover driven by `LiquidPopover` from `quick-liquid`,
 * keeping the motion transform on the outer wrapper and `LiquidGlass` inside.
 */
export const LiquidPopoverPanel: React.FC<LiquidPopoverPanelProps> = ({
  isOpen,
  onClose,
  anchorRef,
  className = "",
  origin = "top right",
  borderRadius = 16,
  glassConfig,
  children,
}) => {
  const [rendered, setRendered] = useState(isOpen);
  const menuRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<LiquidPopover | null>(null);
  const wasOpenRef = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const ctrl = new LiquidPopover({ origin, offsetY: -6 });
    popoverRef.current = ctrl;
    return () => {
      ctrl.destroy();
      popoverRef.current = null;
    };
  }, [origin]);

  useEffect(() => {
    if (isOpen && !rendered) {
      setRendered(true);
    }
  }, [isOpen, rendered]);

  useEffect(() => {
    let alive = true;
    const prevOpen = wasOpenRef.current;

    if (isOpen && rendered && !prevOpen && menuRef.current) {
      wasOpenRef.current = true;
      popoverRef.current?.open(menuRef.current);
    } else if (!isOpen && prevOpen && rendered && menuRef.current) {
      wasOpenRef.current = false;
      void popoverRef.current?.close(menuRef.current).then(() => {
        if (alive) setRendered(false);
      });
    } else if (!isOpen && !prevOpen && rendered) {
      setRendered(false);
    }

    return () => {
      alive = false;
    };
  }, [isOpen, rendered]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (menuRef.current?.contains(target)) return;
      if (anchorRef?.current?.contains(target)) return;
      onCloseRef.current();
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [isOpen, anchorRef]);

  if (!rendered) return null;

  return (
    <div ref={menuRef} className={className} style={{ borderRadius }}>
      <LiquidGlass
        active={rendered}
        className="w-full ql-fill border border-white/12 shadow-2xl"
        config={{
          material: "regular",
          appearance: "dark",
          borderRadius,
          quality: "medium",
          blur: 16,
          tintOpacity: 0.2,
          refractionStrength: 16,
          elevation: 2,
          ...glassConfig,
        }}
      >
        {children}
      </LiquidGlass>
    </div>
  );
};
