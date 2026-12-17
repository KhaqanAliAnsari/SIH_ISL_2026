import React, { useState, useEffect, useRef } from "react";
import { encodeNpy } from "../lib/dtwEngine";
import { saveCustomTemplate } from "../lib/templateStore";
import { Camera, X, CheckCircle2 } from "lucide-react";
import { LiquidGlassButton } from "quick-liquid/react";
import { LiquidModal } from "./LiquidModal";

interface TemplateRecorderModalProps {
  isOpen: boolean;
  onClose: () => void;
  registerFrameHandler: (handler: ((frame: Float32Array) => void) | null) => void;
  onTemplatesSaved?: () => void;
}

const TEMPLATES_PER_CLASS = 10;
const MAX_FRAMES = 40;
const RECORD_TARGET_MS = 1350;
const MIN_RECORD_FRAMES = 12;
const COUNTDOWN_SECONDS = 2;

function resampleRecordedFrames(
  samples: Array<{ vec: Float32Array; t: number }>,
  targetCount: number
): Float32Array[] {
  if (samples.length === 0) return [];
  if (samples.length === targetCount) return samples.map((s) => s.vec);

  const t0 = samples[0].t;
  const tEnd = samples[samples.length - 1].t;
  const span = tEnd - t0;
  const out: Float32Array[] = new Array(targetCount);

  let cursor = 0;
  for (let i = 0; i < targetCount; i++) {
    const pos = span > 1
      ? t0 + (i / (targetCount - 1)) * span
      : (i / (targetCount - 1)) * (samples.length - 1);

    let i0 = 0;
    let i1 = 0;
    let alpha = 0;
    if (span > 1) {
      while (cursor + 1 < samples.length && samples[cursor + 1].t < pos) cursor++;
      i0 = cursor;
      i1 = Math.min(samples.length - 1, cursor + 1);
      const dt = samples[i1].t - samples[i0].t;
      alpha = dt > 0.5 ? Math.max(0, Math.min(1, (pos - samples[i0].t) / dt)) : 0;
    } else {
      i0 = Math.floor(pos);
      i1 = Math.min(samples.length - 1, i0 + 1);
      alpha = pos - i0;
    }

    const v0 = samples[i0].vec;
    const v1 = samples[i1].vec;
    const dst = new Float32Array(v0.length);
    const inv = 1 - alpha;
    for (let d = 0; d < dst.length; d++) {
      // Never interpolate between an active hand and zeroed frames
      if (d >= 22 && ((v0[d] === 0 && v1[d] !== 0) || (v1[d] === 0 && v0[d] !== 0))) {
        dst[d] = alpha < 0.5 ? v0[d] : v1[d];
      } else {
        dst[d] = v0[d] * inv + v1[d] * alpha;
      }
    }
    out[i] = dst;
  }
  return out;
}

export const TemplateRecorderModal: React.FC<TemplateRecorderModalProps> = ({
  isOpen,
  onClose,
  registerFrameHandler,
  onTemplatesSaved,
}) => {
  const [gestureName, setGestureName] = useState("");
  const [state, setState] = useState<'IDLE' | 'COUNTDOWN' | 'RECORDING' | 'SAVED' | 'DONE'>('IDLE');
  const [recordedCount, setRecordedCount] = useState(0);
  const [countdown, setCountdown] = useState(0);
  const [frameCount, setFrameCount] = useState(0);
  const [lastSavedFile, setLastSavedFile] = useState("");
  const [saveTargetNote, setSaveTargetNote] = useState("");

  const framesRef = useRef<Array<{ vec: Float32Array; t: number }>>([]);
  const recordStartTimeRef = useRef<number>(0);
  const stateRef = useRef(state);
  // BUG 1 FIX: Mirror recordedCount in a ref so saveTemplate always reads the latest value
  const recordedCountRef = useRef(0);
  // BUG 2 FIX: Synchronous guard to prevent frames from arriving after MAX_FRAMES hit
  const savingRef = useRef(false);
  const savedAnyInSessionRef = useRef(false);
  // BUG 3 FIX: Separate refs for the countdown interval and the delay timeout
  const countdownTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const delayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  
  // Keep refs in sync
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    recordedCountRef.current = recordedCount;
  }, [recordedCount]);

  // BUG 4 FIX: Reset all state when modal closes (isOpen goes false)
  useEffect(() => {
    if (!isOpen) {
      // Clean up timers
      if (countdownTimerRef.current) {
        clearInterval(countdownTimerRef.current);
        countdownTimerRef.current = null;
      }
      if (delayTimerRef.current) {
        clearTimeout(delayTimerRef.current);
        delayTimerRef.current = null;
      }
      if (savedAnyInSessionRef.current) {
        savedAnyInSessionRef.current = false;
        onTemplatesSaved?.();
      }
      // Reset all state
      setState('IDLE');
      setRecordedCount(0);
      setFrameCount(0);
      setCountdown(0);
      setLastSavedFile("");
      setSaveTargetNote("");
      framesRef.current = [];
      savingRef.current = false;
      // Detach frame handler
      registerFrameHandler(null);
    }
  }, [isOpen, registerFrameHandler, onTemplatesSaved]);

  // Handle incoming frames from VideoPanel
  useEffect(() => {
    if (state === 'RECORDING') {
      savingRef.current = false; // Reset guard when entering RECORDING
      recordStartTimeRef.current = performance.now();
      registerFrameHandler((frame: Float32Array) => {
        // BUG 2 FIX: Bail immediately if we've already hit MAX_FRAMES
        if (savingRef.current) return;
        const now = performance.now();

        framesRef.current.push({ vec: new Float32Array(frame), t: now });
        setFrameCount(framesRef.current.length);

        const elapsedMs = now - recordStartTimeRef.current;
        if (
          framesRef.current.length >= MAX_FRAMES ||
          (elapsedMs >= RECORD_TARGET_MS && framesRef.current.length >= MIN_RECORD_FRAMES)
        ) {
          // BUG 2 FIX: Set guard SYNCHRONOUSLY before async setState
          savingRef.current = true;
          setState('SAVED');
          void saveTemplate();
        }
      });
    } else {
      registerFrameHandler(null);
    }
    return () => registerFrameHandler(null);
  }, [state, registerFrameHandler]);

  // Clear timers on unmount
  useEffect(() => {
    return () => {
      if (countdownTimerRef.current) clearInterval(countdownTimerRef.current);
      if (delayTimerRef.current) clearTimeout(delayTimerRef.current);
    };
  }, []);

  const saveTemplate = async () => {
    try {
      const samplesToSave = framesRef.current;

      // BUG 5 FIX: Guard against empty frame arrays
      if (samplesToSave.length === 0) {
        console.warn("[TemplateRecorder] saveTemplate called with 0 frames, skipping.");
        setState('IDLE');
        return;
      }

      const framesToSave = resampleRecordedFrames(samplesToSave, MAX_FRAMES);

      // BUG 1 FIX: Read from ref instead of stale closure variable
      const nextCount = recordedCountRef.current + 1;
      const num = nextCount.toString().padStart(2, "0");
      const safeName = gestureName.trim().toLowerCase().replace(/\s+/g, "_");
      const filename = `reference_${safeName}_${num}.npy`;

      const npyData = encodeNpy(framesToSave);

      // Persist in IndexedDB (offline APK / static hosting) AND sync to Express API when available
      let savedLocal = false;
      try {
        await saveCustomTemplate(filename, npyData);
        savedLocal = true;
      } catch (idbErr) {
        console.warn("[TemplateRecorder] IndexedDB save unavailable:", idbErr);
      }

      let savedRemote = false;
      try {
        const res = await fetch(`/api/templates/${filename}`, {
          method: "POST",
          headers: { "Content-Type": "application/octet-stream" },
          body: npyData,
        });
        savedRemote = res.ok;
      } catch {
        // Express backend may be unavailable in static/APK mode
      }

      if (savedLocal || savedRemote) {
        savedAnyInSessionRef.current = true;
        recordedCountRef.current = nextCount;
        setRecordedCount(nextCount);
        setLastSavedFile(filename);
        setSaveTargetNote(savedRemote && savedLocal ? "Saved to server & device" : savedRemote ? "Saved to server" : "Saved locally on device");

        if (nextCount >= TEMPLATES_PER_CLASS) {
          setState('DONE');
          onTemplatesSaved?.();
        } else {
          // BUG 3 FIX: Use delayTimerRef (setTimeout) — cleared with clearTimeout
          delayTimerRef.current = setTimeout(() => {
            setState('COUNTDOWN');
            startCountdown(0.5);
          }, 500);
        }
      } else {
        console.error("Failed to save template locally and remotely");
        setState('IDLE');
      }
    } catch (err) {
      console.error(err);
      setState('IDLE');
    }
  };

  const startCountdown = (duration: number = COUNTDOWN_SECONDS) => {
    // BUG 3 FIX: Clear both timer types correctly
    if (countdownTimerRef.current) {
      clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    if (delayTimerRef.current) {
      clearTimeout(delayTimerRef.current);
      delayTimerRef.current = null;
    }

    let timeLeft = duration;
    setCountdown(timeLeft);
    countdownTimerRef.current = setInterval(() => {
      timeLeft -= 0.1;
      setCountdown(Math.max(0, timeLeft));
      if (timeLeft <= 0) {
        if (countdownTimerRef.current) {
          clearInterval(countdownTimerRef.current);
          countdownTimerRef.current = null;
        }
        framesRef.current = []; // Clear buffer
        setFrameCount(0);
        setState('RECORDING');
      }
    }, 100);
  };

  const handleStart = () => {
    if (!gestureName.trim()) return;
    setRecordedCount(0);
    setState('COUNTDOWN');
    startCountdown();
  };

  const handleCancel = () => {
    // BUG 3 FIX: Clear both timer types with correct functions
    if (countdownTimerRef.current) {
      clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    if (delayTimerRef.current) {
      clearTimeout(delayTimerRef.current);
      delayTimerRef.current = null;
    }
    setState('IDLE');
    setRecordedCount(0);
    framesRef.current = [];
    savingRef.current = false;
  };

  return (
    <LiquidModal
      isOpen={isOpen}
      onClose={onClose}
      ariaLabel="Sign Record Mode (In-Browser)"
      maxWidthClass="max-w-[400px]"
    >
      <div className="flex items-center justify-between p-4 border-b border-white/10 bg-zinc-950/60 shrink-0">
        <h2 className="text-white font-bold flex items-center gap-2 text-sm">
          <Camera className="w-5 h-5 text-sky-400" />
          Sign Record Mode (In-Browser)
        </h2>
        <LiquidGlassButton
          onClick={onClose}
          aria-label="Close sign recorder"
          className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </LiquidGlassButton>
      </div>

      <div className="p-5 flex flex-col gap-4">
        <div className="bg-sky-500/12 border border-sky-400/30 rounded-xl p-3 text-xs text-sky-200 leading-relaxed">
          Recording directly in the browser ensures the extracted features perfectly match the live recognition model, eliminating sync bugs.
        </div>

        <div>
          <label className="text-xs font-mono text-zinc-300 block mb-1">
            Gesture Name (e.g. hello)
          </label>
          <input
            type="text"
            value={gestureName}
            onChange={(e) => setGestureName(e.target.value)}
            disabled={state !== 'IDLE' && state !== 'DONE'}
            className="w-full bg-zinc-950/75 border border-white/15 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-sky-400 disabled:opacity-50"
          />
        </div>

        <div className="h-24 flex items-center justify-center bg-zinc-950/70 rounded-xl border border-white/10 relative overflow-hidden">
          {state === 'IDLE' && (
            <span className="text-zinc-400 text-sm font-mono">
              Ready to record {TEMPLATES_PER_CLASS} variations.
            </span>
          )}

          {state === 'COUNTDOWN' && (
            <div className="text-center">
              <div className="text-amber-400 text-3xl font-black">{countdown.toFixed(1)}s</div>
              <div className="text-amber-400/70 text-[10px] uppercase font-bold tracking-widest mt-1">
                Get Ready
              </div>
            </div>
          )}

          {state === 'RECORDING' && (
            <div className="text-center w-full px-4">
              <div className="text-red-400 font-bold uppercase tracking-widest animate-pulse flex items-center justify-center gap-2 mb-2">
                <div className="w-3 h-3 rounded-full bg-red-500" />
                Recording
              </div>
              <div className="w-full h-2 bg-zinc-800 rounded-full overflow-hidden">
                <div className="h-full bg-red-500" style={{ width: `${(frameCount / MAX_FRAMES) * 100}%` }} />
              </div>
            </div>
          )}

          {state === 'SAVED' && (
            <div className="text-center">
              <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto mb-1" />
              <div className="text-emerald-300 text-xs font-mono">Saved {lastSavedFile}</div>
              {saveTargetNote && (
                <div className="text-zinc-400 text-[10px] font-mono mt-0.5">{saveTargetNote}</div>
              )}
            </div>
          )}

          {state === 'DONE' && (
            <div className="text-center">
              <CheckCircle2 className="w-8 h-8 text-sky-400 mx-auto mb-1" />
              <div className="text-sky-300 text-sm font-bold">
                All {TEMPLATES_PER_CLASS} Variations Saved &amp; Loaded!
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between mt-2">
          <span className="text-xs text-zinc-400 font-mono">
            Progress: <strong className="text-white">{recordedCount}/{TEMPLATES_PER_CLASS}</strong>
          </span>

          {state === 'IDLE' || state === 'DONE' ? (
            <LiquidGlassButton
              onClick={handleStart}
              disabled={!gestureName.trim()}
              className="bg-sky-500 hover:bg-sky-400 disabled:bg-zinc-800/60 disabled:text-zinc-500 text-black font-bold px-4 py-2 rounded-lg text-sm transition-colors cursor-pointer"
            >
              {state === 'DONE' ? "Record Another" : "Start Auto-Batch"}
            </LiquidGlassButton>
          ) : (
            <LiquidGlassButton
              onClick={handleCancel}
              className="bg-red-500/20 hover:bg-red-500/30 border border-red-400/30 text-red-300 font-bold px-4 py-2 rounded-lg text-sm transition-colors cursor-pointer"
            >
              Cancel
            </LiquidGlassButton>
          )}
        </div>
      </div>
    </LiquidModal>
  );
};
