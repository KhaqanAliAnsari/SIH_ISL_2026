import React, { useEffect, useRef, useState } from "react";
import { CheckCircle2, MessageSquare, Loader2, AlertCircle, Clock, History, X, Activity } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { LiquidScrollTrack } from "quick-liquid";
import { LiquidGlass, LiquidGlassButton } from "quick-liquid/react";
import type { PhrasedSentence, SentenceToken, SentenceEngineState } from "../types";
import { manualDispatch, getStopGestureName } from "../lib/sentenceEngine";
import { LiquidModal } from "./LiquidModal";

interface PhrasedSentenceStripProps {
  sentences: PhrasedSentence[];       // Active on-screen queue (up to 5 items)
  fullHistory?: PhrasedSentence[];     // Full conversation transcript (all sentences)
  sentenceState: SentenceEngineState;
  currentTokens: SentenceToken[];
}

export const PhrasedSentenceStrip: React.FC<PhrasedSentenceStripProps> = ({
  sentences,
  fullHistory = [],
  sentenceState,
  currentTokens,
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const logTriggerRef = useRef<HTMLButtonElement>(null);
  const logScrollRef = useRef<HTMLDivElement>(null);
  const logProgressRef = useRef<HTMLDivElement>(null);
  const [showLogModal, setShowLogModal] = useState(false);

  // Auto-scroll to the newest item on the right
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTo({
        left: scrollRef.current.scrollWidth,
        behavior: "smooth",
      });
    }
  }, [sentences, currentTokens.length, sentenceState]);

  // Spring-smoothed scroll indicator inside the Full Log modal
  useEffect(() => {
    if (!showLogModal || !logScrollRef.current || !logProgressRef.current) return;
    const track = new LiquidScrollTrack(logScrollRef.current, logProgressRef.current, {
      orientation: "horizontal",
    });
    return () => track.destroy();
  }, [showLogModal, fullHistory.length, sentences.length]);

  if (sentences.length === 0 && currentTokens.length === 0 && sentenceState === "IDLE" && fullHistory.length === 0) {
    return null;
  }

  const allLogs = fullHistory.length > 0 ? fullHistory : sentences;

  return (
    <>
      <LiquidGlass
        className="mx-3 mb-2 ql-bar border border-white/10 shadow-md text-zinc-100 shrink-0"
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
        <div className="p-3 flex flex-col gap-2 w-full">
          <div className="flex items-center justify-between text-xs font-bold text-zinc-400 uppercase tracking-wider mb-0.5">
            <div className="flex items-center gap-1.5 text-zinc-200">
              <MessageSquare className="w-3.5 h-3.5 text-indigo-400" />
              <span>AI Phrased Sentences</span>
              <span className="text-[10px] font-mono font-normal bg-white/8 text-zinc-200 px-1.5 py-0.5 rounded-md border border-white/12">
                Queue ({sentences.length}/5)
              </span>
            </div>

            {allLogs.length > 0 && (
              <LiquidGlassButton
                ref={logTriggerRef}
                onClick={() => setShowLogModal(true)}
                className="flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-mono text-indigo-300 hover:text-indigo-200 bg-white/5 border border-white/10 transition-colors cursor-pointer"
              >
                <History className="w-3.5 h-3.5" />
                <span>Full Log ({allLogs.length})</span>
              </LiquidGlassButton>
            )}
          </div>

          <div
            ref={scrollRef}
            className="flex items-center gap-3 overflow-x-auto pb-1.5 custom-scrollbar"
          >
            <AnimatePresence mode="popLayout">
              {sentences.map((sentence) => {
                const isTimeout = sentence.corrections?.some(c => c.toLowerCase().includes("timeout") || c.toLowerCase().includes("separate"));
                const isApiOffline = sentence.corrections?.some(c => c.toLowerCase().includes("api unavailable"));

                return (
                  <motion.div
                    layout
                    initial={{ opacity: 0, scale: 0.8, x: 20 }}
                    animate={{ opacity: 1, scale: 1, x: 0 }}
                    exit={{ opacity: 0, scale: 0.8, x: -20 }}
                    transition={{ type: "spring", damping: 1.0, bounce: 0.2, duration: 0.4 }}
                    key={sentence.id}
                    className={`flex-shrink-0 min-w-[280px] max-w-sm rounded-xl border p-3 flex flex-col gap-2 transition-colors duration-300 ${
                      sentence.status === "pending"
                        ? "bg-indigo-950/45 border-indigo-400/50 animate-pulse text-indigo-200"
                        : (sentence.status === "error" || isApiOffline)
                          ? "bg-rose-950/45 border-rose-400/50 text-rose-200"
                          : "bg-zinc-950/75 border-white/10 hover:border-white/20 text-white shadow-sm"
                    }`}
                  >
                    {/* Header: Status & Timestamp */}
                    <div className="flex items-center justify-between text-[10px] font-mono">
                      <span className={`px-1.5 py-0.5 rounded font-bold flex items-center gap-1 border ${
                        sentence.status === "pending" ? "text-indigo-300 bg-indigo-900/60 border-indigo-700" :
                        (sentence.status === "error" || isApiOffline) ? "text-rose-300 bg-rose-900/60 border-rose-700" :
                        isTimeout ? "text-amber-300 bg-amber-900/60 border-amber-700" :
                        "text-emerald-300 bg-emerald-950/80 border-emerald-800"
                      }`}>
                        {sentence.status === "pending" && <Loader2 className="w-3 h-3 animate-spin" />}
                        {(sentence.status === "error" || isApiOffline) && <AlertCircle className="w-3 h-3" />}
                        {sentence.status === "done" && !isApiOffline && (
                          isTimeout ? <Clock className="w-3 h-3 text-amber-400" /> : <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                        )}

                        {sentence.status === "pending" ? "Processing..." :
                         (sentence.status === "error" || isApiOffline) ? "AI Offline (Raw Tokens)" :
                         isTimeout ? "Auto 18s (Unmerged)" : "AI Phrased (Merged)"}
                      </span>
                      <span className="text-zinc-500 font-mono">
                        {new Date(sentence.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                      </span>
                    </div>

                    {/* Phrased Text */}
                    <div className="font-bold text-sm leading-snug text-white">
                      "{sentence.phrasedText || "Waiting for AI..."}"
                    </div>

                    {/* Raw Tokens */}
                    <div className="text-[10px] font-mono text-zinc-400 truncate border-t border-white/10 pt-1.5 mt-auto">
                      Signed: {sentence.rawTokens.map(t => t.word).join(" → ")}
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>

            {(currentTokens.length > 0 || sentenceState === "DISPATCHING") && (
              <div className="flex-shrink-0 min-w-[280px] max-w-sm rounded-xl border border-sky-400/35 bg-sky-950/30 p-3 flex flex-col gap-2 shadow-sm transition-all">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono font-bold text-sky-300 uppercase tracking-widest flex items-center gap-1.5">
                    <Activity className="w-3 h-3 text-sky-400" />
                    Live Buffer ({currentTokens.length})
                  </span>
                  <span className="text-[9px] font-mono text-zinc-300 bg-zinc-900/80 px-1.5 py-0.5 rounded border border-white/12">
                    STOP: {getStopGestureName().toUpperCase()}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 font-mono text-sm max-h-20 overflow-y-auto pt-1">
                  {currentTokens.length === 0 ? (
                    <span className="text-zinc-500 text-xs italic">Waiting for input...</span>
                  ) : (
                    currentTokens.map((token, idx) => (
                      <React.Fragment key={idx}>
                        <span className="px-2 py-0.5 bg-zinc-900/90 border border-white/15 rounded-md text-sky-200 shadow-sm">
                          {token.word}
                        </span>
                        {idx < currentTokens.length - 1 && (
                          <span className="text-zinc-600">→</span>
                        )}
                      </React.Fragment>
                    ))
                  )}
                  {sentenceState === "ACCUMULATING" && (
                    <span className="text-sky-400 ml-1 animate-pulse font-bold">_</span>
                  )}
                </div>

                <div className="mt-auto flex items-center justify-between border-t border-white/10 pt-2">
                  <div className="flex items-center gap-1 text-[10px] font-mono">
                    {sentenceState === "DISPATCHING" ? (
                      <span className="text-amber-400 flex items-center gap-1">
                        <Loader2 className="w-3 h-3 animate-spin" /> Sending to AI...
                      </span>
                    ) : (
                      <span className="text-sky-400 flex items-center gap-1">
                        <Loader2 className="w-3 h-3 animate-spin" /> Accumulating...
                      </span>
                    )}
                  </div>
                  {sentenceState === "ACCUMULATING" && currentTokens.length > 0 && (
                    <LiquidGlassButton
                      onClick={() => manualDispatch()}
                      className="px-2.5 py-1 rounded-md text-[10px] font-bold font-mono bg-sky-500 hover:bg-sky-400 text-black transition-colors cursor-pointer"
                    >
                      Phrase Now
                    </LiquidGlassButton>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </LiquidGlass>

      {/* Full Conversation History Log Modal */}
      <LiquidModal
        isOpen={showLogModal}
        onClose={() => setShowLogModal(false)}
        triggerRef={logTriggerRef}
        ariaLabel="Full Session ISL Conversation Log"
        maxWidthClass="max-w-2xl"
      >
        <div className="p-4 bg-zinc-950/60 text-white border-b border-white/10 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <History className="w-5 h-5 text-indigo-400" />
            <h3 className="text-sm font-bold tracking-tight text-white">
              Full Session ISL Conversation Log ({allLogs.length} Sentences)
            </h3>
          </div>
          <LiquidGlassButton
            onClick={() => setShowLogModal(false)}
            aria-label="Close conversation log"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </LiquidGlassButton>
        </div>

        {/* Spring scroll indicator */}
        <div className="h-[2px] w-full bg-white/6 overflow-hidden shrink-0">
          <div
            ref={logProgressRef}
            className="h-full w-full bg-gradient-to-r from-indigo-400 via-sky-400 to-emerald-400"
            style={{ transform: "scaleX(0)" }}
          />
        </div>

        <div ref={logScrollRef} className="p-4 overflow-y-auto space-y-3 flex-1 custom-scrollbar">
          {allLogs.map((item, idx) => (
            <div key={item.id || idx} className="p-3 bg-zinc-950/70 rounded-xl border border-white/10 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-zinc-400 font-mono">
                <span className="font-bold text-zinc-200">Sentence #{idx + 1}</span>
                <span>{new Date(item.timestamp).toLocaleTimeString()}</span>
              </div>
              <div className="text-sm font-bold text-white">
                "{item.phrasedText}"
              </div>
              <div className="text-[11px] font-mono text-zinc-400 flex flex-wrap gap-1">
                <span className="font-semibold text-zinc-300">Tokens:</span>
                {item.rawTokens.map((t, ti) => (
                  <span key={ti} className="bg-zinc-900/90 px-1.5 py-0.5 rounded border border-white/10 text-zinc-300">
                    {t.word} ({t.confidence}%)
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="p-3 bg-zinc-950/60 border-t border-white/10 flex justify-end shrink-0">
          <LiquidGlassButton
            onClick={() => setShowLogModal(false)}
            className="px-4 py-1.5 bg-white/8 hover:bg-white/14 text-white font-medium text-xs rounded-lg transition-colors cursor-pointer border border-white/12"
          >
            Close Log
          </LiquidGlassButton>
        </div>
      </LiquidModal>
    </>
  );
};
