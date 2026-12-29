'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { BedDouble, Pause, Play, RotateCcw, Sun } from 'lucide-react';
import {
  BearCoreLayer,
  BearDefs,
  BearFrontArmsLayer,
} from './ArticulatedBear';
import {
  BED_GEOM,
  FOOT_SOLE_LOCAL_Y,
  ROOM_VP,
  TOTAL_WAKE_DURATION_MS,
  WAKE_DIALOGUE,
  WAKE_TIMELINE,
  buildBlanketPaths,
  evaluateWakeTimeline,
  projectDepthX,
  type WakeState,
} from './bear-rig';
import type { Mood } from './bear-data';
import { bearSound } from './sound';

export interface MadrugadaSceneProps {
  mood: Mood;
  hasHeadphones: boolean;
  hasGlasses: boolean;
  speech: string | null;
  soundEnabled: boolean;
  wakeTriggerId: number;
  sleepTriggerId: number;
  onStateChange?: (state: WakeState) => void;
  onWakeComplete?: () => void;
  onWakeNow: () => void;
  onSleepNow: () => void;
  onHeadClick: () => void;
  onBellyClick: () => void;
  /** false esconde os controles de depuração (uso no site DownHub). */
  showControls?: boolean;
}

const NIGHT_STARS = [
  { x: 492, y: 58, r: 1.5, op: 0.78 },
  { x: 530, y: 46, r: 1.8, op: 0.92 },
  { x: 568, y: 74, r: 1.2, op: 0.62 },
  { x: 612, y: 54, r: 1.5, op: 0.85 },
  { x: 642, y: 86, r: 1.1, op: 0.56 },
  { x: 512, y: 98, r: 1.3, op: 0.68 },
  { x: 586, y: 108, r: 1.0, op: 0.58 },
  { x: 632, y: 118, r: 1.3, op: 0.64 },
];

const CABIN_FIREFLIES = [
  { x: 518, y: 140, dx: 8, dy: -8, phase: 0.4 },
  { x: 622, y: 152, dx: -7, dy: -9, phase: 1.9 },
  { x: 248, y: 168, dx: 6, dy: -10, phase: 3.1 },
  { x: 566, y: 214, dx: -8, dy: -7, phase: 2.3 },
];

// Coordenadas exatas da cama e do quarto em perspectiva única 1-ponto (VP = 430, -30)
const {
  headBack,
  footBack,
  footFront,
  headFront,
  headBackFloor,
  footBackFloor,
  headFrontFloor,
  footFrontFloor,
  headTopBack,
  headTopFront,
  footTopBack,
  footTopFront,
  matBackBotY,
  matFrontBotY,
  railBackBotY,
  railFrontBotY,
} = BED_GEOM;

const lerpN = (a: number, b: number, t: number) => a + (b - a) * t;

const mattressTopPoly = `${headBack.x},${headBack.y} ${footBack.x},${footBack.y} ${footFront.x},${footFront.y} ${headFront.x},${headFront.y}`;
const mattressFrontPoly = `${headFront.x},${headFront.y} ${footFront.x},${footFront.y} ${footFront.x},${matFrontBotY} ${headFront.x},${matFrontBotY}`;
const mattressEndPoly = `${footBack.x},${footBack.y} ${footFront.x},${footFront.y} ${footFront.x},${matFrontBotY} ${footBack.x},${matBackBotY}`;
const railFrontPoly = `${headFront.x},${matFrontBotY - 1} ${footFront.x},${matFrontBotY - 1} ${footFront.x},${railFrontBotY} ${headFront.x},${railFrontBotY}`;
const bedShadowPoly = `${headBackFloor.x - 4},${headBackFloor.y + 1} ${footBackFloor.x + 5},${footBackFloor.y + 1} ${footFrontFloor.x + 6},${footFrontFloor.y + 3} ${headFrontFloor.x - 6},${headFrontFloor.y + 3}`;

const headboardPoly = `${headTopBack.x},${headTopBack.y} ${headTopFront.x},${headTopFront.y} ${headFrontFloor.x},${railFrontBotY} ${headBackFloor.x},${railBackBotY}`;
const footboardPoly = `${footTopBack.x},${footTopBack.y} ${footTopFront.x},${footTopFront.y} ${footFrontFloor.x},${railFrontBotY} ${footBackFloor.x},${railBackBotY}`;

// Ripas da cabeceira em interpolação exata entre os postes traseiro e frontal
const headboardSlats = [0.25, 0.5, 0.75].map((f) => ({
  x: lerpN(headTopBack.x, headTopFront.x, f),
  y1: lerpN(headTopBack.y, headTopFront.y, f) + 4,
  y2: lerpN(headBack.y, headFront.y, f),
}));

// Travesseiro fofo alinhado exatamente ao plano da cabeceira sobre o topo do colchão
const pilT0 = 0.14;
const pilT1 = 0.86;
const pilLen = 62;
const pilBackX = lerpN(headBack.x, headFront.x, pilT0) + 6;
const pilBackY = lerpN(headBack.y, headFront.y, pilT0) - 2;
const pilFrontX = lerpN(headBack.x, headFront.x, pilT1) + 6;
const pilFrontY = lerpN(headBack.y, headFront.y, pilT1) - 1;
const pillowPath = [
  `M ${pilBackX.toFixed(1)} ${pilBackY.toFixed(1)}`,
  `Q ${(pilBackX + pilLen * 0.5).toFixed(1)} ${(pilBackY - 7).toFixed(1)} ${(pilBackX + pilLen).toFixed(1)} ${(pilBackY + 2).toFixed(1)}`,
  `Q ${(pilFrontX + pilLen + 6).toFixed(1)} ${(lerpN(pilBackY, pilFrontY, 0.5) + 1).toFixed(1)} ${(pilFrontX + pilLen).toFixed(1)} ${(pilFrontY + 2).toFixed(1)}`,
  `Q ${(pilFrontX + pilLen * 0.5).toFixed(1)} ${(pilFrontY + 6).toFixed(1)} ${pilFrontX.toFixed(1)} ${pilFrontY.toFixed(1)}`,
  `Q ${(lerpN(pilBackX, pilFrontX, 0.5) - 6).toFixed(1)} ${(lerpN(pilBackY, pilFrontY, 0.5) - 2).toFixed(1)} ${pilBackX.toFixed(1)} ${pilBackY.toFixed(1)}`,
  'Z',
].join(' ');

// Parede esquerda e tábuas do piso convergindo exatamente para ROOM_VP
const leftWallFloorYAtZero = Number(
  (ROOM_VP.y + (248 - ROOM_VP.y) * (ROOM_VP.x / (ROOM_VP.x - 112))).toFixed(1)
);
const leftBaseTopYAtZero = Number(
  (ROOM_VP.y + (236 - ROOM_VP.y) * (ROOM_VP.x / (ROOM_VP.x - 112))).toFixed(1)
);
const floorPlankBackXs = [148, 214, 282, 352, 422, 492, 562, 632, 702];
const floorHorizontalYs = [264, 286, 314, 350, 396];
const leftWallXAtY = (y: number) => Math.max(0, 112 * (1 - (y - 248) / (leftWallFloorYAtZero - 248)));

// Criado-mudo em perspectiva 1-ponto verdadeira, à esquerda da cabeceira (sem sobreposição!)
const nsBackL = 118;
const nsBackR = 154;
const nsFloorBackY = 254;
const nsFloorFrontY = 276;
const nsScaleF = (nsFloorFrontY - ROOM_VP.y) / (nsFloorBackY - ROOM_VP.y);
const nsFrontL = Number(projectDepthX(nsBackL, nsFloorBackY, nsFloorFrontY).toFixed(1));
const nsFrontR = Number(projectDepthX(nsBackR, nsFloorBackY, nsFloorFrontY).toFixed(1));
const nsH = 56;
const nsBackTopY = nsFloorBackY - nsH;
const nsFrontTopY = Number((nsFloorFrontY - nsH * nsScaleF).toFixed(1));
const nsTopPoly = `${nsBackL},${nsBackTopY} ${nsBackR},${nsBackTopY} ${nsFrontR},${nsFrontTopY} ${nsFrontL},${nsFrontTopY}`;
const nsRightPoly = `${nsBackR},${nsBackTopY} ${nsFrontR},${nsFrontTopY} ${nsFrontR},${nsFloorFrontY} ${nsBackR},${nsFloorBackY}`;
const nsFrontPoly = `${nsFrontL},${nsFrontTopY} ${nsFrontR},${nsFrontTopY} ${nsFrontR},${nsFloorFrontY} ${nsFrontL},${nsFloorFrontY}`;
const nsMidTopX = lerpN(nsBackL, nsFrontR, 0.5) - 2;
const nsMidTopY = lerpN(nsBackTopY, nsFrontTopY, 0.5);

export default function MadrugadaScene({
  mood,
  hasHeadphones,
  hasGlasses,
  speech,
  soundEnabled,
  wakeTriggerId,
  sleepTriggerId,
  onStateChange,
  onWakeComplete,
  onWakeNow,
  onSleepNow,
  onHeadClick,
  onBellyClick,
  showControls = true,
}: MadrugadaSceneProps) {
  const svgRef = useRef<SVGSVGElement>(null);

  const isWakingRef = useRef(false);
  const isPausedRef = useRef(false);
  const elapsedMsRef = useRef(0);
  const ambientMsRef = useRef(0);
  const lastFrameRef = useRef<number | null>(null);
  const speedRef = useRef<1 | 2>(1);
  const reducedMotionRef = useRef(false);
  const prevStateRef = useRef<WakeState>('DORMINDO');
  const completedEmittedRef = useRef(false);
  const prevWakeTriggerRef = useRef(wakeTriggerId);
  const prevSleepTriggerRef = useRef(sleepTriggerId);
  const soundEnabledRef = useRef(soundEnabled);
  const onStateChangeRef = useRef(onStateChange);
  const onWakeCompleteRef = useRef(onWakeComplete);
  const pendingTimersRef = useRef<number[]>([]);
  const lastLookRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);
  useEffect(() => {
    onStateChangeRef.current = onStateChange;
  }, [onStateChange]);
  useEffect(() => {
    onWakeCompleteRef.current = onWakeComplete;
  }, [onWakeComplete]);

  const [sceneFrame, setSceneFrame] = useState(() => ({
    elapsedMs: 0,
    ambientMs: 0,
    isWaking: false,
    evaluated: evaluateWakeTimeline(0, 0, false),
  }));
  const [isPaused, setIsPaused] = useState(false);
  const [speed, setSpeed] = useState<1 | 2>(1);
  const [look, setLook] = useState({ x: 0, y: 0 });
  const [reducedMotion, setReducedMotion] = useState(false);

  const scheduleTimer = useCallback((fn: () => void) => {
    const id = window.setTimeout(() => {
      pendingTimersRef.current = pendingTimersRef.current.filter((t) => t !== id);
      fn();
    }, 0);
    pendingTimersRef.current.push(id);
  }, []);

  useEffect(() => {
    return () => {
      pendingTimersRef.current.forEach((id) => window.clearTimeout(id));
      pendingTimersRef.current = [];
    };
  }, []);

  const emitStateTransition = useCallback((nextState: WakeState) => {
    if (prevStateRef.current === nextState) return;
    prevStateRef.current = nextState;
    onStateChangeRef.current?.(nextState);

    if (soundEnabledRef.current) {
      if (nextState === 'DESPERTANDO' || nextState === 'ALONGANDO') bearSound.yawn();
      else if (nextState === 'LEVANTANDO') bearSound.wake();
      else if (nextState === 'ACENANDO') bearSound.happy();
      else if (nextState === 'DORMINDO') bearSound.sleep();
    }
  }, []);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const apply = () => {
      reducedMotionRef.current = mq.matches;
      setReducedMotion(mq.matches);
    };
    const initId = window.setTimeout(apply, 0);
    mq.addEventListener('change', apply);
    return () => {
      window.clearTimeout(initId);
      mq.removeEventListener('change', apply);
    };
  }, []);

  useEffect(() => {
    if (wakeTriggerId === prevWakeTriggerRef.current) return;
    prevWakeTriggerRef.current = wakeTriggerId;

    if (isWakingRef.current && elapsedMsRef.current < TOTAL_WAKE_DURATION_MS) return;

    isWakingRef.current = true;
    isPausedRef.current = false;
    completedEmittedRef.current = false;

    if (reducedMotionRef.current) {
      elapsedMsRef.current = TOTAL_WAKE_DURATION_MS;
      emitStateTransition('TRABALHANDO');
      completedEmittedRef.current = true;
      scheduleTimer(() => {
        setIsPaused(false);
        setSceneFrame({
          elapsedMs: TOTAL_WAKE_DURATION_MS,
          ambientMs: ambientMsRef.current,
          isWaking: true,
          evaluated: evaluateWakeTimeline(TOTAL_WAKE_DURATION_MS, ambientMsRef.current, true),
        });
        onWakeCompleteRef.current?.();
      });
      return;
    }

    elapsedMsRef.current = 0;
    lastFrameRef.current = null;
    emitStateTransition('PERCEBENDO');
    scheduleTimer(() => {
      setIsPaused(false);
      setSceneFrame({
        elapsedMs: 0,
        ambientMs: ambientMsRef.current,
        isWaking: true,
        evaluated: evaluateWakeTimeline(0, ambientMsRef.current, true),
      });
    });
  }, [wakeTriggerId, emitStateTransition, scheduleTimer]);

  useEffect(() => {
    if (sleepTriggerId === prevSleepTriggerRef.current) return;
    prevSleepTriggerRef.current = sleepTriggerId;

    isWakingRef.current = false;
    isPausedRef.current = false;
    completedEmittedRef.current = false;
    elapsedMsRef.current = 0;
    lastFrameRef.current = null;
    emitStateTransition('DORMINDO');
    scheduleTimer(() => {
      setIsPaused(false);
      setSceneFrame({
        elapsedMs: 0,
        ambientMs: ambientMsRef.current,
        isWaking: false,
        evaluated: evaluateWakeTimeline(0, ambientMsRef.current, false),
      });
    });
  }, [sleepTriggerId, emitStateTransition, scheduleTimer]);

  useEffect(() => {
    let rafId = 0;

    const handleVisibility = () => {
      if (document.hidden) lastFrameRef.current = null;
    };
    document.addEventListener('visibilitychange', handleVisibility);

    const tick = (now: number) => {
      if (lastFrameRef.current === null) {
        lastFrameRef.current = now;
      }
      const rawDt = Math.min(64, Math.max(0, now - lastFrameRef.current));
      lastFrameRef.current = now;

      // Não dispara setState em loop quando pausado ou aba oculta
      if (isPausedRef.current || document.hidden) {
        rafId = requestAnimationFrame(tick);
        return;
      }

      ambientMsRef.current += rawDt;

      if (isWakingRef.current && elapsedMsRef.current < TOTAL_WAKE_DURATION_MS) {
        elapsedMsRef.current = Math.min(
          TOTAL_WAKE_DURATION_MS,
          elapsedMsRef.current + rawDt * speedRef.current
        );
      }

      const evalResult = evaluateWakeTimeline(
        elapsedMsRef.current,
        ambientMsRef.current,
        isWakingRef.current
      );

      if (evalResult.state !== prevStateRef.current) {
        emitStateTransition(evalResult.state);
      }

      if (
        isWakingRef.current &&
        evalResult.isComplete &&
        !completedEmittedRef.current
      ) {
        completedEmittedRef.current = true;
        onWakeCompleteRef.current?.();
      }

      setSceneFrame({
        elapsedMs: elapsedMsRef.current,
        ambientMs: ambientMsRef.current,
        isWaking: isWakingRef.current,
        evaluated: evalResult,
      });

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [emitStateTransition]);

  const handleTogglePause = () => {
    setIsPaused((prev) => {
      const next = !prev;
      isPausedRef.current = next;
      return next;
    });
  };

  const handleToggleSpeed = () => {
    setSpeed((prev) => {
      const next = prev === 1 ? 2 : 1;
      speedRef.current = next;
      return next;
    });
  };

  const handleJumpToState = (targetId: WakeState) => {
    const meta = WAKE_TIMELINE.find((m) => m.id === targetId);
    if (!meta) return;

    if (targetId === 'DORMINDO') {
      onSleepNow();
      return;
    }

    isWakingRef.current = true;
    const span = Math.max(0, meta.endMs - meta.startMs);
    const jumpMs =
      targetId === 'TRABALHANDO'
        ? TOTAL_WAKE_DURATION_MS
        : meta.startMs + Math.round(span * 0.5);

    elapsedMsRef.current = jumpMs;
    completedEmittedRef.current = targetId === 'TRABALHANDO';
    isPausedRef.current = targetId !== 'TRABALHANDO';
    setIsPaused(isPausedRef.current);
    lastFrameRef.current = null;
    emitStateTransition(targetId);
    setSceneFrame({
      elapsedMs: jumpMs,
      ambientMs: ambientMsRef.current,
      isWaking: true,
      evaluated: evaluateWakeTimeline(jumpMs, ambientMsRef.current, true),
    });
  };

  const handlePointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.52;
    const dx = e.clientX - cx;
    const dy = e.clientY - cy;
    const dist = Math.hypot(dx, dy) || 1;
    const str = Math.min(1, dist / 240);
    const nx = (dx / dist) * 5.0 * str;
    const ny = (dy / dist) * 4.0 * str;
    if (
      Math.abs(nx - lastLookRef.current.x) > 0.12 ||
      Math.abs(ny - lastLookRef.current.y) > 0.12
    ) {
      lastLookRef.current = { x: nx, y: ny };
      setLook({ x: nx, y: ny });
    }
  };

  const handlePointerLeave = () => {
    lastLookRef.current = { x: 0, y: 0 };
    setLook({ x: 0, y: 0 });
  };

  const { evaluated } = sceneFrame;
  const blanket = useMemo(() => buildBlanketPaths(evaluated.pose), [evaluated.pose]);

  const { pose, state, stateMeta, showBubble, bubbleScale, speechVisibleChars } = evaluated;

  // Óculos saem durante sono profundo; fones nunca aparecem deitado/acordando/retirando o lençol
  const showGlassesInBed =
    state !== 'DORMINDO' && state !== 'PERCEBENDO' && state !== 'DESPERTANDO';

  const activeMoodOverride = state === 'TRABALHANDO' ? mood : null;

  const isInWakeSequence =
    sceneFrame.isWaking && state !== 'DORMINDO' && state !== 'TRABALHANDO';

  // Enquanto estiver deitado/puxando o lençol, o lençol fica SOBRE o corpo do urso.
  // Assim que começa a sair pela lateral da cama e caminha até a câmera, o lençol permanece
  // ao fundo sobre o colchão (ATRÁS do urso)!
  const isOnBed =
    state === 'DORMINDO' ||
    state === 'PERCEBENDO' ||
    state === 'DESPERTANDO' ||
    state === 'RETIRANDO_LENCOL';
  const showHeadphonesInBed = !isOnBed;

  const steamPhase = sceneFrame.ambientMs * 0.0014;
  const steamDrift1 = Math.sin(steamPhase) * 3.2;
  const steamDrift2 = Math.cos(steamPhase * 0.85) * 3.2;

  const bubbleText = showBubble
    ? WAKE_DIALOGUE.slice(0, speechVisibleChars)
    : state === 'TRABALHANDO' && speech
      ? speech
      : null;

  const isTimedBubble = showBubble && bubbleScale > 0.02;
  const renderWorkingBubble = !showBubble && state === 'TRABALHANDO' && Boolean(speech);

  const progressRatio = sceneFrame.isWaking
    ? Math.min(1, sceneFrame.elapsedMs / TOTAL_WAKE_DURATION_MS)
    : 0;

  // Sombra de contato dinâmica acompanha posição, escala em perspectiva e elevação da passada
  const footLift = Math.max(0, pose.footFloorY - (pose.rootY + FOOT_SOLE_LOCAL_Y * pose.rootScale));
  const liftScale = Math.max(0.84, 1 - footLift * 0.014);
  const shadowRx = 82 * pose.rootScale * liftScale;
  const shadowRy = 16 * pose.rootScale * liftScale;

  // Bloco reutilizável do lençol deformável em perspectiva 3/4
  const blanketNode = (
    <g aria-hidden="true">
      <path d={blanket.shadowPath} fill="#140e0a" opacity="0.34" />
      <path d={blanket.bodyPath} fill="url(#mad-blanket)" />
      <path d={blanket.bodyPath} fill="url(#mad-quilt)" />
      <g clipPath="url(#mad-blanket-clip)" fill="none" strokeLinecap="round">
        {blanket.creasePaths.map((d, idx) => (
          <path
            key={idx}
            d={d}
            stroke={idx === 1 ? '#1e2c40' : '#8cb0d8'}
            strokeWidth={idx === 1 ? 4.5 : 2.5}
            opacity={idx === 1 ? 0.36 : 0.22}
          />
        ))}
        <path
          d={blanket.highlightPath}
          stroke="#ffe2a8"
          strokeWidth="10"
          opacity={0.1 + pose.lampGlow * 0.14}
        />
      </g>
      <path
        d={blanket.cuffPath}
        fill="url(#mad-cuff)"
        stroke="#b7a794"
        strokeWidth="0.9"
      />
    </g>
  );

  return (
    <div className="flex flex-col w-full">
      {/* Main Fixed-Camera 3/4 Perspective Bedroom Stage */}
      <div className="relative w-full aspect-[760/440] bg-[#09111f] overflow-hidden select-none">
        <svg
          ref={svgRef}
          viewBox="0 0 760 440"
          className="w-full h-full block"
          onPointerMove={handlePointerMove}
          onPointerLeave={handlePointerLeave}
          role="img"
          aria-label={`Cena da madrugada em perspectiva 3/4: urso ${stateMeta.label.toLowerCase()}`}
        >
          <defs>
            <BearDefs />
            {/* Paredes */}
            <linearGradient id="mad-wall-back" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#101b2e" />
              <stop offset="0.65" stopColor="#17243b" />
              <stop offset="1" stopColor="#111b2c" />
            </linearGradient>
            <linearGradient id="mad-wall-left" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor="#0b1322" />
              <stop offset="1" stopColor="#142034" />
            </linearGradient>
            {/* Chão em perspectiva */}
            <linearGradient id="mad-floor" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#261a14" />
              <stop offset="0.4" stopColor="#35241b" />
              <stop offset="1" stopColor="#1c120d" />
            </linearGradient>
            {/* Céu estrelado */}
            <linearGradient id="mad-sky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#070e1b" />
              <stop offset="0.58" stopColor="#0f1f38" />
              <stop offset="1" stopColor="#1c3050" />
            </linearGradient>
            {/* Madeira & cama */}
            <linearGradient id="mad-wood-head" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#75523c" />
              <stop offset="0.55" stopColor="#523728" />
              <stop offset="1" stopColor="#362319" />
            </linearGradient>
            <linearGradient id="mad-wood-rail" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#825a42" />
              <stop offset="1" stopColor="#462e21" />
            </linearGradient>
            <linearGradient id="mad-mattress-top" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#faf2e6" />
              <stop offset="0.6" stopColor="#e8dac8" />
              <stop offset="1" stopColor="#d1c2b0" />
            </linearGradient>
            <linearGradient id="mad-mattress-front" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#e3d5c3" />
              <stop offset="1" stopColor="#bfb09d" />
            </linearGradient>
            <linearGradient id="mad-pillow" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#fffaf3" />
              <stop offset="0.65" stopColor="#eee2d2" />
              <stop offset="1" stopColor="#cbbca9" />
            </linearGradient>
            <linearGradient id="mad-blanket" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#6c8fb6" />
              <stop offset="0.52" stopColor="#446184" />
              <stop offset="1" stopColor="#26384f" />
            </linearGradient>
            <linearGradient id="mad-cuff" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#faf3e8" />
              <stop offset="0.55" stopColor="#e7dbca" />
              <stop offset="1" stopColor="#c9bba8" />
            </linearGradient>
            <radialGradient id="mad-lamp-halo" cx="50%" cy="50%" r="50%">
              <stop offset="0" stopColor="#ffdc8c" stopOpacity="0.48" />
              <stop offset="0.45" stopColor="#ffab4a" stopOpacity="0.16" />
              <stop offset="1" stopColor="#ff9933" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="mad-moonbeam" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#9ec8ff" stopOpacity="0.16" />
              <stop offset="1" stopColor="#9ec8ff" stopOpacity="0" />
            </linearGradient>
            <radialGradient id="mad-rug" cx="50%" cy="46%" r="52%">
              <stop offset="0" stopColor="#6e4b3c" />
              <stop offset="0.62" stopColor="#4d3328" />
              <stop offset="1" stopColor="#35221b" />
            </radialGradient>
            <pattern
              id="mad-quilt"
              width="24"
              height="24"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(42)"
            >
              <line x1="0" y1="0" x2="0" y2="24" stroke="#fff6e8" strokeWidth="1" strokeOpacity="0.08" />
              <line x1="0" y1="0" x2="24" y2="0" stroke="#fff6e8" strokeWidth="1" strokeOpacity="0.08" />
            </pattern>
            <clipPath id="mad-window-clip">
              <rect x="468" y="38" width="192" height="140" rx="16" />
            </clipPath>
            <clipPath id="mad-blanket-clip">
              <path d={blanket.bodyPath} />
            </clipPath>
          </defs>

          {/* ========== PLANO 1: FUNDO (paredes em perspectiva única 1-ponto) ========== */}
          <rect x="112" y="0" width="648" height="248" fill="url(#mad-wall-back)" />
          {/* Parede lateral esquerda alinhada ao ponto de fuga ROOM_VP (430, -30) */}
          <polygon points={`0,0 112,0 112,248 0,${leftWallFloorYAtZero}`} fill="url(#mad-wall-left)" />
          <line x1="112" y1="0" x2="112" y2="248" stroke="#080f1a" strokeWidth="2" opacity="0.6" />
          {/* Painéis sutis de madeira na parede do fundo */}
          <g stroke="#0d1524" strokeWidth="1.4" opacity="0.34">
            <line x1="204" y1="0" x2="204" y2="248" />
            <line x1="296" y1="0" x2="296" y2="248" />
            <line x1="388" y1="0" x2="388" y2="248" />
            <line x1="480" y1="0" x2="480" y2="248" />
            <line x1="686" y1="0" x2="686" y2="248" />
          </g>
          {/* Rodapé */}
          <rect x="112" y="236" width="648" height="12" fill="#2b1e17" />
          <polygon
            points={`0,${leftBaseTopYAtZero} 112,236 112,248 0,${leftWallFloorYAtZero}`}
            fill="#201611"
          />

          {/* Janela noturna na parede do fundo à direita (mantém a cama livre à esquerda!) */}
          <g>
            <rect x="460" y="30" width="208" height="156" rx="20" fill="#3a281e" />
            <g clipPath="url(#mad-window-clip)">
              <rect x="468" y="38" width="192" height="140" fill="url(#mad-sky)" />
              {NIGHT_STARS.map((s, i) => {
                const twinkle = reducedMotion
                  ? s.op
                  : s.op * (0.62 + 0.38 * Math.sin(sceneFrame.ambientMs * 0.002 + i * 1.4));
                return (
                  <circle
                    key={i}
                    cx={s.x}
                    cy={s.y}
                    r={s.r}
                    fill="#fff6dc"
                    opacity={twinkle}
                  />
                );
              })}
              {/* Lua crescente */}
              <circle cx="606" cy="72" r="28" fill="#f7ebc4" opacity="0.1" />
              <path
                d="M610 52 A18 18 0 1 0 623 80 A14 14 0 1 1 610 52 Z"
                fill="#f8ecc8"
              />
              {/* Montanha e pinheiros */}
              <path d="M464 142 Q524 116 576 132 T664 126 V186 H464 Z" fill="#0b1729" />
              <path
                d="M490 176 L500 128 L510 176 Z M508 176 L521 116 L534 176 Z M614 176 L625 124 L636 176 Z"
                fill="#07101f"
              />
              {!reducedMotion &&
                CABIN_FIREFLIES.slice(0, 2).map((f, idx) => (
                  <circle
                    key={idx}
                    cx={f.x + Math.sin(sceneFrame.ambientMs * 0.001 + f.phase) * f.dx}
                    cy={f.y + Math.cos(sceneFrame.ambientMs * 0.0008 + f.phase) * f.dy}
                    r="1.8"
                    fill="#ffe599"
                    opacity={0.35 + 0.28 * Math.sin(sceneFrame.ambientMs * 0.0024 + f.phase)}
                  />
                ))}
            </g>
            <rect
              x="468"
              y="38"
              width="192"
              height="140"
              rx="16"
              fill="none"
              stroke="#5c3e2d"
              strokeWidth="5"
            />
            <line x1="564" y1="38" x2="564" y2="178" stroke="#4a3123" strokeWidth="4" />
            <line x1="468" y1="108" x2="660" y2="108" stroke="#4a3123" strokeWidth="4" />
            <rect x="454" y="176" width="220" height="10" rx="5" fill="#6b4935" />
          </g>

          {/* ========== PLANO 2: CHÃO EM PERSPECTIVA ÚNICA (ROOM_VP = 430, -30) ========== */}
          <polygon
            points={`112,248 760,248 760,440 0,440 0,${leftWallFloorYAtZero}`}
            fill="url(#mad-floor)"
          />
          <g stroke="#1b120d" strokeWidth="1.2" opacity="0.46">
            {floorPlankBackXs.map((bx) => (
              <line
                key={bx}
                x1={bx}
                y1="248"
                x2={projectDepthX(bx, 248, 440).toFixed(1)}
                y2="440"
              />
            ))}
            {floorHorizontalYs.map((fy) => (
              <line
                key={fy}
                x1={leftWallXAtY(fy).toFixed(1)}
                y1={fy}
                x2="760"
                y2={fy}
              />
            ))}
          </g>

          {/* Feixe suave de luar cruzando o piso */}
          <polygon points="468,186 658,186 588,430 330,430" fill="url(#mad-moonbeam)" />

          {/* Tapete oval em perspectiva guiando o olho da cama ao primeiro plano */}
          <ellipse cx="384" cy="368" rx="224" ry="48" fill="url(#mad-rug)" opacity="0.86" />
          <ellipse
            cx="384"
            cy="368"
            rx="196"
            ry="38"
            fill="none"
            stroke="#c9935e"
            strokeWidth="2"
            strokeDasharray="7 7"
            opacity="0.3"
          />

          {/* ========== PLANO 3: CRIADO-MUDO & ABAJUR (perspectiva única, livre da cabeceira) ========== */}
          <circle
            cx={nsMidTopX}
            cy={nsMidTopY - 30}
            r={62 + pose.lampGlow * 24}
            fill="url(#mad-lamp-halo)"
            opacity={0.22 + pose.lampGlow * 0.36}
          />
          <g>
            {/* Sombra justa no piso sob o criado-mudo */}
            <polygon
              points={`${nsBackL - 2},${nsFloorBackY + 1} ${nsBackR + 3},${nsFloorBackY + 1} ${nsFrontR + 4},${nsFloorFrontY + 2} ${nsFrontL - 3},${nsFloorFrontY + 2}`}
              fill="#0c0806"
              opacity="0.45"
            />
            <polygon
              points={nsRightPoly}
              fill="#382419"
              stroke="#241610"
              strokeWidth="0.8"
            />
            <polygon
              points={nsFrontPoly}
              fill="url(#mad-wood-head)"
              stroke="#8c644b"
              strokeWidth="0.8"
              strokeOpacity="0.45"
            />
            <polygon
              points={nsTopPoly}
              fill="#6e4d38"
              stroke="#9a7156"
              strokeWidth="0.8"
              strokeOpacity="0.5"
            />
            {/* Duas gavetas alinhadas à face frontal horizontal */}
            <rect
              x={nsFrontL + 5}
              y={nsFrontTopY + 8}
              width={nsFrontR - nsFrontL - 10}
              height={18}
              rx="2.5"
              fill="#462e21"
              opacity="0.8"
            />
            <rect
              x={(nsFrontL + nsFrontR) / 2 - 5}
              y={nsFrontTopY + 15}
              width={10}
              height={3.2}
              rx="1.5"
              fill="#d9a66b"
            />
            <rect
              x={nsFrontL + 5}
              y={nsFrontTopY + 31}
              width={nsFrontR - nsFrontL - 10}
              height={19}
              rx="2.5"
              fill="#462e21"
              opacity="0.8"
            />
            <rect
              x={(nsFrontL + nsFrontR) / 2 - 5}
              y={nsFrontTopY + 39}
              width={10}
              height={3.2}
              rx="1.5"
              fill="#d9a66b"
            />
            {/* Abajur quente sobre o tampo */}
            <g transform={`translate(${nsMidTopX.toFixed(1)} ${(nsMidTopY - 2).toFixed(1)})`}>
              <ellipse cx="0" cy="0" rx="12" ry="3.5" fill="#3a271d" />
              <rect x="-2.5" y="-23" width="5" height="23" rx="2" fill="#4f382b" />
              <path
                d="M-14 -21 L-8 -42 Q0 -47 8 -42 L14 -21 Z"
                fill={pose.lampGlow > 0.6 ? '#ffe099' : '#c99a5c'}
                stroke="#e5b873"
                strokeWidth="1.2"
              />
              <ellipse
                cx="0"
                cy="-21"
                rx="14"
                ry="3.2"
                fill={pose.lampGlow > 0.6 ? '#fff2cc' : '#a87c42'}
              />
            </g>
            {/* Caneca de chá com vapor discreto */}
            <g transform={`translate(${(nsMidTopX + 10).toFixed(1)} ${(nsMidTopY - 7).toFixed(1)}) scale(0.62)`}>
              <rect x="0" y="2" width="15" height="14" rx="3.2" fill="#e6c496" stroke="#b98e59" strokeWidth="1" />
              <path d="M15 5 C20 5 20 11 15 11" fill="none" stroke="#e6c496" strokeWidth="2.2" strokeLinecap="round" />
              {!reducedMotion && (
                <>
                  <path
                    d={`M5 0 Q${5 + steamDrift1} -8 5 -14`}
                    fill="none"
                    stroke="#fff5e6"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    opacity="0.45"
                  />
                  <path
                    d={`M11 -1 Q${11 + steamDrift2} -9 10 -16`}
                    fill="none"
                    stroke="#fff5e6"
                    strokeWidth="1.4"
                    strokeLinecap="round"
                    opacity="0.32"
                  />
                </>
              )}
            </g>
          </g>

          {/* ========== PLANO 4: CAMA LITERAL EM PERSPECTIVA LATERAL 3/4 (VP ÚNICO) ========== */}
          <g>
            {/* Sombra projetada justa no chão, exatamente sob os 4 pés */}
            <polygon points={bedShadowPoly} fill="#0c0806" opacity="0.55" />

            {/* Pés traseiros apoiados exatamente em floorBackY (256) */}
            <rect
              x={headBackFloor.x - 5}
              y={railBackBotY - 2}
              width="10"
              height={headBackFloor.y - railBackBotY + 2}
              rx="2.5"
              fill="#2b1b13"
            />
            <rect
              x={footBackFloor.x - 5}
              y={railBackBotY - 2}
              width="10"
              height={footBackFloor.y - railBackBotY + 2}
              rx="2.5"
              fill="#2b1b13"
            />

            {/* Travessa traseira sutil entre os pés traseiros */}
            <rect
              x={headBackFloor.x}
              y={matBackBotY}
              width={footBackFloor.x - headBackFloor.x}
              height={railBackBotY - matBackBotY}
              fill="#3d271c"
            />

            {/* Cabeceira ripada alinhada 100% à profundidade do colchão */}
            <polygon
              points={headboardPoly}
              fill="url(#mad-wood-head)"
              stroke="#8f684e"
              strokeWidth="1"
              strokeOpacity="0.4"
            />
            <g stroke="#2a1911" strokeWidth="1.6" opacity="0.38">
              {headboardSlats.map((slat, i) => (
                <line key={i} x1={slat.x} y1={slat.y1} x2={slat.x} y2={slat.y2} />
              ))}
            </g>
            {/* Postes verticais da cabeceira (descem retos até o chão!) */}
            <rect
              x={headBackFloor.x - 5}
              y={headTopBack.y - 4}
              width="10"
              height={headBackFloor.y - headTopBack.y + 4}
              rx="3.5"
              fill="#462e21"
            />
            <rect
              x={headFrontFloor.x - 5.5}
              y={headTopFront.y - 4}
              width="11"
              height={headFrontFloor.y - headTopFront.y + 4}
              rx="3.5"
              fill="#5c3d2d"
            />
            {/* Barra superior chanfrada da cabeceira */}
            <line
              x1={headTopBack.x}
              y1={headTopBack.y - 1}
              x2={headTopFront.x}
              y2={headTopFront.y - 1}
              stroke="#8c6248"
              strokeWidth="6"
              strokeLinecap="round"
            />

            {/* Colchão retangular coerente: topo horizontal + lateral frontal + ponta direita */}
            <polygon
              points={mattressTopPoly}
              fill="url(#mad-mattress-top)"
              stroke="#c9b8a5"
              strokeWidth="0.9"
            />
            <polygon points={mattressEndPoly} fill="#c4b3a0" />
            <polygon
              points={mattressFrontPoly}
              fill="url(#mad-mattress-front)"
              stroke="#b8a895"
              strokeWidth="0.6"
            />
            {/* Costura/vivo sutil ao longo da borda frontal do colchão */}
            <line
              x1={headFront.x + 1}
              y1={headFront.y + 1.5}
              x2={footFront.x - 1}
              y2={footFront.y + 1.5}
              stroke="#ffffff"
              strokeWidth="1.2"
              opacity="0.45"
            />

            {/* Travesseiro apoiado diretamente contra a cabeceira */}
            <path
              d={pillowPath}
              fill="url(#mad-pillow)"
              stroke="#cbbba8"
              strokeWidth="1"
            />
            <ellipse
              cx={(pilBackX + pilFrontX) / 2 + 24}
              cy={(pilBackY + pilFrontY) / 2 - 1}
              rx="18"
              ry="5"
              fill="#ffffff"
              opacity="0.42"
            />

            {/* Peseira baixa de madeira na extremidade direita */}
            <polygon
              points={footboardPoly}
              fill="url(#mad-wood-head)"
              stroke="#2d1c14"
              strokeWidth="0.8"
            />
            <rect
              x={footBackFloor.x - 4.5}
              y={footTopBack.y - 3}
              width="9"
              height={footBackFloor.y - footTopBack.y + 3}
              rx="3"
              fill="#462e21"
            />
            <rect
              x={footFrontFloor.x - 5}
              y={footTopFront.y - 3}
              width="10"
              height={footFrontFloor.y - footTopFront.y + 3}
              rx="3"
              fill="#5c3d2d"
            />
            <line
              x1={footTopBack.x}
              y1={footTopBack.y - 1}
              x2={footTopFront.x}
              y2={footTopFront.y - 1}
              stroke="#8c6248"
              strokeWidth="5"
              strokeLinecap="round"
            />

            {/* Travessa frontal de madeira + pés frontais (quando urso já saiu da cama, fica atrás dele) */}
            {!isOnBed && (
              <g>
                <polygon points={railFrontPoly} fill="url(#mad-wood-rail)" />
                <rect
                  x={headFrontFloor.x - 5.5}
                  y={railFrontBotY - 2}
                  width="11"
                  height={headFrontFloor.y - railFrontBotY + 2}
                  rx="3"
                  fill="#3a251b"
                />
                <rect
                  x={footFrontFloor.x - 5.5}
                  y={railFrontBotY - 2}
                  width="11"
                  height={footFrontFloor.y - railFrontBotY + 2}
                  rx="3"
                  fill="#3a251b"
                />
              </g>
            )}
          </g>

          {/* Lençol quando urso já saiu da cama (permanece amassado sobre o colchão AO FUNDO!) */}
          {!isOnBed && blanketNode}

          {/* ========== PLANO 5: SOMBRA DE CONTATO NO PISO ========== */}
          {pose.shadowOpacity > 0.01 && (
            <ellipse
              cx={pose.rootX}
              cy={pose.footFloorY}
              rx={shadowRx}
              ry={shadowRy}
              fill="#0c0806"
              opacity={pose.shadowOpacity}
            />
          )}

          {/* ========== PLANO 6: PERSONAGEM ORIGINAL ARTICULADO (urso6 exato!) ========== */}
          <BearCoreLayer
            pose={pose}
            moodOverride={activeMoodOverride}
            hasHeadphones={showHeadphonesInBed && hasHeadphones}
            hasGlasses={showGlassesInBed && hasGlasses}
            lookX={look.x}
            lookY={look.y}
            onHeadClick={onHeadClick}
            onBellyClick={onBellyClick}
          />

          {/* Base frontal da cama (sempre alinhada em floorFrontY = 298, atrás do lençol caído) */}
          {isOnBed && (
            <g>
              <polygon points={railFrontPoly} fill="url(#mad-wood-rail)" />
              <rect
                x={headFrontFloor.x - 5.5}
                y={railFrontBotY - 2}
                width="11"
                height={headFrontFloor.y - railFrontBotY + 2}
                rx="3"
                fill="#3a251b"
              />
              <rect
                x={footFrontFloor.x - 5.5}
                y={railFrontBotY - 2}
                width="11"
                height={footFrontFloor.y - railFrontBotY + 2}
                rx="3"
                fill="#3a251b"
              />
            </g>
          )}

          {/* Lençol SOBRE o urso enquanto dorme ou puxa o tecido */}
          {isOnBed && blanketNode}

          {/* Braços frontais sempre por cima da borda do lençol quando agarrando/esfregando */}
          <BearFrontArmsLayer pose={pose} />

          {/* ========== PLANO 7: BALÃO DE FALA NO PRIMEIRO PLANO ========== */}
          {isTimedBubble && bubbleText && (
            <g
              transform={`translate(${Math.min(550, Math.max(210, pose.rootX)).toFixed(1)} 92) scale(${bubbleScale.toFixed(3)})`}
            >
              <rect
                x="-174"
                y="-34"
                width="348"
                height="58"
                rx="22"
                fill="#fff8ec"
                stroke="#e9d2b2"
                strokeWidth="1.5"
              />
              <path d="M-10 23 L0 36 L12 23 Z" fill="#fff8ec" />
              <text
                x="0"
                y="1"
                textAnchor="middle"
                fill="#3d2b20"
                fontSize="13.5"
                fontWeight="600"
                fontFamily="var(--teddy-font-sans), sans-serif"
              >
                {bubbleText}
              </text>
            </g>
          )}
        </svg>

        {/* Overlay speech bubble in TRABALHANDO mode */}
        {renderWorkingBubble && (
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-none absolute top-4 left-1/2 -translate-x-1/2 max-w-[290px] sm:max-w-[340px] px-4 py-2.5 rounded-2xl bg-[#fff7ea] text-[#3d2b20] border border-[#eed7b8] text-xs sm:text-sm font-medium text-center leading-snug shadow-[0_12px_28px_rgba(0,0,0,0.3)]"
          >
            {speech}
          </div>
        )}
      </div>

      {/* Integrated 11-State Timeline & Playback Controls */}
      {showControls && (
      <div className="bg-[#0a1422]/95 border-t border-[#ffd98a]/15 px-4 sm:px-6 py-3.5 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-xs text-[#ffd98a] font-semibold">
              <span>{stateMeta.label}</span>
              <span aria-hidden="true" className="text-[#ffd98a]/40">·</span>
              <span className="font-mono text-[11px] tabular-nums text-[#e7dccb]/65">
                {Math.min(TOTAL_WAKE_DURATION_MS / 1000, sceneFrame.elapsedMs / 1000).toFixed(1)}s /{' '}
                {(TOTAL_WAKE_DURATION_MS / 1000).toFixed(1)}s
              </span>
            </div>
            <p className="text-xs text-[#e7dccb]/70 truncate mt-0.5">{stateMeta.description}</p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {isInWakeSequence && (
              <>
                <button
                  type="button"
                  onClick={handleTogglePause}
                  aria-label={isPaused ? 'Retomar animação' : 'Pausar animação'}
                  className="min-h-[36px] px-3 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-[#fff5e6] text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {isPaused ? (
                    <>
                      <Play className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Retomar</span>
                    </>
                  ) : (
                    <>
                      <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Pausar</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleToggleSpeed}
                  aria-label="Alternar velocidade"
                  className="min-h-[36px] px-2.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-[#ffd98a] font-mono text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  {speed}×
                </button>
              </>
            )}

            {state === 'DORMINDO' ? (
              <button
                type="button"
                onClick={onWakeNow}
                className="min-h-[36px] px-3.5 rounded-lg bg-[#ffbd59] hover:bg-[#ffc975] text-[#22150b] text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Sun className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Acordar</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onSleepNow}
                className="min-h-[36px] px-3.5 rounded-lg bg-[#ffbd59]/18 hover:bg-[#ffbd59]/28 text-[#ffd98a] border border-[#ffbd59]/35 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                {state === 'TRABALHANDO' ? (
                  <>
                    <BedDouble className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Dormir</span>
                  </>
                ) : (
                  <>
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Reiniciar</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        {/* Continuous progress hairline (GPU-composited scaleX, zero layout thrash) */}
        <div className="h-1 w-full rounded-full bg-white/[0.08] overflow-hidden">
          <div
            className="h-full w-full rounded-full bg-gradient-to-r from-[#ff9e3d] to-[#ffd98a] origin-left"
            style={{ transform: `scaleX(${progressRatio.toFixed(4)})` }}
          />
        </div>

        {/* Scrollable 11-state scrubber */}
        <div
          className="flex items-center gap-1 overflow-x-auto pb-0.5"
          role="tablist"
          aria-label="Etapas do despertar"
        >
          {WAKE_TIMELINE.map((step) => {
            const active = state === step.id;
            return (
              <button
                key={step.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleJumpToState(step.id)}
                className={`min-h-[34px] px-2.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffbd59] ${
                  active
                    ? 'bg-[#ffbd59] text-[#22150b]'
                    : 'text-[#e7dccb]/65 hover:text-[#fff5e6] hover:bg-white/[0.08]'
                }`}
              >
                {step.shortLabel}
              </button>
            );
          })}
        </div>
      </div>
      )}
    </div>
  );
}
