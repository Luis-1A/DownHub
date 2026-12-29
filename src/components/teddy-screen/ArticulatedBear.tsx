'use client';

import type { Mood } from './bear-data';
import { RIG_DIMS, computeAnkleLocalPoint, type RigPose } from './bear-rig';

export interface ArticulatedBearProps {
  pose: RigPose;
  moodOverride?: Mood | null;
  hasHeadphones?: boolean;
  hasGlasses?: boolean;
  lookX?: number;
  lookY?: number;
  onHeadClick?: () => void;
  onBellyClick?: () => void;
}

/**
 * Braço ORIGINAL EXATO do urso6 (urso6-braco-base de UrsoSvg.tsx),
 * girando suavemente no pivô real do ombro (142, 256).
 * 0° = pose original idêntica à do DownHub, + = levanta, - = abaixa.
 */
function OriginalArm({ side, angle }: { side: 'L' | 'R'; angle: number }) {
  const isLeft = side === 'L';
  if (isLeft) {
    return (
      <g transform="translate(-200 -330)">
        <g transform={`rotate(${angle.toFixed(2)} 142 256)`}>
          <use href="#urso6-rig-braco-base" />
        </g>
      </g>
    );
  }
  return (
    <g transform="translate(-200 -330)">
      <g transform={`matrix(-1 0 0 1 400 0) rotate(${angle.toFixed(2)} 142 256)`}>
        <use href="#urso6-rig-braco-base" />
      </g>
    </g>
  );
}

/**
 * Braço grosso, curto e fofo fiel ao urso6 original (urso6-braco-base):
 * mesma pelagem marrom-clara com contorno fofo recortado, sombra #6b3f26, brilho #e8b88c,
 * largura cheia no ombro/cotovelo/pulso e pata grande arredondada com almofada creme e unhas.
 * Sem afinamento, sem achatamento por scale e sem buracos nas juntas.
 */
function BearArm({
  side,
  shoulderAngle,
  elbowAngle,
  wristAngle,
  grip,
  anchorX,
  anchorY,
}: {
  side: 'L' | 'R';
  shoulderAngle: number;
  elbowAngle: number;
  wristAngle: number;
  grip: number;
  anchorX: number;
  anchorY: number;
}) {
  const isLeft = side === 'L';
  const sign = isLeft ? -1 : 1;
  // Quando grip -> 1, os dedos fecham suavemente sem afinar o volume do braço ou da mão
  const fingerCurlY = grip * 4.5;
  const fingerSpread = 1 - grip * 0.28;

  return (
    <g transform={`translate(${anchorX} ${anchorY}) rotate(${shoulderAngle.toFixed(2)})`}>
      {/* Junta larga e macia do ombro (sobreposição contínua sem fenda) */}
      <circle cx="0" cy="0" r="29" fill="url(#urso6-rig-pelo)" />
      {/* Braço superior bem grosso e fofo (largura ~58px como no urso6-f-braco) */}
      <path
        d="M-28 -2 Q-31 8 -27 17 Q-30 25 -25 32 Q-12 40 0 38 Q12 40 25 32 Q30 25 27 17 Q31 8 28 -2 Q18 -26 0 -26 Q-18 -26 -28 -2 Z"
        fill="url(#urso6-rig-pelo)"
      />
      {/* Realce creme fofo */}
      <path
        d={isLeft ? 'M-19 2 Q-21 15 -16 26' : 'M19 2 Q21 15 16 26'}
        fill="none"
        stroke="#e8b88c"
        strokeWidth="6.5"
        strokeLinecap="round"
        opacity="0.38"
      />
      {/* Sombra quente de volume */}
      <path
        d={`M${sign * -18} 6 Q${sign * -20} 18 ${sign * -14} 28`}
        fill="none"
        stroke="#6b3f26"
        strokeWidth="6"
        strokeLinecap="round"
        opacity="0.24"
      />

      {/* Antebraço (pivô exato no cotovelo, largura ~54px) */}
      <g transform={`translate(0 ${RIG_DIMS.upperArmLen}) rotate(${elbowAngle.toFixed(2)})`}>
        <circle cx="0" cy="0" r="26.5" fill="url(#urso6-rig-pelo)" />
        <path
          d="M-26 -2 Q-29 8 -25 16 Q-28 24 -23 31 Q-11 37 0 36 Q11 37 23 31 Q28 24 25 16 Q29 8 26 -2 Q14 -20 0 -20 Q-14 -20 -26 -2 Z"
          fill="url(#urso6-rig-pelo)"
        />
        <path
          d={isLeft ? 'M-17 3 Q-19 14 -14 24' : 'M17 3 Q19 14 14 24'}
          fill="none"
          stroke="#e8b88c"
          strokeWidth="5.8"
          strokeLinecap="round"
          opacity="0.36"
        />
        <path
          d={`M${sign * -16} 5 Q${sign * -18} 16 ${sign * -12} 25`}
          fill="none"
          stroke="#6b3f26"
          strokeWidth="5.2"
          strokeLinecap="round"
          opacity="0.22"
        />

        {/* Pata / mão grande arredondada (pivô exato no pulso) */}
        <g transform={`translate(0 ${RIG_DIMS.foreArmLen}) rotate(${wristAngle.toFixed(2)})`}>
          <circle cx="0" cy="0" r="24" fill="url(#urso6-rig-pelo)" />
          <g transform="translate(0 12)">
            {/* Silhueta fofa recortada grande (~54x50px) fiel à ponta de urso6-braco-base */}
            <path
              d="M-26 2 Q-30 -10 -20 -18 Q-11 -27 0 -26 Q11 -27 20 -18 Q30 -10 26 2 Q28 14 19 21 Q10 27 0 26 Q-10 27 -19 21 Q-28 14 -26 2 Z"
              fill="url(#urso6-rig-pelo)"
              stroke="#8a5838"
              strokeWidth="0.9"
            />
            {/* Almofada principal creme EXATA do urso6 */}
            <ellipse cx="0" cy="5" rx="12" ry="12.5" fill="url(#urso6-rig-creme)" />
            {/* 3 almofadinhas de dedos */}
            <g fill="url(#urso6-rig-creme)">
              <ellipse
                cx={-11 * fingerSpread}
                cy={-9 + fingerCurlY}
                rx="4.8"
                ry={grip > 0.5 ? 4.2 : 5.8}
                transform={`rotate(-18 ${-11 * fingerSpread} ${-9 + fingerCurlY})`}
              />
              <ellipse cx="0" cy={-12.5 + fingerCurlY} rx="5" ry={grip > 0.5 ? 4.3 : 6} />
              <ellipse
                cx={11 * fingerSpread}
                cy={-9 + fingerCurlY}
                rx="4.8"
                ry={grip > 0.5 ? 4.2 : 5.8}
                transform={`rotate(18 ${11 * fingerSpread} ${-9 + fingerCurlY})`}
              />
            </g>
            {/* Unhas delicadas do urso6 original */}
            <g fill="#fff0dc" stroke="#9c6842" strokeWidth="0.7" opacity={1 - grip * 0.45}>
              <ellipse
                cx={-12.5 * fingerSpread}
                cy={-16.5 + fingerCurlY}
                rx="2.1"
                ry="3.1"
                transform={`rotate(-15 ${-12.5 * fingerSpread} ${-16.5 + fingerCurlY})`}
              />
              <ellipse cx="0" cy={-20.5 + fingerCurlY} rx="2.1" ry="3.1" />
              <ellipse
                cx={12.5 * fingerSpread}
                cy={-16.5 + fingerCurlY}
                rx="2.1"
                ry="3.1"
                transform={`rotate(15 ${12.5 * fingerSpread} ${-16.5 + fingerCurlY})`}
              />
            </g>
          </g>
        </g>
      </g>
    </g>
  );
}

/**
 * Segmentos grossos e curtos da perna (Coxa -> Canela) atrás do tronco.
 * As patas exatas urso6-rig-pata-base são desenhadas à frente do tronco via BearPaw
 * na posição exata de computeAnkleLocalPoint (ordem exata de UrsoSvg.tsx).
 */
function BearLegSegments({
  side,
  hipAngle,
  kneeAngle,
  anchorX,
  anchorY,
}: {
  side: 'L' | 'R';
  hipAngle: number;
  kneeAngle: number;
  anchorX: number;
  anchorY: number;
}) {
  const isLeft = side === 'L';
  // No urso6 original parado/em pé, não há cilindros de perna aparentes fora da barriga.
  // Exibimos os segmentos grossos apenas quando a perna flexiona (sentar/levantar/andar).
  const bendMag = Math.hypot(hipAngle, kneeAngle);
  const segOpacity = Math.max(0, Math.min(1, (bendMag - 2) / 10));
  if (segOpacity <= 0.01) return null;

  return (
    <g
      transform={`translate(${anchorX} ${anchorY}) rotate(${hipAngle.toFixed(2)})`}
      opacity={segOpacity.toFixed(3)}
    >
      {/* Coxa bem grossa e fofa (~58px de largura) */}
      <circle cx="0" cy="0" r="29" fill="url(#urso6-rig-pelo)" />
      <rect
        x="-29"
        y="-6"
        width="58"
        height={RIG_DIMS.thighLen + 14}
        rx="26"
        fill="url(#urso6-rig-pelo)"
      />
      <ellipse cx={isLeft ? -9 : 9} cy="6" rx="12" ry="10" fill="#6b3f26" opacity="0.14" />

      {/* Canela curta e grossa (pivô no joelho, ~54px de largura) */}
      <g transform={`translate(0 ${RIG_DIMS.thighLen}) rotate(${kneeAngle.toFixed(2)})`}>
        <circle cx="0" cy="0" r="27" fill="url(#urso6-rig-pelo)" />
        <rect
          x="-27"
          y="-6"
          width="54"
          height={RIG_DIMS.shinLen + 12}
          rx="24"
          fill="url(#urso6-rig-pelo)"
        />
      </g>
    </g>
  );
}

/**
 * Pata EXATA do urso6 original (urso6-pata-base, 78x50px) posicionada via FK no tornozelo
 * e renderizada à frente da base da barriga para manter as almofadinhas e unhas visíveis como no original.
 */
function BearPaw({
  side,
  pose,
}: {
  side: 'L' | 'R';
  pose: RigPose;
}) {
  const isLeft = side === 'L';
  const ankle = computeAnkleLocalPoint(pose, side);
  const totalAngle = (isLeft ? pose.hipL + pose.kneeL + pose.ankleL : pose.hipR + pose.kneeR + pose.ankleR);
  return (
    <g transform={`translate(${ankle.x.toFixed(2)} ${ankle.y.toFixed(2)}) rotate(${totalAngle.toFixed(2)})`}>
      <use
        href="#urso6-rig-pata-base"
        transform={isLeft ? 'translate(-146 -332)' : 'matrix(-1 0 0 1 146 -332)'}
      />
    </g>
  );
}

/**
 * Olho EXATO do urso6 original com pálpebra contínua real (0% fechado .. 100% aberto).
 */
function BearEye({
  cx,
  cy,
  openAmount,
  pupilX,
  pupilY,
  isLeft,
  mood,
}: {
  cx: number;
  cy: number;
  openAmount: number;
  pupilX: number;
  pupilY: number;
  isLeft: boolean;
  mood?: Mood | null;
}) {
  const clipId = isLeft ? 'urso6-rig-clip-olho-esq' : 'urso6-rig-clip-olho-dir';
  const clamped = Math.max(0, Math.min(1, openAmount));
  const irisX = isLeft ? cx + 2 : cx - 2;
  const specX = isLeft ? cx + 8 : cx + 4;
  const smallSpecX = isLeft ? cx - 5 : cx - 7;
  const microSpecX = isLeft ? cx + 11 : cx + 9;

  if (mood === 'festa' || mood === 'cocegas') {
    return (
      <path
        d={`M${cx - 20} ${cy + 4} Q${cx} ${cy - 18} ${cx + 20} ${cy + 4}`}
        stroke="#3a2218"
        strokeWidth="7"
        fill="none"
        strokeLinecap="round"
      />
    );
  }
  if (mood === 'tonto') {
    return (
      <path
        d={`M${cx - 12} ${cy - 12} L${cx + 12} ${cy + 12} M${cx + 12} ${cy - 12} L${cx - 12} ${cy + 12}`}
        stroke="#3a2218"
        strokeWidth="7"
        fill="none"
        strokeLinecap="round"
      />
    );
  }

  const lidShiftY = -6 + clamped * -64;
  const eyeScale = mood === 'surpreso' ? 1.2 : 1;

  return (
    <g transform={`translate(${cx} ${cy}) scale(${eyeScale}) translate(${-cx} ${-cy})`}>
      <ellipse cx={cx} cy={cy + 1} rx="27" ry="31" fill="#8a5637" opacity="0.35" />
      <ellipse cx={cx} cy={cy} rx="23" ry="27" fill="url(#urso6-rig-branco)" />
      <g clipPath={`url(#${clipId})`}>
        <g transform={`translate(${pupilX.toFixed(2)} ${pupilY.toFixed(2)})`}>
          <ellipse cx={irisX} cy={cy + 4} rx="16.5" ry="19.5" fill="url(#urso6-rig-iris)" />
          <ellipse cx={irisX} cy={cy + 3} rx="8.5" ry="11" fill="#1c0e08" />
          <path
            d={`M${cx - 9} ${cy + 13} Q${cx} ${cy + 23} ${cx + 9} ${cy + 13} Q${cx} ${cy + 18} ${cx - 9} ${cy + 13} Z`}
            fill="#f0b47e"
            opacity="0.75"
          />
          <ellipse cx={specX} cy={cy - 5} rx="6.5" ry="7.5" fill="#fff" />
          <circle cx={smallSpecX} cy={cy + 12} r="3" fill="#fff" />
          <circle cx={microSpecX} cy={cy + 8} r="1.4" fill="#fff" />
        </g>

        <g transform={`translate(0 ${lidShiftY.toFixed(2)})`}>
          <path
            d={`M${cx - 28} ${cy - 34} H${cx + 28} V${cy + 24} Q${cx} ${cy + 37} ${cx - 28} ${cy + 24} Z`}
            fill="#c08b62"
          />
          <path
            d={`M${cx - 23} ${cy + 22} Q${cx} ${cy + 35} ${cx + 23} ${cy + 22}`}
            fill="none"
            stroke="#3a2218"
            strokeWidth="4"
            strokeLinecap="round"
          />
        </g>
      </g>

      {/* Transição suave entre traço de olho fechado e arco superior do olho aberto */}
      <path
        d={`M${cx - 18} ${cy - 2} Q${cx} ${cy + 16} ${cx + 18} ${cy - 2}`}
        stroke="#3a2218"
        strokeWidth="6.5"
        fill="none"
        strokeLinecap="round"
        opacity={Math.max(0, Math.min(1, (0.2 - clamped) / 0.14))}
      />
      <path
        d={`M${cx - 23} ${cy - 4} Q${cx - 19} ${cy - 27} ${cx} ${cy - 27} Q${cx + 19} ${cy - 27} ${cx + 23} ${cy - 4}`}
        fill="none"
        stroke="#4a2a1b"
        strokeWidth="3.5"
        strokeLinecap="round"
        opacity={Math.max(0, Math.min(1, (clamped - 0.08) / 0.2))}
      />
    </g>
  );
}

/**
 * Definições ORIGINAIS EXATAS do urso6 (copiadas integralmente de UrsoSvg.tsx).
 */
export function BearDefs() {
  return (
    <defs>
      <radialGradient id="urso6-rig-pelo" cx="40%" cy="28%" r="78%">
        <stop offset="0" stopColor="#dba77a" />
        <stop offset="0.5" stopColor="#b98259" />
        <stop offset="0.85" stopColor="#9f6b45" />
        <stop offset="1" stopColor="#8a5838" />
      </radialGradient>
      <radialGradient id="urso6-rig-creme" cx="45%" cy="32%" r="72%">
        <stop offset="0" stopColor="#fff6ea" />
        <stop offset="0.65" stopColor="#f3d9bd" />
        <stop offset="1" stopColor="#dfbc9a" />
      </radialGradient>
      <radialGradient id="urso6-rig-sombra-suave">
        <stop offset="0" stopColor="#3a2218" stopOpacity="0.36" />
        <stop offset="1" stopColor="#3a2218" stopOpacity="0" />
      </radialGradient>
      <radialGradient id="urso6-rig-luz">
        <stop offset="0" stopColor="#ffe2bd" stopOpacity="0.55" />
        <stop offset="1" stopColor="#ffe2bd" stopOpacity="0" />
      </radialGradient>
      <radialGradient id="urso6-rig-rosa">
        <stop offset="0" stopColor="#ff7f8e" stopOpacity="0.7" />
        <stop offset="1" stopColor="#ff7f8e" stopOpacity="0" />
      </radialGradient>
      <radialGradient id="urso6-rig-iris" cx="50%" cy="65%" r="60%">
        <stop offset="0" stopColor="#a5663c" />
        <stop offset="0.6" stopColor="#5a3421" />
        <stop offset="1" stopColor="#2a170f" />
      </radialGradient>
      <radialGradient id="urso6-rig-nariz" cx="42%" cy="28%" r="75%">
        <stop offset="0" stopColor="#75503f" />
        <stop offset="0.55" stopColor="#3a2218" />
        <stop offset="1" stopColor="#1f100a" />
      </radialGradient>
      <linearGradient id="urso6-rig-branco" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#d9dbe6" />
        <stop offset="0.35" stopColor="#fff" />
      </linearGradient>
      <linearGradient id="urso6-rig-mel" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#ffdc8c" />
        <stop offset="0.55" stopColor="#ffbd59" />
        <stop offset="1" stopColor="#e8952f" />
      </linearGradient>
      <linearGradient id="urso6-rig-laranja" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#ffac52" />
        <stop offset="1" stopColor="#d9661a" />
      </linearGradient>
      <linearGradient id="urso6-rig-fone-concha" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#4a4a58" />
        <stop offset="0.5" stopColor="#2b2b33" />
        <stop offset="1" stopColor="#17171d" />
      </linearGradient>
      <radialGradient id="urso6-rig-fone-almofada" cx="0.5" cy="0.45" r="0.65">
        <stop offset="0" stopColor="#ffd08a" />
        <stop offset="0.6" stopColor="#ffb347" />
        <stop offset="1" stopColor="#f08a1d" />
      </radialGradient>
      <linearGradient id="urso6-rig-fone-arco" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stopColor="#3a3a46" />
        <stop offset="0.5" stopColor="#55556a" />
        <stop offset="1" stopColor="#3a3a46" />
      </linearGradient>

      <clipPath id="urso6-rig-clip-olho-esq">
        <ellipse cx="158" cy="130" rx="23" ry="27" />
      </clipPath>
      <clipPath id="urso6-rig-clip-olho-dir">
        <ellipse cx="242" cy="130" rx="23" ry="27" />
      </clipPath>

      {/* Paths EXATOS do urso6 original */}
      <path
        id="urso6-rig-f-braco"
        d="M150.0 232.0Q145.1 228.9 140.0 231.4Q134.4 227.8 127.9 229.1Q123.9 223.7 117.3 224.9Q113.9 220.1 108.0 219.2Q106.1 213.1 99.8 211.9Q98.5 205.7 92.7 203.3Q90.2 197.5 84.5 194.7Q80.7 190.1 74.9 191.6Q68.8 191.0 64.0 194.6Q58.1 197.9 57.4 204.6Q55.2 210.7 57.7 216.7Q57.3 224.1 61.5 230.2Q61.9 237.9 67.9 242.8Q69.1 250.8 76.6 254.0Q80.3 260.7 87.3 263.8Q92.1 270.1 99.8 272.0Q102.9 277.4 109.0 276.4Q112.5 282.1 118.9 279.9Q123.2 284.5 129.2 282.5Q134.2 286.2 140.0 284.0Q147.0 283.7 148.5 276.8Q153.2 273.5 154.1 267.9Q159.4 264.0 157.0 258.0Q159.7 251.9 156.8 245.8Q155.6 237.8 150.0 232.0Z"
      />
      <g id="urso6-rig-braco-base">
        <use href="#urso6-rig-f-braco" fill="url(#urso6-rig-pelo)" />
        <path
          d="M60 222C70 256 100 278 140 282C118 268 82 254 60 222Z"
          fill="#6b3f26"
          opacity=".28"
        />
        <ellipse cx="126" cy="262" rx="30" ry="28" fill="url(#urso6-rig-sombra-suave)" />
        <path
          d="M68 196Q85 191 96 210Q110 230 135 236"
          fill="none"
          stroke="#e8b88c"
          strokeWidth="7"
          strokeLinecap="round"
          opacity=".38"
        />
        <g transform="rotate(-35 76 210)">
          <ellipse cx="76" cy="215" rx="11" ry="12" fill="url(#urso6-rig-creme)" />
          <g fill="url(#urso6-rig-creme)">
            <ellipse cx="65" cy="201" rx="4.5" ry="5.5" />
            <ellipse cx="76" cy="197" rx="4.5" ry="5.5" />
            <ellipse cx="87" cy="201" rx="4.5" ry="5.5" />
          </g>
          <g fill="#fff0dc" stroke="#9c6842" strokeWidth=".7">
            <ellipse cx="64" cy="193" rx="2" ry="3" transform="rotate(-15 64 193)" />
            <ellipse cx="76" cy="188.5" rx="2" ry="3" />
            <ellipse cx="88" cy="193" rx="2" ry="3" transform="rotate(15 88 193)" />
          </g>
        </g>
      </g>
      <path
        id="urso6-rig-f-corpo"
        d="M148.0 210.0Q141.6 213.6 138.8 220.4Q132.5 224.6 130.8 232.0Q124.0 236.4 124.1 244.5Q119.1 250.1 118.8 257.6Q113.5 263.5 114.8 271.2Q110.0 277.4 112.3 285.0Q108.8 291.6 111.3 298.6Q108.3 305.5 112.0 312.0Q111.4 319.5 115.3 326.0Q116.3 332.8 121.4 337.4Q123.8 343.7 129.9 346.5Q133.3 353.0 140.6 353.4Q145.8 358.7 153.3 358.4Q159.8 362.8 167.5 361.6Q175.0 365.9 183.2 363.4Q188.6 366.8 194.3 363.9Q200.0 366.7 205.7 363.9Q211.4 367.6 216.8 363.4Q225.0 366.2 232.5 361.6Q240.2 362.6 246.7 358.4Q254.3 359.0 259.4 353.4Q266.5 352.7 270.1 346.5Q277.3 344.7 278.6 337.4Q284.9 333.5 284.7 326.0Q289.0 319.6 288.0 312.0Q292.6 305.5 288.7 298.6Q290.6 291.6 287.7 285.0Q289.5 277.5 285.2 271.2Q286.9 263.3 281.2 257.6Q280.9 250.1 275.9 244.5Q275.3 236.7 269.2 232.0Q267.0 224.9 261.2 220.4Q259.3 212.8 252.0 210.0Q200.0 206.2 148.0 210.0Z"
      />
      <path
        id="urso6-rig-f-cachecol"
        d="M132 207Q200 253 268 207Q285 222 275 241Q200 287 125 241Q115 222 132 207Z"
      />
      <g id="urso6-rig-orelha-base">
        <path
          d="M154.0 65.0Q155.5 70.3 152.6 75.0Q152.6 80.6 148.5 84.3Q147.2 89.8 142.1 92.2Q139.3 97.0 133.8 98.0Q129.9 102.3 124.2 101.3Q119.3 104.6 114.1 101.9Q108.6 103.2 104.2 99.7Q98.8 99.0 95.3 94.9Q89.7 93.4 87.9 87.9Q83.1 84.9 82.8 79.2Q78.6 75.0 80.3 69.3Q76.6 64.2 80.5 59.2Q78.8 53.4 83.4 49.5Q83.7 43.7 88.9 41.0Q90.6 35.3 96.4 34.2Q99.6 29.1 105.6 29.8Q110.2 26.9 115.5 28.0Q120.9 24.9 125.6 29.0Q131.6 27.7 135.1 32.7Q141.3 32.9 143.2 38.8Q149.0 40.8 149.3 46.9Q153.6 50.7 153.0 56.4Q156.2 60.4 154.0 65.0Z"
          fill="url(#urso6-rig-pelo)"
        />
        <circle cx="120" cy="68" r="23" fill="#9c6842" opacity=".55" />
        <circle cx="120" cy="69" r="20" fill="url(#urso6-rig-creme)" />
        <ellipse cx="124" cy="75" rx="12" ry="11" fill="url(#urso6-rig-rosa)" />
        <g fill="none" strokeLinecap="round" stroke="#fff8ee" strokeWidth="3.2">
          <path d="M104 63q8 1 11 8M105 74q7-1 11 6M111 56q7 3 8 10" />
        </g>
      </g>
      <g id="urso6-rig-pata-base">
        <path
          d="M185.0 355.0Q185.6 359.8 182.6 363.7Q181.7 368.9 176.6 370.5Q173.7 374.4 168.9 375.2Q164.8 378.5 159.5 378.5Q155.4 381.1 150.6 379.8Q146.0 381.8 141.4 379.8Q136.6 381.4 132.5 378.5Q127.2 378.5 123.1 375.2Q118.3 374.3 115.4 370.5Q110.9 368.3 109.4 363.7Q106.4 359.8 107.0 355.0Q106.0 350.1 109.4 346.3Q111.1 341.8 115.4 339.5Q117.6 334.5 123.1 334.8Q126.9 330.6 132.5 331.5Q136.7 329.0 141.4 330.2Q146.0 328.1 150.6 330.2Q155.4 328.6 159.5 331.5Q165.0 331.0 168.9 334.8Q173.8 335.5 176.6 339.5Q181.9 340.9 182.6 346.3Q187.0 349.8 185.0 355.0Z"
          fill="url(#urso6-rig-pelo)"
          stroke="#8a5838"
          strokeWidth="1"
        />
        <ellipse cx="144" cy="364" rx="20" ry="12" fill="url(#urso6-rig-creme)" />
        <ellipse cx="139" cy="361" rx="8" ry="3.5" fill="#fff" opacity=".5" />
        <g fill="url(#urso6-rig-creme)">
          <ellipse cx="123" cy="350" rx="5.5" ry="6" transform="rotate(-25 123 350)" />
          <ellipse cx="139" cy="344" rx="6" ry="6.5" />
          <ellipse cx="157" cy="345" rx="6" ry="6.5" transform="rotate(12 157 345)" />
        </g>
        <g fill="#fff0dc" stroke="#9c6842" strokeWidth=".7">
          <ellipse cx="119" cy="341" rx="2.3" ry="3.4" transform="rotate(-28 119 341)" />
          <ellipse cx="139" cy="334" rx="2.3" ry="3.4" />
          <ellipse cx="160" cy="335" rx="2.3" ry="3.4" transform="rotate(16 160 335)" />
        </g>
      </g>
    </defs>
  );
}

/**
 * Camada traseira do urso6 original articulado (pernas grossas, tronco, cachecol, cabeça, fones e braços sob lençol).
 * Sem corações, sem brilhos extras, sem glow ao redor do personagem na madrugada.
 */
export function BearCoreLayer({
  pose,
  moodOverride = null,
  hasHeadphones = true,
  hasGlasses = false,
  lookX = 0,
  lookY = 0,
  onHeadClick,
  onBellyClick,
}: ArticulatedBearProps) {
  const s = pose.rootScale;
  const effPupilX = lookX !== 0 ? lookX : pose.pupilX;
  const effPupilY = lookY !== 0 ? lookY : pose.pupilY;

  const mouthMode =
    moodOverride === 'feliz' || moodOverride === 'festa' || moodOverride === 'cocegas'
      ? 'happy'
      : moodOverride === 'surpreso'
        ? 'yawn'
        : moodOverride === 'triste'
          ? 'tired'
          : moodOverride === 'pensando' || moodOverride === 'confuso' || moodOverride === 'tonto'
            ? 'flat'
            : pose.mouthMode;

  const eyeL =
    moodOverride === 'sono'
      ? 0
      : moodOverride && moodOverride !== 'normal'
        ? Math.max(0.95, pose.eyeLOpen)
        : pose.eyeLOpen;
  const eyeR =
    moodOverride === 'sono'
      ? 0
      : moodOverride && moodOverride !== 'normal'
        ? Math.max(0.95, pose.eyeROpen)
        : pose.eyeROpen;

  const turnParallax = pose.headTurnX * 14;

  return (
    <g
      transform={`translate(${pose.rootX.toFixed(2)} ${pose.rootY.toFixed(2)}) rotate(${pose.bodyRotate.toFixed(2)}) scale(${s.toFixed(4)})`}
      style={{ cursor: 'pointer' }}
    >
      {/* Coxas/canelas grossas e curtas atrás do tronco */}
      <BearLegSegments
        side="L"
        hipAngle={pose.hipL}
        kneeAngle={pose.kneeL}
        anchorX={RIG_DIMS.hipL.x}
        anchorY={RIG_DIMS.hipL.y}
      />
      <BearLegSegments
        side="R"
        hipAngle={pose.hipR}
        kneeAngle={pose.kneeR}
        anchorX={RIG_DIMS.hipR.x}
        anchorY={RIG_DIMS.hipR.y}
      />

      {/* Tronco articulado */}
      <g
        transform={`rotate(${pose.torsoRotate.toFixed(2)}) scale(${pose.torsoScaleX.toFixed(4)} ${pose.torsoScaleY.toFixed(4)})`}
      >
        {/* Braços atrás do tronco/cachecol (ordem exata do UrsoSvg.tsx original) */}
        {!pose.armLInFrontOfBlanket &&
          (pose.useArticulatedArms ? (
            <BearArm
              side="L"
              shoulderAngle={pose.shoulderL}
              elbowAngle={pose.elbowL}
              wristAngle={pose.wristL}
              grip={pose.gripL}
              anchorX={RIG_DIMS.shoulderL.x}
              anchorY={RIG_DIMS.shoulderL.y}
            />
          ) : (
            <OriginalArm side="L" angle={pose.origArmL} />
          ))}
        {!pose.armRInFrontOfBlanket &&
          (pose.useArticulatedArms ? (
            <BearArm
              side="R"
              shoulderAngle={pose.shoulderR}
              elbowAngle={pose.elbowR}
              wristAngle={pose.wristR}
              grip={pose.gripR}
              anchorX={RIG_DIMS.shoulderR.x}
              anchorY={RIG_DIMS.shoulderR.y}
            />
          ) : (
            <OriginalArm side="R" angle={pose.origArmR} />
          ))}

        {/* CORPO EXATO DO URSO6 ORIGINAL (deslocado por -200, -330 para o pivô do quadril) */}
        <g
          transform="translate(-200 -330)"
          onClick={(e) => {
            e.stopPropagation();
            onBellyClick?.();
          }}
        >
          <use href="#urso6-rig-f-corpo" fill="url(#urso6-rig-pelo)" />
          <ellipse cx="128" cy="270" rx="22" ry="48" fill="url(#urso6-rig-sombra-suave)" />
          <ellipse cx="272" cy="270" rx="22" ry="48" fill="url(#urso6-rig-sombra-suave)" />
          <ellipse cx="200" cy="350" rx="72" ry="17" fill="url(#urso6-rig-sombra-suave)" />
          <path
            d="M262.0 307.0Q265.5 314.8 259.7 321.1Q260.4 329.8 252.9 334.2Q253.1 343.4 243.8 343.8Q241.3 352.4 232.4 351.3Q227.2 357.6 219.2 356.5Q212.6 361.4 204.9 358.8Q197.5 362.5 190.3 358.4Q181.8 362.9 176.3 355.0Q167.3 357.5 163.6 349.1Q155.8 348.0 152.9 340.8Q144.0 339.5 144.8 330.6Q135.8 326.4 139.2 317.1Q133.1 310.4 138.2 302.9Q135.6 294.8 141.8 289.0Q141.4 279.9 149.8 276.4Q152.2 269.1 159.7 267.5Q164.1 261.1 171.9 260.7Q176.7 252.2 185.5 256.4Q192.2 250.2 200.0 255.0Q207.7 250.6 214.5 256.4Q223.2 252.3 228.1 260.7Q236.6 259.9 240.3 267.5Q249.4 267.3 250.2 276.4Q259.3 279.4 258.2 289.0Q264.1 297.2 262.0 307.0Z"
            fill="#d7ab85"
            opacity=".55"
          />
          <path
            d="M254.0 308.0Q257.5 315.0 252.0 320.5Q253.1 328.4 246.0 332.0Q243.8 339.3 236.7 341.8Q233.3 347.9 226.4 348.1Q221.9 354.2 214.7 352.3Q208.9 357.0 202.1 354.0Q195.4 359.2 189.5 353.1Q182.5 354.9 177.4 349.8Q170.5 349.8 166.6 344.1Q157.4 344.1 156.3 335.0Q148.8 332.0 149.3 323.9Q144.3 318.7 146.2 311.6Q141.8 305.0 147.0 299.0Q146.5 291.9 151.9 287.1Q152.4 278.9 160.3 276.8Q162.5 267.7 171.8 268.8Q175.4 261.1 183.3 264.3Q188.7 258.0 195.8 262.1Q202.2 258.4 208.4 262.6Q215.6 259.9 220.7 265.5Q227.8 264.9 231.7 270.8Q240.6 270.9 242.4 279.5Q250.1 282.2 249.9 290.4Q257.3 297.9 254.0 308.0Z"
            fill="url(#urso6-rig-creme)"
          />
          <ellipse cx="190" cy="300" rx="34" ry="28" fill="url(#urso6-rig-luz)" />
          <path
            d="M160 264Q166 285 180 282Q184 297 200 294Q216 299 221 282Q236 285 240 264Q200 282 160 264Z"
            fill="#fff0de"
          />
          <g fill="none" stroke="#dcb794" strokeWidth="2" strokeLinecap="round" opacity=".7">
            <path d="M174 311q6 6 13 2M213 313q7 4 13-2M192 327q8 6 16 0M168 333q5 5 11 3M221 336q6 2 11-3" />
          </g>
          <ellipse cx="200" cy="260" rx="78" ry="25" fill="url(#urso6-rig-sombra-suave)" />
        </g>

        {/* PESCOÇO E CABEÇA EXATA DO URSO6 ORIGINAL (cachecol renderizado logo após para abraçar o queixo) */}
        <g
          transform={`translate(${RIG_DIMS.neckLocal.x} ${RIG_DIMS.neckLocal.y}) rotate(${pose.neckRotate.toFixed(2)})`}
          onClick={(e) => {
            e.stopPropagation();
            onHeadClick?.();
          }}
        >
          <g
            transform={`translate(${(pose.headShiftX - 200).toFixed(2)} ${(pose.headShiftY - 222).toFixed(2)}) rotate(${pose.headRotate.toFixed(2)} 200 222)`}
          >
            {/* Orelha esquerda EXATA com pivô em (134, 82) */}
            <g transform={`rotate(${pose.earL.toFixed(2)} 134 82)`}>
              <use href="#urso6-rig-orelha-base" />
            </g>
            {/* Orelha direita EXATA com pivô em (266, 82) */}
            <g transform={`rotate(${pose.earR.toFixed(2)} 266 82)`}>
              <use href="#urso6-rig-orelha-base" transform="matrix(-1 0 0 1 400 0)" />
            </g>

            {/* Bochechas peludas laterais EXATAS */}
            <path
              id="urso6-rig-boch"
              d="M108.0 136.0Q101.2 140.3 104.3 147.8Q96.0 150.5 97.3 159.1Q90.6 160.7 88.5 167.2Q84.0 173.2 89.8 178.0Q83.7 183.8 89.5 190.0Q93.3 197.8 101.7 195.5Q106.4 202.2 113.5 198.1Q119.6 202.8 125.9 198.4Q131.7 198.3 132.9 192.6Q136.3 184.8 129.1 180.4Q130.4 172.3 124.0 167.2Q126.1 158.2 117.9 153.8Q118.3 141.9 108.0 136.0Z"
              fill="#ac764e"
            />
            <use href="#urso6-rig-boch" transform="matrix(-1 0 0 1 400 0)" />

            {/* Silhueta fofa EXATA da cabeça do urso6 */}
            <path
              d="M306.0 135.0Q308.5 142.3 304.7 149.1Q306.4 157.0 300.8 162.8Q300.0 170.5 294.4 175.9Q292.9 183.9 285.8 187.9Q282.6 195.6 275.0 198.6Q270.5 205.8 262.3 207.8Q256.6 214.1 248.1 215.2Q241.7 221.4 232.8 220.6Q225.5 226.1 216.6 223.9Q208.5 227.4 200.0 225.0Q191.5 227.8 183.4 223.9Q174.9 224.4 167.2 220.6Q158.4 221.2 151.9 215.2Q143.2 214.5 137.7 207.8Q129.0 206.5 125.0 198.6Q117.0 195.9 114.2 187.9Q107.8 183.4 105.6 175.9Q99.8 170.6 99.2 162.8Q94.0 156.9 95.3 149.1Q92.6 142.2 94.0 135.0Q91.7 127.7 95.3 120.9Q95.0 113.4 99.2 107.2Q100.3 99.7 105.6 94.1Q108.1 86.9 114.2 82.1Q117.1 74.2 125.0 71.4Q130.0 64.9 137.7 62.2Q143.6 56.2 151.9 54.8Q158.6 49.4 167.2 49.4Q174.6 44.0 183.4 46.1Q191.6 43.4 200.0 45.0Q208.5 42.6 216.6 46.1Q225.3 44.7 232.8 49.4Q241.7 48.5 248.1 54.8Q256.9 55.2 262.3 62.2Q270.9 63.7 275.0 71.4Q282.2 74.9 285.8 82.1Q292.4 86.4 294.4 94.1Q300.1 99.4 300.8 107.2Q306.5 113.0 304.7 120.9Q309.3 127.6 306.0 135.0Z"
              fill="url(#urso6-rig-pelo)"
            />
            <ellipse cx="167" cy="83" rx="56" ry="32" fill="url(#urso6-rig-luz)" />

            {/* Topete de pelo original */}
            <path
              d="M172 53C172 43 180 37 190 39C188 28 202 19 214 25C210 29 209 33 211 37C219 30 232 34 232 44C228 42 224 44 223 47C229 48 232 52 232 55Q202 40 172 53Z"
              fill="#c8936a"
            />
            <path
              d="M183 44q3-4 7-3M198 37q1-7 10-10M216 41q6-4 11 0"
              fill="none"
              stroke="#e8b88c"
              strokeWidth="2.2"
              strokeLinecap="round"
            />

            {/* Traços faciais */}
            <g transform={`translate(${turnParallax.toFixed(2)} 0)`}>
              <ellipse
                cx="125"
                cy="168"
                rx="27"
                ry="17"
                fill="url(#urso6-rig-rosa)"
                opacity={Math.max(0.45, pose.blushOpacity)}
              />
              <ellipse
                cx="275"
                cy="168"
                rx="27"
                ry="17"
                fill="url(#urso6-rig-rosa)"
                opacity={Math.max(0.45, pose.blushOpacity)}
              />

              {/* Sobrancelhas ocultas no estado normal/feliz/sono (idêntico a .urso .sobr do original) */}
              {(() => {
                const moodShowsBrows =
                  moodOverride === 'pensando' ||
                  moodOverride === 'atento' ||
                  moodOverride === 'surpreso' ||
                  moodOverride === 'confuso' ||
                  moodOverride === 'triste' ||
                  moodOverride === 'tonto';
                const effBrowOpacity = moodShowsBrows ? 1 : pose.browOpacity;
                if (effBrowOpacity <= 0.02) return null;
                return (
                  <g
                    transform={`translate(0 ${pose.browY.toFixed(2)})`}
                    opacity={effBrowOpacity.toFixed(3)}
                  >
                    <path
                      d={`M142 94 Q156 ${83 + pose.browTilt} 171 92`}
                      fill="none"
                      stroke="#754529"
                      strokeWidth="5"
                      strokeLinecap="round"
                    />
                    <path
                      d={`M229 92 Q244 ${83 + pose.browTilt} 258 94`}
                      fill="none"
                      stroke="#754529"
                      strokeWidth="5"
                      strokeLinecap="round"
                    />
                  </g>
                );
              })()}

              <BearEye
                cx={158}
                cy={130}
                openAmount={eyeL}
                pupilX={effPupilX}
                pupilY={effPupilY}
                isLeft={true}
                mood={moodOverride}
              />
              <BearEye
                cx={242}
                cy={130}
                openAmount={eyeR}
                pupilX={effPupilX}
                pupilY={effPupilY}
                isLeft={false}
                mood={moodOverride}
              />

              {/* Focinho EXATO do urso6 */}
              <ellipse cx="200" cy="183" rx="56" ry="42" fill="url(#urso6-rig-sombra-suave)" />
              <path
                d="M249.0 180.0Q250.2 184.7 247.6 188.9Q247.2 193.8 243.7 197.3Q243.1 202.0 238.5 203.5Q236.9 208.4 231.8 208.9Q229.2 213.4 223.9 213.2Q220.4 217.1 215.1 216.1Q210.9 219.5 205.8 217.7Q201.0 220.3 196.2 217.9Q191.2 219.0 186.7 216.6Q181.6 217.3 177.8 213.9Q172.8 213.6 169.7 209.8Q165.3 208.4 162.7 204.7Q158.9 202.6 157.2 198.6Q153.4 195.3 152.8 190.3Q150.2 186.3 151.0 181.5Q149.1 176.8 151.9 172.6Q151.1 167.3 155.5 164.1Q156.3 159.6 160.4 157.7Q161.7 152.8 166.7 152.1Q169.1 147.4 174.4 147.6Q177.7 143.3 183.0 144.3Q187.3 141.5 192.3 142.5Q197.0 140.5 201.9 142.0Q206.9 140.8 211.4 143.0Q216.4 142.6 220.5 145.5Q225.4 145.8 228.8 149.3Q233.7 149.8 236.0 154.2Q240.8 155.3 241.8 160.1Q246.5 162.8 246.6 168.3Q249.9 173.7 249.0 180.0Z"
                fill="url(#urso6-rig-creme)"
              />
              <g fill="#b98a66" opacity=".6">
                <circle cx="170" cy="178" r="1.3" />
                <circle cx="165" cy="186" r="1.3" />
                <circle cx="173" cy="188" r="1.1" />
                <circle cx="230" cy="178" r="1.3" />
                <circle cx="235" cy="186" r="1.3" />
                <circle cx="227" cy="188" r="1.1" />
              </g>
              <path
                d="M181 161C182 149 218 149 219 161C219 169 207 176 200 176S181 169 181 161Z"
                fill="url(#urso6-rig-nariz)"
              />
              <ellipse cx="193" cy="157" rx="7" ry="3.5" fill="#fff" opacity=".6" />
              <circle cx="208" cy="156" r="1.8" fill="#fff" opacity=".5" />
              <path
                d="M188 168q4 2 6 0M206 168q4 2 6 0"
                fill="none"
                stroke="#140905"
                strokeWidth="2"
                strokeLinecap="round"
              />

              {mouthMode === 'smile' && (
                <path
                  d="M200 176V186M178 185Q181 199 191 198Q199 197 200 186Q201 197 209 198Q219 199 222 185"
                  fill="none"
                  stroke="#3a2218"
                  strokeWidth="3.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
              {mouthMode === 'sleepy' && (
                <path
                  d="M200 176V186M186 187Q200 194 214 187"
                  fill="none"
                  stroke="#3a2218"
                  strokeWidth="3.6"
                  strokeLinecap="round"
                />
              )}
              {mouthMode === 'tired' && (
                <path
                  d="M184 198Q200 192 216 198"
                  fill="none"
                  stroke="#3a2218"
                  strokeWidth="4.6"
                  strokeLinecap="round"
                />
              )}
              {mouthMode === 'flat' && (
                <path
                  d="M184 198Q200 194 216 200"
                  fill="none"
                  stroke="#3a2218"
                  strokeWidth="4.6"
                  strokeLinecap="round"
                />
              )}
              {mouthMode === 'happy' && (
                <g>
                  <path d="M182 192 Q200 216 218 192 Q200 202 182 192 Z" fill="#8a2f35" />
                  <ellipse cx="200" cy="205" rx="10" ry="4.5" fill="#ff8fa3" />
                </g>
              )}
              {mouthMode === 'yawn' && (
                <ellipse
                  cx="200"
                  cy="196"
                  rx={6 + pose.mouthOpen * 6.5}
                  ry={4.5 + pose.mouthOpen * 10}
                  fill="#8a2f35"
                />
              )}
              {mouthMode === 'talk' && (
                <g>
                  <ellipse
                    cx="200"
                    cy="196"
                    rx={8 + pose.mouthOpen * 5}
                    ry={3.2 + pose.mouthOpen * 7.8}
                    fill="#8a2f35"
                  />
                  <ellipse cx="200" cy={199 + pose.mouthOpen * 3} rx="6" ry="2.8" fill="#ff8fa3" />
                </g>
              )}

              {hasGlasses && (
                <g>
                  <circle
                    cx="158"
                    cy="130"
                    r="34"
                    fill="rgba(255,255,255,.08)"
                    stroke="#2b2b33"
                    strokeWidth="6"
                  />
                  <circle
                    cx="242"
                    cy="130"
                    r="34"
                    fill="rgba(255,255,255,.08)"
                    stroke="#2b2b33"
                    strokeWidth="6"
                  />
                  <path
                    d="M192 126Q200 118 208 126"
                    fill="none"
                    stroke="#2b2b33"
                    strokeWidth="6"
                    strokeLinecap="round"
                  />
                  <path
                    d="M124 122L96 104M276 122L304 104"
                    stroke="#2b2b33"
                    strokeWidth="6"
                    strokeLinecap="round"
                  />
                  <path
                    d="M138 114Q144 107 153 107"
                    fill="none"
                    stroke="#fff"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    opacity=".35"
                  />
                  <path
                    d="M222 114Q228 107 237 107"
                    fill="none"
                    stroke="#fff"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    opacity=".35"
                  />
                </g>
              )}
            </g>

            {/* FONES DE OUVIDO EXATOS DO URSO6 */}
            {hasHeadphones && (
              <g>
                <path
                  d="M117 66Q200 -44 283 66"
                  fill="none"
                  stroke="url(#urso6-rig-fone-arco)"
                  strokeWidth="17"
                  strokeLinecap="round"
                />
                <path
                  d="M132 38Q200 -30 268 38"
                  fill="none"
                  stroke="#ffb347"
                  strokeWidth="5"
                  strokeLinecap="round"
                  opacity=".85"
                />
                <path
                  d="M117 66Q200 -44 283 66"
                  fill="none"
                  stroke="#fff"
                  strokeWidth="3"
                  strokeLinecap="round"
                  opacity=".18"
                  transform="translate(0 -5)"
                />
                <rect
                  x="88"
                  y="30"
                  width="58"
                  height="72"
                  rx="24"
                  fill="url(#urso6-rig-fone-concha)"
                  stroke="#101016"
                  strokeWidth="2"
                />
                <rect
                  x="254"
                  y="30"
                  width="58"
                  height="72"
                  rx="24"
                  fill="url(#urso6-rig-fone-concha)"
                  stroke="#101016"
                  strokeWidth="2"
                />
                <rect x="99" y="41" width="36" height="50" rx="17" fill="url(#urso6-rig-fone-almofada)" />
                <rect x="265" y="41" width="36" height="50" rx="17" fill="url(#urso6-rig-fone-almofada)" />
                <ellipse cx="117" cy="66" rx="9" ry="14" fill="#e87f14" opacity=".55" />
                <ellipse cx="283" cy="66" rx="9" ry="14" fill="#e87f14" opacity=".55" />
                <ellipse
                  cx="108"
                  cy="50"
                  rx="5"
                  ry="9"
                  fill="#fff"
                  opacity=".5"
                  transform="rotate(-14 108 50)"
                />
                <ellipse
                  cx="274"
                  cy="50"
                  rx="5"
                  ry="9"
                  fill="#fff"
                  opacity=".5"
                  transform="rotate(-14 274 50)"
                />
                <circle cx="117" cy="66" r="4" fill="#fff" opacity=".9" />
                <circle cx="283" cy="66" r="4" fill="#fff" opacity=".9" />
              </g>
            )}

            {/* Zzz discretos apenas quando dormindo (sem brilho/coração) */}
            {pose.zzzOpacity > 0.05 && (
              <g opacity={pose.zzzOpacity} fill="#9fd8ff" fontWeight="800">
                <text x="314" y="72" fontSize="22">z</text>
                <text x="334" y="46" fontSize="28">z</text>
                <text x="356" y="16" fontSize="34">z</text>
              </g>
            )}
          </g>
        </g>

        {/* CACHECOL + NÓ + FRANJAS EXATOS DO URSO6 ORIGINAL (sobre o queixo, igual ao UrsoSvg.tsx) */}
        <g transform={`translate(-200 ${(-330 - pose.scarfLift).toFixed(2)})`}>
          <ellipse cx="200" cy="260" rx="82" ry="17" fill="url(#urso6-rig-sombra-suave)" />
          <use href="#urso6-rig-f-cachecol" fill="url(#urso6-rig-mel)" />
          <path
            d="M132 207Q200 253 268 207Q250 248 200 248T132 207Z"
            fill="#9a5512"
            opacity=".3"
          />
          <path
            d="M123 232Q200 278 277 232"
            fill="none"
            stroke="#c4761f"
            strokeWidth="5"
            strokeLinecap="round"
            opacity=".55"
          />
          <path
            d="M125 227Q200 272 275 227"
            fill="none"
            stroke="#ffe3a1"
            strokeWidth="2.5"
            strokeLinecap="round"
            opacity=".8"
          />

          <g transform={`rotate(${pose.scarfSway.toFixed(2)} 246 250)`}>
            <g transform={`rotate(${(pose.scarfSway * 0.6).toFixed(2)} 237 310)`}>
              <path
                d="M226 310l-3 11M231 314l-2 12M237 317v12M243 315l2 12M249 311l3 11"
                stroke="#e8781f"
                strokeWidth="2.8"
                strokeLinecap="round"
                fill="none"
              />
            </g>
            <g transform={`rotate(${(pose.scarfSway * -0.5).toFixed(2)} 283 292)`}>
              <path
                d="M273 299l5 11M279 297l6 11M285 293l7 10M291 288l8 8"
                stroke="#e8781f"
                strokeWidth="2.8"
                strokeLinecap="round"
                fill="none"
              />
            </g>
            <path
              d="M234 254Q226 287 222 309Q237 322 252 310Q252 282 252 254ZM248 253Q263 277 272 298Q288 297 294 285Q279 262 264 244Z"
              fill="url(#urso6-rig-laranja)"
            />
            <path
              d="M243 264q-6 22-7 43M257 263q11 14 21 29"
              fill="none"
              stroke="#a84d10"
              strokeWidth="3"
              strokeLinecap="round"
              opacity=".45"
            />
            <path
              d="M224 302q13 9 27 1M269 291q11 0 20-9"
              fill="none"
              stroke="#ffd27a"
              strokeWidth="3"
              strokeLinecap="round"
            />
            <ellipse cx="249" cy="266" rx="22" ry="9" fill="url(#urso6-rig-sombra-suave)" />
            <ellipse
              cx="247"
              cy="250"
              rx="21"
              ry="18"
              transform="rotate(-18 247 250)"
              fill="url(#urso6-rig-laranja)"
            />
            <path
              d="M233 246Q243 235 259 240"
              fill="none"
              stroke="#ffd27a"
              strokeWidth="3.5"
              strokeLinecap="round"
            />
            <path
              d="M238 263Q247 252 263 249M242 239q-6 12 0 27"
              fill="none"
              stroke="#a84d10"
              strokeWidth="2.4"
              strokeLinecap="round"
              opacity=".6"
            />
          </g>
        </g>
      </g>

      {/* Patas EXATAS urso6 à frente da base da barriga (via FK do tornozelo, sem fenda nem recorte!) */}
      <BearPaw side="L" pose={pose} />
      <BearPaw side="R" pose={pose} />
    </g>
  );
}

/**
 * Camada frontal dos braços (sempre POR CIMA do lençol quando agarrando, puxando ou acenando).
 */
export function BearFrontArmsLayer({ pose }: { pose: RigPose }) {
  if (!pose.armLInFrontOfBlanket && !pose.armRInFrontOfBlanket) return null;
  const s = pose.rootScale;

  return (
    <g
      transform={`translate(${pose.rootX.toFixed(2)} ${pose.rootY.toFixed(2)}) rotate(${pose.bodyRotate.toFixed(2)}) scale(${s.toFixed(4)})`}
      style={{ pointerEvents: 'none' }}
    >
      <g
        transform={`rotate(${pose.torsoRotate.toFixed(2)}) scale(${pose.torsoScaleX.toFixed(4)} ${pose.torsoScaleY.toFixed(4)})`}
      >
        {pose.armLInFrontOfBlanket &&
          (pose.useArticulatedArms ? (
            <BearArm
              side="L"
              shoulderAngle={pose.shoulderL}
              elbowAngle={pose.elbowL}
              wristAngle={pose.wristL}
              grip={pose.gripL}
              anchorX={RIG_DIMS.shoulderL.x}
              anchorY={RIG_DIMS.shoulderL.y}
            />
          ) : (
            <OriginalArm side="L" angle={pose.origArmL} />
          ))}
        {pose.armRInFrontOfBlanket &&
          (pose.useArticulatedArms ? (
            <BearArm
              side="R"
              shoulderAngle={pose.shoulderR}
              elbowAngle={pose.elbowR}
              wristAngle={pose.wristR}
              grip={pose.gripR}
              anchorX={RIG_DIMS.shoulderR.x}
              anchorY={RIG_DIMS.shoulderR.y}
            />
          ) : (
            <OriginalArm side="R" angle={pose.origArmR} />
          ))}
      </g>
    </g>
  );
}
