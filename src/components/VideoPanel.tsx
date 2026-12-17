import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  Camera,
  Activity,
  CheckCircle2,
  UserCheck,
  RefreshCw,
  Eye,
  Zap,
  Settings,
} from "lucide-react";
import { LiquidGlass, LiquidGlassButton, LiquidToggle } from "quick-liquid/react";
import { DemoState, SentenceToken, SentenceEngineState } from "../types";
import { Capacitor } from '@capacitor/core';
import { LiquidPopoverPanel } from "./LiquidPopoverPanel";
import {
  isBodyDetected,
  extractHolisticFeatureVector,
  initMainThreadLandmarker,
  detectMainThread,
  closeMainThreadLandmarker,
  HAND_CONNECTIONS,
  POSE_UPPER_BODY_CONNECTIONS,
  POSE_UPPER_BODY_INDICES,
  TEMPLATE_ASPECT_RATIO,
  type HolisticResult,
} from "../lib/holisticLandmarker";
import {
  initVisionWorker,
  detectFrame,
  closeVisionWorker,
} from "../lib/visionEngine";
import {
  BUFFER_SIZE,
  loadTemplates,
  pushFrame,
  matchGesture,
  getBufferFill,
  getTemplateCount,
  getTemplateNames,
  clearBuffer,
  type MatchResult,
} from "../lib/dtwEngine";
import {
  getStopGestureName,
  setStopGestureName,
} from "../lib/sentenceEngine";
import { TemplateRecorderModal } from "./TemplateRecorderModal";

import type { NormalizedLandmark } from "@mediapipe/tasks-vision";

interface VideoPanelProps {
  demoState: DemoState;
  livenessCode: string;
  recordingDuration: string;
  customerName: string;
  customerAadhaar: string;
  onCaptureSnapshot?: (dataUrl: string) => void;
  onTriggerLiveness?: () => void;
  currentStepLabel: string;
  isLivenessMatchConfirmed?: boolean;
  livenessMatchIndex?: number;
  onGestureRecognized?: (gesture: string, distance: number, confidence: number) => void;
  currentSentenceTokens?: SentenceToken[];
  sentenceEngineState?: SentenceEngineState;
  forceStopCamera?: boolean;
}

// Fingertip + wrist landmark indices for larger dot rendering
const KEY_LANDMARKS = new Set([0, 4, 8, 12, 16, 20]);

export const VideoPanel: React.FC<VideoPanelProps> = ({
  demoState,
  livenessCode,
  recordingDuration,
  customerName,
  customerAadhaar,
  onCaptureSnapshot,
  onTriggerLiveness,
  currentStepLabel,
  isLivenessMatchConfirmed = false,
  livenessMatchIndex = 0,
  onGestureRecognized,
  currentSentenceTokens = [],
  sentenceEngineState = "IDLE",
  forceStopCamera = false,
}) => {
  const [useWebcam, setUseWebcam] = useState(false);
  const [showMesh, setShowMesh] = useState(true);
  const [modelReady, setModelReady] = useState(false);
  const [modelLoading, setModelLoading] = useState(false);
  const [templatesLoaded, setTemplatesLoaded] = useState(false);
  const [lastMatch, setLastMatch] = useState<MatchResult | null>(null);
  const [handVisible, setHandVisible] = useState(false);
  const [bufferFill, setBufferFill] = useState(0);
  const [activeStopGesture, setActiveStopGesture] = useState<string>(getStopGestureName());
  const [showStopConfig, setShowStopConfig] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  const stopTriggerRef = useRef<HTMLButtonElement | null>(null);
  const settingsTriggerRef = useRef<HTMLButtonElement | null>(null);

  const isNative = Capacitor.isNativePlatform() || new URLSearchParams(window.location.search).has('native');
  const [isRecorderOpen, setIsRecorderOpen] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const canvasCtxRef = useRef<CanvasRenderingContext2D | null>(null);
  const animFrameRef = useRef<number>(0);
  const isRunningRef = useRef(false);

  // Performance refs
  const lastExtractionTimeRef = useRef(0);
  const lastDrawnExtractionTimeRef = useRef(-1);
  const lastResultRef = useRef<HolisticResult | null>(null);
  const lastFeatureVecRef = useRef<Float32Array | null>(null);
  const handVisibleRef = useRef(false);
  const bufferFillRef = useRef(0);
  const lastUiFlushRef = useRef(0);
  const dtwCooldownUntilRef = useRef(0);
  const dtwEvalCounter = useRef(0);
  const recorderFrameHandlerRef = useRef<((frame: Float32Array) => void) | null>(null);
  const [templateVersion, setTemplateVersion] = useState(0);

  // Stable refs for rAF loop — prevents useEffect restart on callback identity changes
  const drawLandmarksRef = useRef<(ctx: CanvasRenderingContext2D, result: HolisticResult, w: number, h: number) => void>(() => { });
  const onGestureRecognizedRef = useRef(onGestureRecognized);

  const handleRegisterFrameHandler = useCallback((handler: ((frame: Float32Array) => void) | null) => {
    recorderFrameHandlerRef.current = handler;
  }, []);

  const handleCloseRecorder = useCallback(() => {
    setIsRecorderOpen(false);
  }, []);

  // Profiler metrics
  const fpsFrameCountRef = useRef(0);
  const lastFpsTimeRef = useRef(0);
  const isMountedRef = useRef(true);
  const isModelLoadingRef = useRef(false);
  const isModelReadyRef = useRef(false);
  const initAttemptIdRef = useRef(0);
  const [modelMode, setModelMode] = useState<"worker" | "main" | null>(null);
  const [modelError, setModelError] = useState<string | null>(null);
  const modelModeRef = useRef<"worker" | "main" | null>(null);
  modelModeRef.current = modelMode;
  const consecutiveWorkerErrorsRef = useRef(0);

  // ─── Initialize MediaPipe + Load Templates ─────────────────────────
  const initModel = useCallback(async () => {
    if (isModelReadyRef.current || isModelLoadingRef.current) return;
    isModelLoadingRef.current = true;
    const attemptId = ++initAttemptIdRef.current;
    setModelLoading(true);
    setModelError(null);
    try {
      const { delegate } = await initVisionWorker();
      if (!isMountedRef.current || attemptId !== initAttemptIdRef.current) return;
      isModelReadyRef.current = true;
      setModelReady(true);
      setModelMode("worker");
      console.log(`[VideoPanel] MediaPipe initialized in visionWorker (${delegate})`);
    } catch (workerErr: any) {
      if (!isMountedRef.current || attemptId !== initAttemptIdRef.current) return;
      console.warn("[VideoPanel] VisionWorker failed, attempting main-thread fallback:", workerErr);
      try {
        await initMainThreadLandmarker();
        if (!isMountedRef.current || attemptId !== initAttemptIdRef.current) return;
        isModelReadyRef.current = true;
        setModelReady(true);
        setModelMode("main");
        console.log("[VideoPanel] MediaPipe initialized on Main Thread fallback");
      } catch (mainErr: any) {
        if (!isMountedRef.current || attemptId !== initAttemptIdRef.current) return;
        console.error("[VideoPanel] Both worker and main-thread MediaPipe failed:", mainErr);
        setModelError(mainErr?.message || workerErr?.message || "Failed to load MediaPipe");
      }
    } finally {
      if (attemptId === initAttemptIdRef.current) {
        isModelLoadingRef.current = false;
        if (isMountedRef.current) {
          setModelLoading(false);
        }
      }
    }
  }, []);

  const reloadTemplates = useCallback(async () => {
    try {
      const loaded = await loadTemplates();
      setTemplatesLoaded(loaded.length > 0);
      setTemplateVersion((v) => v + 1);
      console.log(`[VideoPanel] Loaded ${loaded.length} DTW classes: ${getTemplateNames().join(", ")}`);
    } catch (err) {
      console.error("[VideoPanel] Failed to load templates:", err);
    }
  }, []);

  const initTemplates = useCallback(async () => {
    if (templatesLoaded) return;
    await reloadTemplates();
  }, [templatesLoaded, reloadTemplates]);

  const handleTemplatesSaved = useCallback(() => {
    void reloadTemplates();
  }, [reloadTemplates]);

  const toggleWebcam = async () => {
    if (!useWebcam) {
      try {
        // Parallel model + template loading (Phase D2)
        await Promise.all([initModel(), initTemplates()]);

        const constraints = {
          video: isNative
            ? (Capacitor.isNativePlatform()
              ? { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30, max: 30 } }
              : { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30, max: 30 } })
            : { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30, max: 30 } }
        };
        let stream: MediaStream;

        if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
          stream = await navigator.mediaDevices.getUserMedia(constraints);
        } else {
          const getUserMedia =
            (navigator as any).getUserMedia ||
            (navigator as any).webkitGetUserMedia ||
            (navigator as any).mozGetUserMedia ||
            (navigator as any).msGetUserMedia;

          if (!getUserMedia) {
            alert("Your browser does not support accessing the camera.");
            return;
          }

          stream = await new Promise((resolve, reject) => {
            getUserMedia.call(navigator, constraints, resolve, reject);
          });
        }

        if (!isMountedRef.current) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          try {
            await videoRef.current.play();
          } catch (playErr: any) {
            if (playErr?.name !== "AbortError") {
              console.warn("[VideoPanel] video.play() error:", playErr);
            }
          }
        }
        if (isMountedRef.current) {
          setUseWebcam(true);
        } else {
          stream.getTracks().forEach((track) => track.stop());
        }
      } catch (err) {
        console.error("[VideoPanel] Camera access failed:", err);
        setUseWebcam(false);
      }
    } else {
      isRunningRef.current = false;
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current);
      }
      if (videoRef.current && videoRef.current.srcObject) {
        const stream = videoRef.current.srcObject as MediaStream;
        stream.getTracks().forEach((track) => track.stop());
        videoRef.current.srcObject = null;
      }
      if (canvasRef.current) {
        const ctx = canvasRef.current.getContext("2d");
        ctx?.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
      }
      setUseWebcam(false);
      setHandVisible(false);
      setBufferFill(0);
    }
  };

  // ─── Auto-start Webcam on Mount ────────────────────────────────────
  useEffect(() => {
    isMountedRef.current = true;
    if (!useWebcam) {
      toggleWebcam().catch(err => console.error("Auto-start failed", err));
    }
    return () => {
      isMountedRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ─── Force Stop Camera Effect ──────────────────────────────────────
  useEffect(() => {
    if (forceStopCamera && useWebcam) {
      if (videoRef.current && videoRef.current.srcObject) {
        const stream = videoRef.current.srcObject as MediaStream;
        stream.getTracks().forEach((track) => track.stop());
        videoRef.current.srcObject = null;
      }
      setUseWebcam(false);
      setHandVisible(false);
      setBufferFill(0);
      isRunningRef.current = false;
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    }
  }, [forceStopCamera, useWebcam]);

  // ─── Ultra-Fast Batched Landmark Drawing (Zero Heap Allocation) ────
  const drawLandmarks = useCallback(
    (
      ctx: CanvasRenderingContext2D,
      result: HolisticResult,
      width: number,
      height: number
    ) => {
      ctx.clearRect(0, 0, width, height);
      if (!showMesh) return;

      const strokeColor = demoState === "low_confidence_or_escalated" ? "#D97706" : "#00FFB4";
      const keyDotColor = demoState === "low_confidence_or_escalated" ? "#F59E0B" : "#008CFF";

      const drawPartBatched = (
        landmarks: NormalizedLandmark[],
        connections: [number, number][],
        baseColor: string,
        isHand: boolean,
        label: string,
        allowedIndices?: Set<number>
      ) => {
        const len = landmarks?.length || 0;
        if (len === 0) return;

        const isVisible = (idx: number) =>
          idx < len &&
          (!allowedIndices || allowedIndices.has(idx)) &&
          (isHand || (landmarks[idx].visibility ?? 1) >= 0.4);

        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;

        // 1. Compound Path for all Connections (1 stroke instead of ~21)
        ctx.strokeStyle = baseColor;
        ctx.lineWidth = 2;
        ctx.globalAlpha = 0.8;
        ctx.beginPath();
        for (let i = 0; i < connections.length; i++) {
          const [from, to] = connections[i];
          if (isVisible(from) && isVisible(to)) {
            ctx.moveTo(landmarks[from].x * width, landmarks[from].y * height);
            ctx.lineTo(landmarks[to].x * width, landmarks[to].y * height);
          }
        }
        ctx.stroke();

        // 2. Compound Path for standard Dots & Track Bounding Box Inline (1 fill)
        ctx.globalAlpha = 1.0;
        ctx.fillStyle = baseColor;
        ctx.beginPath();
        for (let i = 0; i < len; i++) {
          if (!isVisible(i)) continue;
          const px = landmarks[i].x * width;
          const py = landmarks[i].y * height;
          if (px < minX) minX = px;
          if (px > maxX) maxX = px;
          if (py < minY) minY = py;
          if (py > maxY) maxY = py;

          if (!isHand || !KEY_LANDMARKS.has(i)) {
            ctx.moveTo(px + 4, py);
            ctx.arc(px, py, 4, 0, 2 * Math.PI);
          }
        }
        ctx.fill();

        // 3. Compound Path for Key Dots (larger fingertip & wrist highlights)
        if (isHand) {
          ctx.fillStyle = keyDotColor;
          ctx.beginPath();
          for (let i = 0; i < len; i++) {
            if (KEY_LANDMARKS.has(i)) {
              const px = landmarks[i].x * width;
              const py = landmarks[i].y * height;
              ctx.moveTo(px + 6, py);
              ctx.arc(px, py, 6, 0, 2 * Math.PI);
            }
          }
          ctx.fill();

          ctx.strokeStyle = "#FFFFFF";
          ctx.lineWidth = 1;
          ctx.beginPath();
          for (let i = 0; i < len; i++) {
            if (KEY_LANDMARKS.has(i)) {
              const px = landmarks[i].x * width;
              const py = landmarks[i].y * height;
              ctx.moveTo(px + 7, py);
              ctx.arc(px, py, 7, 0, 2 * Math.PI);
            }
          }
          ctx.stroke();
        }

        // 4. Bounding Box & Un-mirrored Label (canvas has CSS scaleX(-1))
        if (minX !== Infinity) {
          const pad = 14;
          ctx.strokeStyle = baseColor;
          ctx.lineWidth = 1.5;
          ctx.globalAlpha = 0.6;
          ctx.strokeRect(minX - pad, minY - pad, (maxX - minX) + pad * 2, (maxY - minY) + pad * 2);
          ctx.globalAlpha = 1.0;

          ctx.save();
          ctx.font = "11px monospace";
          ctx.fillStyle = baseColor;
          ctx.translate(maxX + pad, minY - pad - 6);
          ctx.scale(-1, 1);
          ctx.fillText(label, 0, 0);
          ctx.restore();
        }
      };

      if (result.pose) {
        drawPartBatched(
          result.pose,
          POSE_UPPER_BODY_CONNECTIONS,
          strokeColor,
          false,
          "Upper Body",
          POSE_UPPER_BODY_INDICES
        );
      }
      if (result.leftHand) {
        drawPartBatched(result.leftHand, HAND_CONNECTIONS, "#00E5FF", true, "Left Hand");
      }
      if (result.rightHand) {
        drawPartBatched(result.rightHand, HAND_CONNECTIONS, "#FF9100", true, "Right Hand");
      }
    },
    [showMesh, demoState]
  );

  // Keep refs in sync with latest values (safe during render — refs don't trigger re-renders)
  drawLandmarksRef.current = drawLandmarks;
  onGestureRecognizedRef.current = onGestureRecognized;

  // ─── Detection + DTW Loop ──────────────────────────────────────────
  const isMatchingRef = useRef(false);
  const isDetectingRef = useRef(false);
  const lastVideoTimeRef = useRef(-1);

  useEffect(() => {
    if (!useWebcam || !modelReady) return;

    isRunningRef.current = true;
    const videoEl = videoRef.current as (HTMLVideoElement & {
      requestVideoFrameCallback?: (cb: (now: number, meta: { mediaTime: number }) => void) => number;
      cancelVideoFrameCallback?: (handle: number) => void;
    }) | null;
    const hasRVFC = Boolean(videoEl && typeof videoEl.requestVideoFrameCallback === "function");
    let vfcHandle = 0;

    const processVideoFrame = (frameTime: number, mediaTime?: number) => {
      if (!isRunningRef.current) return;

      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas || video.readyState < 2) {
        scheduleNext();
        return;
      }

      if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
        canvas.width = video.videoWidth || 800;
        canvas.height = video.videoHeight || 500;
        canvasCtxRef.current = null;
      }

      if (!canvasCtxRef.current) {
        canvasCtxRef.current = canvas.getContext("2d", { willReadFrequently: false });
      }
      const ctx = canvasCtxRef.current;
      if (!ctx) {
        scheduleNext();
        return;
      }

      const handleDetectedFrame = (
        result: HolisticResult,
        featureVec: Float32Array,
        sampleTime: number
      ) => {
        const detected = isBodyDetected(featureVec);

        lastResultRef.current = result;
        lastFeatureVecRef.current = featureVec;
        handVisibleRef.current = detected;

        if (
          recorderFrameHandlerRef.current &&
          detected &&
          (result.leftHand !== null || result.rightHand !== null)
        ) {
          recorderFrameHandlerRef.current(featureVec);
        }

        if (detected) {
          drawLandmarksRef.current(ctx, result, canvas.width, canvas.height);
        } else {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
        }

        if (detected && sampleTime >= dtwCooldownUntilRef.current) {
          pushFrame(featureVec, sampleTime).then(fill => {
            bufferFillRef.current = fill;
          });

          dtwEvalCounter.current++;
          if (dtwEvalCounter.current % 4 === 0 && !isMatchingRef.current) {
            isMatchingRef.current = true;
            matchGesture().then(match => {
              isMatchingRef.current = false;
              if (match.gesture) {
                setLastMatch(match);
                dtwCooldownUntilRef.current = performance.now() + 1000;
                clearBuffer();
                onGestureRecognizedRef.current?.(match.gesture, match.distance, match.confidence);
              }
            }).catch(err => {
              console.error("Worker match failed:", err);
              isMatchingRef.current = false;
            });
          }
        } else {
          bufferFillRef.current = getBufferFill();
        }
      };

      const frameToken = mediaTime ?? video.currentTime;
      if (hasRVFC || frameToken !== lastVideoTimeRef.current) {
        const aspectRatio =
          video.videoWidth && video.videoHeight
            ? video.videoWidth / video.videoHeight
            : TEMPLATE_ASPECT_RATIO;

        if (modelModeRef.current === "main") {
          lastVideoTimeRef.current = frameToken;
          const result = detectMainThread(video, frameTime);
          const featureVec = extractHolisticFeatureVector(result, aspectRatio);
          handleDetectedFrame(result, featureVec, frameTime);
        } else if (!isDetectingRef.current) {
          lastVideoTimeRef.current = frameToken;
          isDetectingRef.current = true;

          createImageBitmap(video)
            .then(bitmap => detectFrame(bitmap, frameTime, aspectRatio))
            .then(visionResult => {
              isDetectingRef.current = false;
              if (!isRunningRef.current) return;
              consecutiveWorkerErrorsRef.current = 0;

              handleDetectedFrame(visionResult.result, visionResult.featureVec, frameTime);

              const t1 = performance.now();
              if (Math.random() < 0.02) {
                console.log(`[Profiler] Vision worker roundtrip: ${(t1 - frameTime).toFixed(1)}ms`);
              }
            })
            .catch(err => {
              isDetectingRef.current = false;
              if (!isRunningRef.current) return;
              console.warn("[VideoPanel] Detection frame dropped:", err);
              consecutiveWorkerErrorsRef.current++;
              if (consecutiveWorkerErrorsRef.current > 5 && modelModeRef.current === "worker") {
                console.warn("[VideoPanel] Repeated worker detection failures. Switching to main-thread fallback...");
                consecutiveWorkerErrorsRef.current = 0;
                initMainThreadLandmarker().then(() => {
                  if (isRunningRef.current) setModelMode("main");
                }).catch(e => console.error("Main thread fallback also failed:", e));
              }
            });
        }
      }

      const now = performance.now();
      if (now - lastUiFlushRef.current > 32) {
        lastUiFlushRef.current = now;
        setHandVisible(handVisibleRef.current);
        setBufferFill(bufferFillRef.current);
      }

      fpsFrameCountRef.current++;
      if (lastFpsTimeRef.current === 0) lastFpsTimeRef.current = now;
      if (now - lastFpsTimeRef.current >= 1000) {
        console.log(`[Profiler] Achieved Real-Time FPS: ${Math.round((fpsFrameCountRef.current * 1000) / (now - lastFpsTimeRef.current))}`);
        fpsFrameCountRef.current = 0;
        lastFpsTimeRef.current = now;
      }

      scheduleNext();
    };

    const scheduleNext = () => {
      if (!isRunningRef.current) return;
      if (hasRVFC && videoEl?.requestVideoFrameCallback) {
        vfcHandle = videoEl.requestVideoFrameCallback((now, meta) => {
          processVideoFrame(now || performance.now(), meta?.mediaTime);
        });
      } else {
        animFrameRef.current = requestAnimationFrame(() => {
          processVideoFrame(performance.now());
        });
      }
    };

    scheduleNext();

    return () => {
      isRunningRef.current = false;
      if (hasRVFC && vfcHandle && videoEl?.cancelVideoFrameCallback) {
        videoEl.cancelVideoFrameCallback(vfcHandle);
      }
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current);
      }
    };
  }, [useWebcam, modelReady]);

  // ─── Cleanup on unmount ────────────────────────────────────────────
  useEffect(() => {
    return () => {
      isRunningRef.current = false;
      initAttemptIdRef.current++;
      isModelLoadingRef.current = false;
      isModelReadyRef.current = false;
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current);
      }
      closeVisionWorker();
      closeMainThreadLandmarker();
    };
  }, []);

  // ─── Recognition Banner State ──────────────────────────────────────
  const [showRecognitionBanner, setShowRecognitionBanner] = useState(false);
  useEffect(() => {
    if (lastMatch?.gesture) {
      setShowRecognitionBanner(true);
      const timer = setTimeout(() => setShowRecognitionBanner(false), 3000);
      return () => clearTimeout(timer);
    }
  }, [lastMatch]);

  return (
    <div
      className="col-span-12 lg:col-span-7 flex flex-col lg:h-full bg-zinc-950/75 border border-white/10 rounded-2xl overflow-hidden relative shadow-xl"
      style={isNative ? { minHeight: '75vh', flexShrink: 0 } : { minHeight: '40vh' }}
    >
      {/* Main Video Area (with floating QuickLiquid HUD overlays) */}
      <div className="relative flex-1 bg-zinc-950 flex items-center justify-center overflow-hidden">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`w-full h-full ${useWebcam ? 'block' : 'hidden'}`}
          style={{ transform: 'scaleX(-1)', objectFit: 'cover' }}
        />
        {!useWebcam && (
          <div className="relative w-full h-full flex items-center justify-center bg-zinc-950 text-zinc-500 overflow-hidden">
            <div className="pointer-events-none absolute inset-0 ql-grid-lines opacity-75" aria-hidden="true" />
            <div
              className="pointer-events-none absolute w-72 h-72 rounded-full bg-sky-500/12 blur-3xl"
              aria-hidden="true"
            />
            <div
              className="pointer-events-none absolute w-64 h-64 rounded-full border border-dashed border-sky-400/20"
              aria-hidden="true"
            />
            <p className="z-10 text-[10px] text-zinc-300 uppercase tracking-wider font-mono bg-zinc-900/75 px-3 py-1 rounded-full border border-white/12 font-bold backdrop-blur-sm">
              Live WebRTC Stream — Customer View
            </p>
          </div>
        )}

        {/* AI Landmark Overlay Canvas */}
        <canvas
          ref={canvasRef}
          width={800}
          height={500}
          className="absolute inset-0 w-full h-full pointer-events-none z-10"
          style={useWebcam ? { transform: "scaleX(-1)", objectFit: "cover" } : undefined}
        />

        {/* Floating Video Overlay Top HUD Capsules */}
        <div className="absolute top-2.5 left-2.5 right-2.5 z-20 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
          {/* Left Capsule: Record Indicator & Model Status */}
          <LiquidGlass
            className="pointer-events-auto border border-white/14"
            config={{
              material: "thin",
              appearance: "dark",
              borderRadius: 14,
              quality: "medium",
              blur: 10,
              tintOpacity: 0.18,
              refractionStrength: 18,
              bezelWidth: 20,
              thickness: 16,
              elevation: 1,
            }}
          >
            <div className="px-2.5 py-1.5 flex items-center gap-2.5 text-white">
              <div className="flex items-center gap-1.5 font-mono text-xs font-bold">
                <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse"></span>
                <span>REC {recordingDuration}</span>
                <span className="text-zinc-500 mx-0.5">|</span>
                <span className="text-[10px] text-zinc-300">1080p 30FPS</span>
              </div>

              {useWebcam && (
                <div
                  className={`flex items-center gap-1 text-[10px] font-mono px-1.5 py-0.5 rounded-md border ${
                    modelReady
                      ? "bg-sky-500/15 text-sky-300 border-sky-400/35"
                      : modelError
                      ? "bg-rose-500/15 text-rose-300 border-rose-400/35"
                      : "bg-white/8 text-zinc-300 border-white/15"
                  }`}
                >
                  <Zap className="w-3 h-3" />
                  {modelLoading
                    ? "MediaPipe Loading..."
                    : modelReady
                    ? `MediaPipe Active (${modelMode === "worker" ? "Worker" : "Main"})`
                    : modelError
                    ? `Error: ${modelError.slice(0, 30)}`
                    : "AI Standby"}
                </div>
              )}
            </div>
          </LiquidGlass>

          {/* Right Capsule: STOP Delimiter & Camera Settings Triggers */}
          <LiquidGlass
            className="pointer-events-auto border border-white/14"
            config={{
              material: "thin",
              appearance: "dark",
              borderRadius: 14,
              quality: "medium",
              blur: 10,
              tintOpacity: 0.18,
              refractionStrength: 18,
              bezelWidth: 20,
              thickness: 16,
              elevation: 1,
            }}
          >
            <div className="px-1.5 py-1 flex items-center gap-1.5">
              <LiquidGlassButton
                ref={stopTriggerRef}
                onClick={() => {
                  setShowStopConfig((v) => !v);
                  setShowSettings(false);
                }}
                aria-expanded={showStopConfig}
                className="px-2 py-1 rounded-lg text-xs font-mono border border-sky-400/35 bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 flex items-center gap-1.5 transition-colors cursor-pointer"
                title="Configure which sign acts as the sentence STOP delimiter"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-sky-400"></span>
                <span>
                  STOP: <strong className="uppercase">{activeStopGesture}</strong>
                </span>
              </LiquidGlassButton>

              <LiquidGlassButton
                ref={settingsTriggerRef}
                onClick={() => {
                  setShowSettings((v) => !v);
                  setShowStopConfig(false);
                }}
                aria-expanded={showSettings}
                aria-label="Camera Settings"
                className="p-1.5 rounded-lg text-zinc-300 hover:text-white hover:bg-white/10 border border-transparent transition-colors cursor-pointer"
                title="Camera Settings"
              >
                <Settings className="w-4 h-4" />
              </LiquidGlassButton>
            </div>
          </LiquidGlass>
        </div>

        {/* Popover Overlay Layer (rendered outside clipped LiquidGlass capsules) */}
        <LiquidPopoverPanel
          isOpen={showStopConfig}
          onClose={() => setShowStopConfig(false)}
          anchorRef={stopTriggerRef}
          origin="top right"
          className="absolute right-2.5 top-14 w-64 z-40 text-xs text-white"
        >
          <div className="p-3.5 space-y-2.5">
            <div className="font-bold text-white flex items-center justify-between">
              <span>Configure STOP Gesture</span>
              <span className="text-[10px] text-zinc-400 font-normal">Sign delimiter</span>
            </div>
            <p className="text-[11px] text-zinc-300/80 leading-tight">
              Choose which sign ends a sentence and merges letters into words:
            </p>
            <div className="space-y-2">
              <div>
                <label className="text-[10px] font-mono text-zinc-400 block mb-1">
                  Gesture Name:
                </label>
                <input
                  type="text"
                  value={activeStopGesture}
                  onChange={(e) => {
                    setActiveStopGesture(e.target.value);
                    setStopGestureName(e.target.value);
                  }}
                  placeholder="e.g. stop, period, halt"
                  className="w-full px-2.5 py-1.5 bg-zinc-950/75 border border-white/15 rounded-lg font-mono text-xs text-white focus:outline-none focus:border-sky-400"
                />
              </div>

              {getTemplateNames().length > 0 && (
                <div>
                  <label className="text-[10px] font-mono text-zinc-400 block mb-1">
                    Or Pick from Loaded Signs:
                  </label>
                  <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto custom-scrollbar">
                    {getTemplateNames().map((name) => (
                      <LiquidGlassButton
                        key={name}
                        onClick={() => {
                          setActiveStopGesture(name);
                          setStopGestureName(name);
                        }}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-mono border cursor-pointer ${
                          activeStopGesture === name
                            ? "bg-sky-500 text-black border-sky-300 font-bold"
                            : "bg-white/8 text-zinc-200 border-white/12 hover:bg-white/14"
                        }`}
                      >
                        {name}
                      </LiquidGlassButton>
                    ))}
                  </div>
                </div>
              )}

              <div className="pt-1 flex justify-end">
                <LiquidGlassButton
                  onClick={() => setShowStopConfig(false)}
                  className="px-3 py-1 bg-white/10 hover:bg-white/16 border border-white/15 text-white rounded-lg text-[10px] font-bold cursor-pointer"
                >
                  Done
                </LiquidGlassButton>
              </div>
            </div>
          </div>
        </LiquidPopoverPanel>

        <LiquidPopoverPanel
          isOpen={showSettings}
          onClose={() => setShowSettings(false)}
          anchorRef={settingsTriggerRef}
          origin="top right"
          className="absolute right-2.5 top-14 w-60 z-40 text-xs text-white"
        >
          <div className="p-3 flex flex-col gap-2.5">
            <div className="text-[10px] font-mono uppercase tracking-wider text-zinc-400 px-1">
              Vision &amp; Capture Controls
            </div>

            <div className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-xl bg-white/5 border border-white/10">
              <div className="flex items-center gap-2 text-xs font-medium text-zinc-100">
                <Activity className="w-3.5 h-3.5 text-sky-400" />
                <span>Landmarks</span>
              </div>
              <LiquidToggle
                checked={showMesh}
                onChange={setShowMesh}
                label="Toggle AI Landmarks"
              />
            </div>

            <div className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-xl bg-white/5 border border-white/10">
              <div className="flex items-center gap-2 text-xs font-medium text-zinc-100">
                <Camera className="w-3.5 h-3.5 text-emerald-400" />
                <span>Webcam Feed</span>
              </div>
              <LiquidToggle
                checked={useWebcam}
                onChange={() => {
                  void toggleWebcam();
                }}
                label="Toggle Webcam Feed"
              />
            </div>

            <LiquidGlassButton
              onClick={() => {
                setIsRecorderOpen(true);
                setShowSettings(false);
              }}
              className="w-full px-2.5 py-2 rounded-xl text-xs font-semibold border bg-white/8 hover:bg-white/14 border-white/14 text-zinc-100 flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5 text-sky-400" />
              <span>Record Sign Template</span>
            </LiquidGlassButton>
          </div>
        </LiquidPopoverPanel>

        {/* DTW Buffer + Hand Status */}
        {useWebcam && modelReady && (
          <LiquidGlass
            className="absolute bottom-3 left-3 z-20 border border-white/14 text-white"
            config={{
              material: "thin",
              appearance: "dark",
              borderRadius: 14,
              quality: "medium",
              blur: 10,
              tintOpacity: 0.18,
              refractionStrength: 16,
              bezelWidth: 18,
              thickness: 16,
              elevation: 1,
            }}
          >
            <div className="px-3 py-2 space-y-1">
              <div className="flex items-center gap-2 text-[10px] font-mono">
                <span className={`w-2 h-2 rounded-full ${handVisible ? "bg-emerald-400" : "bg-zinc-600"}`}></span>
                <span className={handVisible ? "text-white font-semibold" : "text-zinc-400"}>
                  {handVisible ? "Body Detected" : "No Subject"}
                </span>
              </div>
              <div className="flex items-center gap-2 text-[10px] font-mono">
                <span className="text-zinc-300">Buffer:</span>
                <div className="w-20 h-1.5 bg-white/12 rounded overflow-hidden">
                  <div
                    className="h-full bg-sky-400 transition-all duration-100"
                    style={{ width: `${Math.min(100, (bufferFill / BUFFER_SIZE) * 100)}%` }}
                  />
                </div>
                <span className="text-zinc-300">{bufferFill}/{BUFFER_SIZE}</span>
              </div>
              {templatesLoaded && (
                <div key={templateVersion} className="text-[10px] font-mono text-zinc-400">
                  Templates: {getTemplateCount()} ({getTemplateNames().join(", ")})
                </div>
              )}
            </div>
          </LiquidGlass>
        )}

        {/* DTW Recognition Banner (refractive clear lens over live video) */}
        {showRecognitionBanner && lastMatch?.gesture && (
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-30 pointer-events-none">
            <LiquidGlass
              className="border border-white/20 shadow-2xl"
              config={{
                material: "clear",
                appearance: "dark",
                borderRadius: 18,
                quality: "medium",
                blur: 4,
                tintOpacity: 0.16,
                refractionStrength: 24,
                chromaticAberration: 0.28,
                elevation: 2,
              }}
              animateIn
              jiggle={0.5}
            >
              <div className="text-white font-black text-sm px-6 py-3 flex items-center gap-3 uppercase tracking-wider">
                <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0" />
                <div>
                  <div className="text-base text-white">GESTURE: {lastMatch.gesture.toUpperCase()}</div>
                  <div className="text-[10px] font-mono font-normal text-zinc-300">
                    DTW: {lastMatch.distance.toFixed(2)} | Confidence: {lastMatch.confidence}%
                  </div>
                </div>
              </div>
            </LiquidGlass>
          </div>
        )}

        {/* LIVENESS CODE PROMPT OVERLAY */}
        {demoState === "liveness_code_step" && (
          <div className="absolute top-14 left-1/2 -translate-x-1/2 z-20 w-11/12 max-w-md">
            <LiquidGlass
              className="w-full border border-amber-400/30 shadow-2xl text-white"
              config={{
                material: "regular",
                appearance: "dark",
                borderRadius: 18,
                quality: "medium",
                blur: 12,
                tintOpacity: 0.2,
                refractionStrength: 18,
                elevation: 2,
              }}
              animateIn
            >
              <div className="p-3.5">
                <div className="flex items-center justify-between mb-1.5 pb-1.5 border-b border-white/10">
                  <span className="font-bold text-xs uppercase tracking-wider text-white flex items-center gap-1.5">
                    <Eye className="w-4 h-4 text-amber-400" />
                    LIVENESS CODE PROMPTED TO CUSTOMER
                  </span>
                  <span className="text-[10px] font-mono bg-white/10 text-zinc-200 px-2 py-0.5 rounded-md border border-white/15 font-bold">
                    Step 5/7
                  </span>
                </div>

                <p className="text-zinc-300 text-xs mb-2">
                  Customer is requested to sign these 4 digits in exact order:
                </p>

                <div className="flex items-center justify-center gap-3 py-2 bg-zinc-950/60 rounded-xl border border-white/10">
                  {livenessCode.split("").map((digit, idx) => {
                    const isMatched = idx < livenessMatchIndex;
                    const isActive = idx === livenessMatchIndex && livenessMatchIndex < livenessCode.length;
                    return (
                      <div
                        key={idx}
                        className={`w-12 h-14 rounded-lg font-mono font-bold text-2xl flex items-center justify-center border transition-all duration-300 ${
                          isMatched
                            ? 'bg-emerald-950/80 text-emerald-300 border-emerald-400 shadow-[0_0_12px_rgba(16,185,129,0.3)]'
                            : isActive
                              ? 'bg-amber-950/80 text-amber-300 border-amber-400 animate-pulse shadow-[0_0_12px_rgba(245,158,11,0.3)]'
                              : 'bg-zinc-950/80 text-white border-white/15'
                        }`}
                      >
                        {digit}
                      </div>
                    );
                  })}
                </div>

                <div className="mt-2.5 flex items-center justify-between text-xs">
                  <span
                    className={`font-bold flex items-center gap-1 ${
                      livenessMatchIndex >= livenessCode.length ? 'text-emerald-400' : 'text-zinc-300'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {livenessMatchIndex >= livenessCode.length
                      ? 'All Digits Verified ✓'
                      : `Matched ${livenessMatchIndex}/${livenessCode.length} digits`}
                  </span>
                  <LiquidGlassButton
                    onClick={onTriggerLiveness}
                    className="px-2 py-0.5 rounded-md bg-white/8 hover:bg-white/14 border border-white/12 text-zinc-200 hover:text-white font-semibold text-[11px] flex items-center gap-1 font-mono transition-colors cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" /> New Prompt
                  </LiquidGlassButton>
                </div>
              </div>
            </LiquidGlass>
          </div>
        )}

        {/* LIVENESS MATCH CONFIRMED INDICATOR */}
        {livenessMatchIndex >= livenessCode.length && demoState === "liveness_code_step" && !showRecognitionBanner && (
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-30 pointer-events-none">
            <LiquidGlass
              className="border border-emerald-400/50 shadow-2xl"
              config={{
                material: "clear",
                appearance: "dark",
                borderRadius: 16,
                quality: "medium",
                tint: "16, 185, 129",
                tintOpacity: 0.28,
                refractionStrength: 22,
                elevation: 2,
              }}
              animateIn
              jiggle={0.4}
            >
              <div className="text-emerald-100 font-black text-sm px-5 py-2.5 flex items-center gap-2 uppercase tracking-wider">
                <CheckCircle2 className="w-5 h-5 text-emerald-300" />
                <span>LIVENESS VERIFIED</span>
              </div>
            </LiquidGlass>
          </div>
        )}

        {/* INTERPRETER TILE */}
        {demoState === "low_confidence_or_escalated" && (
          <LiquidGlass
            className="absolute bottom-3 right-3 z-20 w-60 border border-white/15 text-white shadow-2xl"
            config={{
              material: "regular",
              appearance: "dark",
              borderRadius: 16,
              quality: "medium",
              blur: 12,
              tintOpacity: 0.2,
              refractionStrength: 16,
              elevation: 2,
            }}
            animateIn
          >
            <div className="p-2.5">
              <div className="flex items-center justify-between text-[10px] font-mono font-bold uppercase text-white mb-1.5 border-b border-white/10 pb-1">
                <span className="flex items-center gap-1">
                  <UserCheck className="w-3 h-3 text-sky-400" /> Bridged ISL Interpreter
                </span>
                <span className="text-zinc-400">#INT-104</span>
              </div>
              <div className="w-full h-28 bg-zinc-950/60 rounded-xl border border-white/10 flex flex-col items-center justify-center text-center p-2">
                <div className="w-10 h-10 rounded-full bg-white/8 border border-white/20 flex items-center justify-center mb-1">
                  <UserCheck className="w-6 h-6 text-sky-300" />
                </div>
                <p className="text-xs font-bold text-white">Ananya M.</p>
                <p className="text-[10px] text-zinc-300 font-mono">
                  Level-3 Certified Interpreter
                </p>
              </div>
            </div>
          </LiquidGlass>
        )}
      </div>

      {/* Video Panel Footer */}
      <div className="p-2.5 bg-zinc-950/75 border-t border-white/10 text-xs flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="font-bold text-zinc-400">Active Checkpoint:</span>
          <span className="px-2 py-0.5 bg-sky-500/12 border border-sky-400/35 text-sky-300 rounded-md font-mono font-bold">
            {currentStepLabel}
          </span>
        </div>

        <LiquidGlassButton
          onClick={() => {
            if (canvasRef.current) {
              const dataUrl = canvasRef.current.toDataURL("image/jpeg", 0.9);
              onCaptureSnapshot?.(dataUrl);
            }
          }}
          className="px-3 py-1.5 rounded-lg bg-white/8 hover:bg-white/14 border border-white/14 font-medium text-xs text-white flex items-center gap-1.5 transition-colors cursor-pointer"
        >
          <Camera className="w-3.5 h-3.5 text-sky-400" />
          <span>Capture Frame</span>
        </LiquidGlassButton>
      </div>

      <TemplateRecorderModal
        isOpen={isRecorderOpen}
        onClose={handleCloseRecorder}
        registerFrameHandler={handleRegisterFrameHandler}
        onTemplatesSaved={handleTemplatesSaved}
      />
    </div>
  );
};
