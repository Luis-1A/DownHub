export type WakeState =
  | 'DORMINDO'
  | 'PERCEBENDO'
  | 'DESPERTANDO'
  | 'RETIRANDO_LENCOL'
  | 'SENTANDO'
  | 'LEVANTANDO'
  | 'ALONGANDO'
  | 'CAMINHANDO'
  | 'ACENANDO'
  | 'FALANDO'
  | 'TRABALHANDO';

export type MouthMode = 'smile' | 'sleepy' | 'tired' | 'yawn' | 'talk' | 'happy' | 'flat';

export interface WakeStateMeta {
  id: WakeState;
  label: string;
  shortLabel: string;
  startMs: number;
  endMs: number;
  description: string;
}

export const WAKE_DIALOGUE = 'Tá tarde... mas eu faço isso por você. 🥱';

export const WAKE_TIMELINE: WakeStateMeta[] = [
  {
    id: 'DORMINDO',
    label: 'Dormindo',
    shortLabel: 'Dormindo',
    startMs: 0,
    endMs: 0,
    description: 'Deitado ao fundo na cama em perspectiva 3/4, respiração calma sob o lençol.',
  },
  {
    id: 'PERCEBENDO',
    label: 'Percebendo',
    shortLabel: 'Percebendo',
    startMs: 0,
    endMs: 2000,
    description: 'Orelha direita mexe, olhos abrem devagar e a cabeça gira na direção da tela.',
  },
  {
    id: 'DESPERTANDO',
    label: 'Despertando',
    shortLabel: 'Olhos',
    startMs: 2000,
    endMs: 4000,
    description: 'Piscada lenta, cansaço e mão direita esfregando o olho ainda deitado.',
  },
  {
    id: 'RETIRANDO_LENCOL',
    label: 'Retirando lençol',
    shortLabel: 'Lençol',
    startMs: 4000,
    endMs: 7400,
    description: 'Braços puxam o lençol em direção à lateral/pés da cama e soltam sobre o colchão.',
  },
  {
    id: 'SENTANDO',
    label: 'Saindo pela lateral',
    shortLabel: 'Sentando',
    startMs: 7400,
    endMs: 10600,
    description: 'Senta na beirada voltada para a câmera e desce os pés um por vez até o chão.',
  },
  {
    id: 'LEVANTANDO',
    label: 'Levantando',
    shortLabel: 'Levantando',
    startMs: 10600,
    endMs: 13000,
    description: 'Inclina à frente, empurra o colchão, estende os joelhos e equilibra ao lado da cama.',
  },
  {
    id: 'ALONGANDO',
    label: 'Alongando',
    shortLabel: 'Alongando',
    startMs: 13000,
    endMs: 15400,
    description: 'Ainda ao lado da cama, levanta os dois braços acima da cabeça, alonga e boceja.',
  },
  {
    id: 'CAMINHANDO',
    label: 'Caminhando',
    shortLabel: 'Aproximando',
    startMs: 15400,
    endMs: 19200,
    description: 'Camada de profundidade: passos alternados avançando da cama em direção à câmera.',
  },
  {
    id: 'ACENANDO',
    label: 'Acenando',
    shortLabel: 'Acenando',
    startMs: 19200,
    endMs: 21200,
    description: 'Já no primeiro plano: braço direito sobe e faz 3 acenos suaves com o pulso.',
  },
  {
    id: 'FALANDO',
    label: 'Falando',
    shortLabel: 'Falando',
    startMs: 21200,
    endMs: 24800,
    description: 'Balão aparece acima da cabeça com a mensagem e sincronia labial.',
  },
  {
    id: 'TRABALHANDO',
    label: 'Trabalhando',
    shortLabel: 'Pronto',
    startMs: 24800,
    endMs: 24800,
    description: 'Na posição habitual do DownHub, atento e processando o link.',
  },
];

export const TOTAL_WAKE_DURATION_MS = 24800;

export interface Point2D {
  x: number;
  y: number;
}

/**
 * Geometria compartilhada da cama em perspectiva lateral 3/4 verdadeira (viewBox 760x440).
 * Todas as linhas de profundidade convergem para um único ponto de fuga: VP = (430, -30).
 * Arestas horizontais permanecem estritamente paralelas ao rodapé (y = 248) e tábuas do piso.
 */
export const ROOM_VP = { x: 430, y: -30 } as const;

export function projectDepthX(xBack: number, yBack: number, yTarget: number): number {
  return ROOM_VP.x + (xBack - ROOM_VP.x) * ((yTarget - ROOM_VP.y) / (yBack - ROOM_VP.y));
}

const BED_FLOOR_BACK_Y = 256;
const BED_FLOOR_FRONT_Y = 298;
const BED_DEPTH_SCALE = (BED_FLOOR_FRONT_Y - ROOM_VP.y) / (BED_FLOOR_BACK_Y - ROOM_VP.y);
const BED_X_HEAD_BACK = 180;
const BED_X_FOOT_BACK = 418;
const BED_X_HEAD_FRONT = Number(
  projectDepthX(BED_X_HEAD_BACK, BED_FLOOR_BACK_Y, BED_FLOOR_FRONT_Y).toFixed(1)
);
const BED_X_FOOT_FRONT = Number(
  projectDepthX(BED_X_FOOT_BACK, BED_FLOOR_BACK_Y, BED_FLOOR_FRONT_Y).toFixed(1)
);

const BED_MAT_H_BACK = 26;
const BED_RAIL_H_BACK = 18;
const BED_LEG_H_BACK = 20;
const BED_HEAD_H_BACK = 106;
const BED_FOOT_H_BACK = 68;

const BED_MAT_BACK_TOP_Y = BED_FLOOR_BACK_Y - (BED_LEG_H_BACK + BED_RAIL_H_BACK + BED_MAT_H_BACK); // 192
const BED_MAT_BACK_BOT_Y = BED_FLOOR_BACK_Y - (BED_LEG_H_BACK + BED_RAIL_H_BACK); // 218
const BED_RAIL_BACK_BOT_Y = BED_FLOOR_BACK_Y - BED_LEG_H_BACK; // 236

const BED_MAT_FRONT_TOP_Y = Number(
  (BED_FLOOR_FRONT_Y - (BED_LEG_H_BACK + BED_RAIL_H_BACK + BED_MAT_H_BACK) * BED_DEPTH_SCALE).toFixed(1)
); // 224.6
const BED_MAT_FRONT_BOT_Y = Number(
  (BED_FLOOR_FRONT_Y - (BED_LEG_H_BACK + BED_RAIL_H_BACK) * BED_DEPTH_SCALE).toFixed(1)
); // 254.4
const BED_RAIL_FRONT_BOT_Y = Number(
  (BED_FLOOR_FRONT_Y - BED_LEG_H_BACK * BED_DEPTH_SCALE).toFixed(1)
); // 275.1

export const BED_GEOM = {
  // Pés apoiados exatamente no chão (linhas horizontais)
  floorBackY: BED_FLOOR_BACK_Y,
  floorFrontY: BED_FLOOR_FRONT_Y,
  headBackFloor: { x: BED_X_HEAD_BACK, y: BED_FLOOR_BACK_Y },
  footBackFloor: { x: BED_X_FOOT_BACK, y: BED_FLOOR_BACK_Y },
  headFrontFloor: { x: BED_X_HEAD_FRONT, y: BED_FLOOR_FRONT_Y },
  footFrontFloor: { x: BED_X_FOOT_FRONT, y: BED_FLOOR_FRONT_Y },

  // Topo do colchão (quadrilátero horizontal em perspectiva única)
  headBack: { x: BED_X_HEAD_BACK, y: BED_MAT_BACK_TOP_Y },
  footBack: { x: BED_X_FOOT_BACK, y: BED_MAT_BACK_TOP_Y },
  footFront: { x: BED_X_FOOT_FRONT, y: BED_MAT_FRONT_TOP_Y },
  headFront: { x: BED_X_HEAD_FRONT, y: BED_MAT_FRONT_TOP_Y },

  // Base do colchão e travessa de madeira
  matBackBotY: BED_MAT_BACK_BOT_Y,
  matFrontBotY: BED_MAT_FRONT_BOT_Y,
  railBackBotY: BED_RAIL_BACK_BOT_Y,
  railFrontBotY: BED_RAIL_FRONT_BOT_Y,
  mattressThickness: Number((BED_MAT_FRONT_BOT_Y - BED_MAT_FRONT_TOP_Y).toFixed(1)),
  railHeight: Number((BED_RAIL_FRONT_BOT_Y - BED_MAT_FRONT_BOT_Y).toFixed(1)),

  // Cabeceira e peseira (mesma projeção exata VP)
  headTopBack: { x: BED_X_HEAD_BACK, y: BED_FLOOR_BACK_Y - BED_HEAD_H_BACK },
  headTopFront: {
    x: BED_X_HEAD_FRONT,
    y: Number((BED_FLOOR_FRONT_Y - BED_HEAD_H_BACK * BED_DEPTH_SCALE).toFixed(1)),
  },
  footTopBack: { x: BED_X_FOOT_BACK, y: BED_FLOOR_BACK_Y - BED_FOOT_H_BACK },
  footTopFront: {
    x: BED_X_FOOT_FRONT,
    y: Number((BED_FLOOR_FRONT_Y - BED_FOOT_H_BACK * BED_DEPTH_SCALE).toFixed(1)),
  },

  legBottomYFront: BED_FLOOR_FRONT_Y,
  legBottomYBack: BED_FLOOR_BACK_Y,

  // Eixo da cama para deitar longitudinalmente (cabeça no travesseiro, corpo no colchão)
  sleepRootX: 324,
  sleepRootY: 209,
  sleepBodyRotate: -88,
  sleepScale: 0.34,

  // Posição sentado na beirada frontal voltada para a câmera
  sitRootX: 306,
  sitRootY: 234,
  sitScale: 0.4,

  // Posição em pé ao lado da cama (logo à frente dos pés frontais y=298)
  besideBedX: 318,
  besideBedFloorY: 306,
  besideBedScale: 0.42,

  // Posição final habitual no primeiro plano (DownHub)
  workSpotX: 380,
  workSpotFloorY: 414,
  workSpotScale: 0.6,
};

// Distância vertical local do pivô do quadril (0,0) até a sola da pata original urso6 (exato: 380 - 330 = 50)
export const FOOT_SOLE_LOCAL_Y = 50;

export function rootYForFloor(floorY: number, scale: number): number {
  return floorY - FOOT_SOLE_LOCAL_Y * scale;
}

export interface RigPose {
  // Raiz do quadril no espaço SVG 760x440
  rootX: number;
  rootY: number;
  rootScale: number; // profundidade de perspectiva (0.36 distante -> 0.60 primeiro plano)
  footFloorY: number; // linha do chão sob os pés para sombra de contato exata
  bodyRotate: number; // rotação global da postura (deitado -> sentado/em pé)

  // Tronco / respiração (filho do quadril)
  torsoRotate: number;
  torsoScaleX: number;
  torsoScaleY: number;

  // Pescoço e cabeça (filho do tronco)
  neckRotate: number;
  headRotate: number;
  headShiftX: number;
  headShiftY: number;
  headTurnX: number; // leve paralaxe do rosto simulando girar para a tela (-1..1)

  // Orelhas
  earL: number;
  earR: number;

  // Olhos / expressão
  eyeLOpen: number; // 0 = fechado, 1 = aberto
  eyeROpen: number;
  pupilX: number;
  pupilY: number;
  browY: number;
  browTilt: number;
  browOpacity: number;
  blushOpacity: number;
  mouthMode: MouthMode;
  mouthOpen: number; // 0..1
  zzzOpacity: number;
  heartOpacity: number;

  // Braço esquerdo (viewer-left) — cadeia Ombro -> Cotovelo -> Pulso (usada SOMENTE em RETIRANDO_LENCOL)
  useArticulatedArms: boolean;
  origArmL: number; // ângulo do braço original urso6-braco-base (0° = pose original, + = cima, - = baixo)
  origArmR: number;
  shoulderL: number;
  elbowL: number;
  wristL: number;
  gripL: number; // 0 = mão aberta, 1 = dedos fechados segurando tecido
  armLInFrontOfBlanket: boolean;

  // Braço direito (viewer-right) — cadeia Ombro -> Cotovelo -> Pulso
  shoulderR: number;
  elbowR: number;
  wristR: number;
  gripR: number;
  armRInFrontOfBlanket: boolean;

  // Perna esquerda — Quadril -> Joelho -> Tornozelo
  hipL: number;
  kneeL: number;
  ankleL: number;

  // Perna direita — Quadril -> Joelho -> Tornozelo
  hipR: number;
  kneeR: number;
  ankleR: number;

  // Secundário: cachecol
  scarfSway: number;
  scarfLift: number;

  // Lençol independente (deformação controlada na cama 3/4)
  blanketBreathY: number;
  blanketPinMix: number; // 0 = borda de repouso na cama, 1 = presa exatamente nas mãos FK
  blanketGripLWeight: number;
  blanketGripRWeight: number;
  blanketLift: number; // elevação central (0..1)
  blanketSlideX: number; // deslocamento para os pés/lateral da cama (0..1)
  blanketFold: number; // intensidade das dobras finais caídas sobre o colchão (0..1)
  blanketTopY: number; // altura de repouso da borda superior quando solta

  // Cenário
  lampGlow: number;
  focusWorkSpot: number; // 0 = foco cama, 1 = foco posição de trabalho
  shadowOpacity: number; // sombra de contato no chão
}

// Dimensões exatas dos segmentos grossos e curtos alinhadas ao urso6 original (origem (0,0) = (200, 330) no viewBox 400x400)
export const RIG_DIMS = {
  scale: 0.56,
  torsoPivot: { x: 0, y: 0 },
  neckLocal: { x: 0, y: -108 },
  headCenterLocal: { x: 0, y: -92 },
  // Pivô exato do ombro de urso6-braco-base: (142 - 200, 256 - 330) = (-58, -74)
  shoulderL: { x: -58, y: -74 },
  shoulderR: { x: 58, y: -74 },
  upperArmLen: 30,
  foreArmLen: 28,
  palmOffset: 14,
  hipL: { x: -54, y: 4 },
  hipR: { x: 54, y: 4 },
  thighLen: 10,
  shinLen: 10,
};

function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function rotatePt(px: number, py: number, deg: number): Point2D {
  const r = degToRad(deg);
  const c = Math.cos(r);
  const s = Math.sin(r);
  return { x: px * c - py * s, y: px * s + py * c };
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp01(t: number): number {
  return Math.max(0, Math.min(1, t));
}

function seg(t: number, start: number, end: number): number {
  return clamp01((t - start) / Math.max(1, end - start));
}

function easeInOutCubic(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function easeOutCubic(t: number): number {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 3);
}

function easeInCubic(t: number): number {
  const x = clamp01(t);
  return x * x * x;
}

function easeOutBack(t: number): number {
  const x = clamp01(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

/**
 * Forward Kinematics exata do ponto de pega da mão (esquerda ou direita)
 * no espaço de coordenadas do palco SVG 760x440, respeitando pose.rootScale.
 */
export function computeHandWorldPoint(pose: RigPose, side: 'L' | 'R'): Point2D {
  const s = pose.rootScale;
  const isLeft = side === 'L';

  const wristPt = rotatePt(0, RIG_DIMS.palmOffset, isLeft ? pose.wristL : pose.wristR);

  const elbowLocal = rotatePt(
    wristPt.x,
    RIG_DIMS.foreArmLen + wristPt.y,
    isLeft ? pose.elbowL : pose.elbowR
  );

  const shoulderLocal = rotatePt(
    elbowLocal.x,
    RIG_DIMS.upperArmLen + elbowLocal.y,
    isLeft ? pose.shoulderL : pose.shoulderR
  );

  const anchor = isLeft ? RIG_DIMS.shoulderL : RIG_DIMS.shoulderR;
  const inTorsoX = (anchor.x + shoulderLocal.x) * pose.torsoScaleX;
  const inTorsoY = (anchor.y + shoulderLocal.y) * pose.torsoScaleY;

  const inBody = rotatePt(inTorsoX, inTorsoY, pose.torsoRotate);
  const worldOffset = rotatePt(inBody.x * s, inBody.y * s, pose.bodyRotate);

  return {
    x: pose.rootX + worldOffset.x,
    y: pose.rootY + worldOffset.y,
  };
}

/**
 * Forward Kinematics exata do ponto do tornozelo (esquerda ou direita) no espaço local do quadril (0,0),
 * permitindo desenhar a pata EXATA urso6-rig-pata-base por cima da barriga como no UrsoSvg.tsx original,
 * sem desconexão ou fenda durante sentar/levantar/caminhar.
 */
export function computeAnkleLocalPoint(pose: RigPose, side: 'L' | 'R'): Point2D {
  const isLeft = side === 'L';
  const anchor = isLeft ? RIG_DIMS.hipL : RIG_DIMS.hipR;
  const hipAngle = isLeft ? pose.hipL : pose.hipR;
  const kneeAngle = isLeft ? pose.kneeL : pose.kneeR;
  const kneeLocal = rotatePt(0, RIG_DIMS.shinLen - 22, kneeAngle);
  const hipLocal = rotatePt(kneeLocal.x, RIG_DIMS.thighLen + kneeLocal.y, hipAngle);
  return { x: anchor.x + hipLocal.x, y: anchor.y + hipLocal.y };
}

/**
 * Calcula posição mundial aproximada do olho direito (para esfregar o olho no DESPERTANDO)
 */
export function computeRightEyeWorldPoint(pose: RigPose): Point2D {
  const s = pose.rootScale;
  const eyeInHead = { x: 42 + pose.headTurnX * 6, y: -92 };
  const inNeck = rotatePt(
    eyeInHead.x + pose.headShiftX,
    eyeInHead.y + pose.headShiftY,
    pose.headRotate + pose.neckRotate
  );
  const inTorso = rotatePt(
    RIG_DIMS.neckLocal.x + inNeck.x,
    RIG_DIMS.neckLocal.y + inNeck.y,
    pose.torsoRotate
  );
  const inBody = rotatePt(inTorso.x * s, inTorso.y * s, pose.bodyRotate);
  return { x: pose.rootX + inBody.x, y: pose.rootY + inBody.y };
}

/**
 * Piscada natural periódica e determinística (180ms a cada ~4.6s).
 */
function naturalBlinkFactor(ambientTimeMs: number, periodMs = 4600): number {
  const phase = ((ambientTimeMs % periodMs) + periodMs) % periodMs;
  if (phase > 180) return 1;
  return 1 - Math.sin((phase / 180) * Math.PI) * 0.94;
}

export interface BlanketPaths {
  shadowPath: string;
  bodyPath: string;
  cuffPath: string;
  creasePaths: string[];
  highlightPath: string;
  topLeft: Point2D;
  topRight: Point2D;
  topMid: Point2D;
}

/**
 * Lençol independente e deformável alinhado à cama 3/4 lateral (BED_GEOM).
 * Quando dormindo, cobre do peito até o pé direito da cama, caindo pela borda frontal.
 * Quando puxado, acompanha as mãos via FK e repousa amassado na ponta direita do colchão
 * sem nunca atravessar o corpo, a cabeceira ou o colchão.
 */
export function buildBlanketPaths(pose: RigPose): BlanketPaths {
  const handL = computeHandWorldPoint(pose, 'L');
  const handR = computeHandWorldPoint(pose, 'R');
  const slide = pose.blanketSlideX;
  const breathY = pose.blanketBreathY * (1 - slide);

  // Canto superior do lençol (logo abaixo do cachecol/peito -> desliza até a peseira da cama)
  // Em perspectiva 1-ponto verdadeira: back = y 192, front = y 224.6
  // Borda de repouso sobe até os ombros e desce à frente do peito: cobre os
  // braços aconchegados e abraça o tronco em curva, sem fatiar o corpo reto.
  const restBackX = lerp(281, 356, slide);
  const restBackY = lerp(BED_GEOM.headBack.y - 10, BED_GEOM.headBack.y + 2, slide) + breathY * 0.65;

  const restFrontX = lerp(287, 366, slide);
  const restFrontY = lerp(BED_GEOM.headFront.y + 8, BED_GEOM.headFront.y + 1, slide) + breathY * 0.85;

  const pinL = pose.blanketPinMix * pose.blanketGripLWeight;
  const pinR = pose.blanketPinMix * pose.blanketGripRWeight;

  // Limites físicos da cama para o lençol nunca sair da cabeceira/peseira ou flutuar acima do colchão
  const clampX = (x: number) => Math.max(256, Math.min(410, x));
  const clampY = (y: number) => Math.max(176, Math.min(242, y));

  const topLeft: Point2D = {
    x: clampX(lerp(restBackX, handR.x - 2, pinR)),
    y: clampY(lerp(restBackY, handR.y + 2, pinR)),
  };
  const topRight: Point2D = {
    x: clampX(lerp(restFrontX, handL.x + 2, pinL)),
    y: clampY(lerp(restFrontY, handL.y + 2, pinL)),
  };

  // Curva intermediária sobre o volume do corpo do urso (ou mais baixa quando solto)
  const liftArch = pose.blanketLift * 12;
  const bodyBump = (1 - slide) * 17;
  const topMid: Point2D = {
    x: (topLeft.x + topRight.x) * 0.5 - (1 - slide) * 5,
    y: (topLeft.y + topRight.y) * 0.5 - bodyBump - liftArch + breathY * 0.75,
  };

  // Ponta traseira e frontal encostadas com precisão na borda interna da peseira
  const footBackX = BED_GEOM.footBack.x - 2;
  const footBackY = BED_GEOM.footBack.y + 1;
  const footFrontX = BED_GEOM.footFront.x - 1;
  const footFrontY = BED_GEOM.footFront.y + 1;

  // Caimento frontal cobrindo a lateral do colchão (nunca passa para fora da travessa de madeira)
  const drapeLeftX = lerp(287, 366, slide);
  const drapeLeftY = lerp(BED_GEOM.matFrontBotY - 2, BED_GEOM.matFrontBotY - 5, slide) + pose.blanketFold * 2.5;
  const drapeRightX = footFrontX + 1;
  const drapeRightY = BED_GEOM.matFrontBotY + 1;
  const drapeMidX = (drapeLeftX + drapeRightX) * 0.5;
  const drapeMidY = (drapeLeftY + drapeRightY) * 0.5 + pose.blanketFold * 2;

  const bodyPath = [
    `M ${topLeft.x.toFixed(1)} ${topLeft.y.toFixed(1)}`,
    `Q ${lerp(topLeft.x, footBackX, 0.52).toFixed(1)} ${(Math.min(topLeft.y, footBackY) - bodyBump * 0.85 - liftArch * 0.4).toFixed(1)} ${footBackX.toFixed(1)} ${footBackY.toFixed(1)}`,
    `L ${footFrontX.toFixed(1)} ${footFrontY.toFixed(1)}`,
    `Q ${(footFrontX + 2).toFixed(1)} ${(footFrontY + 16).toFixed(1)} ${drapeRightX.toFixed(1)} ${drapeRightY.toFixed(1)}`,
    `Q ${drapeMidX.toFixed(1)} ${(drapeMidY + 4).toFixed(1)} ${drapeLeftX.toFixed(1)} ${drapeLeftY.toFixed(1)}`,
    `Q ${lerp(drapeLeftX, topRight.x, 0.45).toFixed(1)} ${lerp(drapeLeftY, topRight.y, 0.55).toFixed(1)} ${topRight.x.toFixed(1)} ${topRight.y.toFixed(1)}`,
    `Q ${topMid.x.toFixed(1)} ${topMid.y.toFixed(1)} ${topLeft.x.toFixed(1)} ${topLeft.y.toFixed(1)}`,
    'Z',
  ].join(' ');

  // Dobra clara (vira do lençol) acompanha a borda que o urso segura
  const cuffShift = 9 + pose.blanketFold * 2;
  const cuffPath = [
    `M ${topLeft.x.toFixed(1)} ${topLeft.y.toFixed(1)}`,
    `Q ${topMid.x.toFixed(1)} ${topMid.y.toFixed(1)} ${topRight.x.toFixed(1)} ${topRight.y.toFixed(1)}`,
    `L ${(topRight.x + cuffShift).toFixed(1)} ${(topRight.y + 3).toFixed(1)}`,
    `Q ${(topMid.x + cuffShift).toFixed(1)} ${(topMid.y + 2).toFixed(1)} ${(topLeft.x + cuffShift).toFixed(1)} ${(topLeft.y + 1).toFixed(1)}`,
    'Z',
  ].join(' ');

  // Vincos longitudinais naturais acompanhando o comprimento da cama
  const foldAmp = 5 + pose.blanketFold * 8 + pose.blanketLift * 6;
  const creasePaths = [
    `M ${(lerp(topLeft.x, topRight.x, 0.3) + 10).toFixed(1)} ${(lerp(topLeft.y, topRight.y, 0.3) - bodyBump * 0.4).toFixed(1)} Q ${(lerp(topLeft.x, footBackX, 0.5) + foldAmp).toFixed(1)} ${(lerp(topLeft.y, footFrontY, 0.45) - 4).toFixed(1)} ${lerp(footBackX, footFrontX, 0.32).toFixed(1)} ${(lerp(footBackY, footFrontY, 0.32) + 6).toFixed(1)}`,
    `M ${(lerp(topLeft.x, topRight.x, 0.7) + 10).toFixed(1)} ${(lerp(topLeft.y, topRight.y, 0.7)).toFixed(1)} Q ${(lerp(topRight.x, footFrontX, 0.5)).toFixed(1)} ${(lerp(topRight.y, drapeRightY, 0.48) - foldAmp * 0.25).toFixed(1)} ${lerp(drapeLeftX, drapeRightX, 0.65).toFixed(1)} ${(lerp(drapeLeftY, drapeRightY, 0.65) - 5).toFixed(1)}`,
    `M ${(topRight.x + 5).toFixed(1)} ${(topRight.y + 6).toFixed(1)} Q ${(drapeLeftX + 10).toFixed(1)} ${(drapeLeftY - 3).toFixed(1)} ${(drapeLeftX + 20).toFixed(1)} ${(drapeLeftY - 9).toFixed(1)}`,
  ];

  const highlightPath = `M ${(lerp(topLeft.x, footBackX, 0.25)).toFixed(1)} ${(lerp(topLeft.y, footBackY, 0.25) - bodyBump * 0.5).toFixed(1)} Q ${(lerp(topLeft.x, footBackX, 0.62)).toFixed(1)} ${(lerp(topLeft.y, footBackY, 0.62) - bodyBump * 0.55).toFixed(1)} ${(footBackX - 8).toFixed(1)} ${(footBackY + 8).toFixed(1)}`;

  // Sombra suave da borda caída do lençol sobre a lateral do colchão
  const shadowPath = [
    `M ${(drapeLeftX - 4).toFixed(1)} ${(drapeLeftY + 1).toFixed(1)}`,
    `Q ${drapeMidX.toFixed(1)} ${(drapeMidY + 7).toFixed(1)} ${(drapeRightX + 1).toFixed(1)} ${(drapeRightY + 2).toFixed(1)}`,
    `L ${drapeRightX.toFixed(1)} ${(drapeRightY - 7).toFixed(1)}`,
    `L ${drapeLeftX.toFixed(1)} ${(drapeLeftY - 7).toFixed(1)}`,
    'Z',
  ].join(' ');

  return {
    shadowPath,
    bodyPath,
    cuffPath,
    creasePaths,
    highlightPath,
    topLeft,
    topRight,
    topMid,
  };
}

/**
 * Pose base: urso dormindo longitudinalmente na cama 3/4 lateral (pequeno e distante ao fundo).
 */
export function getSleepingPose(ambientTimeMs: number): RigPose {
  const breathCycle = Math.sin((ambientTimeMs / 3500) * Math.PI * 2);
  const breath = (breathCycle + 1) * 0.5;
  const earTwitch = Math.pow(Math.max(0, Math.sin(ambientTimeMs * 0.0009)), 14) * -6;
  const headDrift = Math.sin(ambientTimeMs * 0.0011) * 1.4;

  return {
    rootX: BED_GEOM.sleepRootX,
    rootY: BED_GEOM.sleepRootY,
    rootScale: BED_GEOM.sleepScale,
    footFloorY: BED_GEOM.besideBedFloorY,
    bodyRotate: BED_GEOM.sleepBodyRotate,
    torsoRotate: -1 + breath * 1.1,
    torsoScaleX: 1 + breath * 0.025,
    torsoScaleY: 1 + breath * 0.03,
    // Cabeça apoiada de verdade no travesseiro (sem flutuar acima da cabeceira!)
    neckRotate: 4,
    headRotate: 12 + headDrift,
    headShiftX: 0,
    headShiftY: -breath * 1.2,
    headTurnX: 0.08,
    earL: -2,
    earR: earTwitch,
    eyeLOpen: 0,
    eyeROpen: 0,
    pupilX: 0,
    pupilY: 0,
    browY: 1.5,
    browTilt: 0,
    browOpacity: 0,
    blushOpacity: 0.45,
    mouthMode: 'sleepy',
    mouthOpen: 0.1 + breath * 0.06,
    zzzOpacity: 1,
    heartOpacity: 0,
    // Braços ORIGINAIS do urso6 aconchegados ao longo do corpo POR BAIXO do lençol
    // (nenhum braço fora do lençol dormindo; só saem pra esfregar o olho/pegar o tecido)
    useArticulatedArms: false,
    origArmL: -112,
    origArmR: -114,
    shoulderL: 12,
    elbowL: 0,
    wristL: 0,
    gripL: 0.1,
    armLInFrontOfBlanket: false,
    shoulderR: -12,
    elbowR: 0,
    wristR: 0,
    gripR: 0.1,
    armRInFrontOfBlanket: false,
    // Pernas levemente flexionadas sob o lençol
    hipL: 16,
    kneeL: 24,
    ankleL: -6,
    hipR: 12,
    kneeR: 28,
    ankleR: -8,
    scarfSway: Math.sin(ambientTimeMs * 0.0012) * 2.0,
    scarfLift: breath * 1.2,
    blanketBreathY: -breath * 3.2,
    blanketPinMix: 0,
    blanketGripLWeight: 0,
    blanketGripRWeight: 0,
    blanketLift: 0,
    blanketSlideX: 0,
    blanketFold: 0,
    blanketTopY: BED_GEOM.headBack.y,
    lampGlow: 0.36,
    focusWorkSpot: 0,
    shadowOpacity: 0,
  };
}

/**
 * Pose neutra em pé sem resíduos de getSleepingPose (orelhas retas, cabeça centrada,
 * braços originais atrás do tronco e sobrancelhas ocultas como no urso6 original).
 */
function getNeutralUprightPose(ambientTimeMs: number): RigPose {
  const breathCycle = Math.sin((ambientTimeMs / 3500) * Math.PI * 2);
  const breath = (breathCycle + 1) * 0.5;
  const earIdle = Math.sin(ambientTimeMs * 0.0011) * 1.6;
  return {
    rootX: BED_GEOM.besideBedX,
    rootY: rootYForFloor(BED_GEOM.besideBedFloorY, BED_GEOM.besideBedScale),
    rootScale: BED_GEOM.besideBedScale,
    footFloorY: BED_GEOM.besideBedFloorY,
    bodyRotate: 0,
    torsoRotate: 0,
    torsoScaleX: 1 + breath * 0.015,
    torsoScaleY: 1 + breath * 0.02,
    neckRotate: 0,
    headRotate: 0,
    headShiftX: 0,
    headShiftY: 0,
    headTurnX: 0,
    earL: earIdle,
    earR: -earIdle,
    eyeLOpen: 1,
    eyeROpen: 1,
    pupilX: 0,
    pupilY: 0,
    browY: 0,
    browTilt: 0,
    browOpacity: 0,
    blushOpacity: 0.65,
    mouthMode: 'smile',
    mouthOpen: 0.2,
    zzzOpacity: 0,
    heartOpacity: 0,
    useArticulatedArms: false,
    origArmL: -46,
    origArmR: -46,
    shoulderL: 58,
    elbowL: 0,
    wristL: 0,
    gripL: 0,
    armLInFrontOfBlanket: false,
    shoulderR: -58,
    elbowR: 0,
    wristR: 0,
    gripR: 0,
    armRInFrontOfBlanket: false,
    hipL: 0,
    kneeL: 0,
    ankleL: 0,
    hipR: 0,
    kneeR: 0,
    ankleR: 0,
    scarfSway: Math.sin(ambientTimeMs * 0.0018) * 3.0,
    scarfLift: breath * 1.2,
    blanketBreathY: 0,
    blanketPinMix: 0,
    blanketGripLWeight: 0,
    blanketGripRWeight: 0,
    blanketLift: 0,
    blanketSlideX: 1,
    blanketFold: 1,
    blanketTopY: BED_GEOM.headBack.y,
    lampGlow: 0.9,
    focusWorkSpot: 0,
    shadowOpacity: 0.36,
  };
}

/**
 * Avalia o estado e a pose articulada exata em qualquer instante elapsedMs (0..24800ms).
 */
export function evaluateWakeTimeline(
  elapsedMs: number,
  ambientTimeMs: number,
  isWaking: boolean
): {
  state: WakeState;
  stateMeta: WakeStateMeta;
  stateProgress: number;
  pose: RigPose;
  speechVisibleChars: number;
  showBubble: boolean;
  bubbleScale: number;
  isComplete: boolean;
} {
  if (!isWaking) {
    return {
      state: 'DORMINDO',
      stateMeta: WAKE_TIMELINE[0],
      stateProgress: 0,
      pose: getSleepingPose(ambientTimeMs),
      speechVisibleChars: 0,
      showBubble: false,
      bubbleScale: 0,
      isComplete: false,
    };
  }

  const t = Math.max(0, elapsedMs);
  const breathCycle = Math.sin((ambientTimeMs / 3500) * Math.PI * 2);
  const breath = (breathCycle + 1) * 0.5;

  const blink = naturalBlinkFactor(ambientTimeMs);

  let p: RigPose;
  let state: WakeState = 'PERCEBENDO';
  let speechVisibleChars = 0;
  let showBubble = false;
  let bubbleScale = 0;

  // -----------------------------------------------------------
  // 1. PERCEBENDO (0 – 2000ms) — ainda deitado no travesseiro
  // -----------------------------------------------------------
  if (t < 2000) {
    state = 'PERCEBENDO';
    p = getSleepingPose(ambientTimeMs);
    p.zzzOpacity = Math.max(0, 1 - seg(t, 0, 900));
    const earP = seg(t, 80, 540);
    p.earR = -16 * Math.sin(earP * Math.PI);
    p.lampGlow = lerp(0.36, 0.72, easeOutCubic(seg(t, 140, 1100)));

    // Um olho abre primeiro, depois o outro acompanha
    const firstEye = easeOutCubic(seg(t, 450, 960));
    p.eyeROpen = lerp(0, 0.34, firstEye);
    p.eyeLOpen = 0;

    // Cabeça ergue suavemente apoiada no travesseiro em direção à câmera
    const turn = easeInOutCubic(seg(t, 820, 1800));
    p.headRotate = lerp(12, 18, turn);
    p.headTurnX = lerp(0.08, 0.16, turn);
    p.neckRotate = lerp(4, 8, turn);
    p.headShiftY = lerp(0, -3, turn);

    const bothEyes = easeOutCubic(seg(t, 1100, 1900));
    p.eyeROpen = lerp(0.34, 0.6, bothEyes);
    p.eyeLOpen = lerp(0, 0.54, bothEyes);
    p.pupilX = lerp(2, 0, bothEyes);
    p.pupilY = lerp(1, 0, bothEyes);
    p.browY = lerp(1.5, -2.5, bothEyes);
    p.browTilt = lerp(0, -3, bothEyes);
    p.browOpacity = lerp(0, 0.5, bothEyes);
    p.mouthMode = t > 1100 ? 'tired' : 'sleepy';
    p.mouthOpen = lerp(0.1, 0.24, bothEyes);
  }

  // -----------------------------------------------------------
  // 2. DESPERTANDO (2000 – 4000ms) — cansaço + mão direita esfrega o olho direito
  // -----------------------------------------------------------
  else if (t < 4000) {
    state = 'DESPERTANDO';
    p = getSleepingPose(ambientTimeMs);
    p.zzzOpacity = 0;
    p.earL = -2;
    p.earR = 0;
    p.lampGlow = lerp(0.72, 0.88, seg(t, 2000, 2900));
    p.headTurnX = 0.16;
    p.neckRotate = 8;
    p.headShiftY = -3;
    p.mouthMode = 'tired';
    p.browY = -2;
    p.browTilt = -3;
    p.browOpacity = 0.5;

    const blinkDown = seg(t, 2050, 2320);
    const blinkUp = seg(t, 2320, 2600);
    const blinkFactor = t < 2320 ? 1 - blinkDown : blinkUp;
    p.eyeROpen = 0.6 * clamp01(blinkFactor);
    p.eyeLOpen = 0.54 * clamp01(blinkFactor);

    const rubIn = easeInOutCubic(seg(t, 2420, 2960));
    const rubWave = Math.sin(seg(t, 2960, 3600) * Math.PI * 3.5);
    const rubOut = easeInOutCubic(seg(t, 3600, 4000));
    const armPhase = rubIn * (1 - rubOut);

    p.headRotate = lerp(18, 22, armPhase);
    p.armRInFrontOfBlanket = armPhase > 0.45;
    // Braço esquerdo segue apoiado aconchegante no colchão (-112°)
    p.origArmL = -112;
    // Braço direito sai de -114°, sobe exatamente até o olho direito (+44° ± 7°) e retorna a -114°
    p.origArmR = lerp(-114, 44 + rubWave * 7, armPhase);
    p.shoulderR = -12;
    p.elbowR = 0;
    p.wristR = 0;
    p.gripR = 0.1;

    if (t >= 2900 && t <= 3650) {
      p.eyeROpen = 0.1;
      p.eyeLOpen = 0.48;
      p.mouthOpen = 0.34;
    } else if (t > 3650) {
      const openAgain = easeOutCubic(seg(t, 3650, 4000));
      p.eyeROpen = lerp(0.1, 0.66, openAgain);
      p.eyeLOpen = lerp(0.48, 0.66, openAgain);
      p.headRotate = lerp(22, 18, openAgain);
      p.neckRotate = lerp(8, 8, openAgain);
    }
  }

  // -----------------------------------------------------------
  // 3. RETIRANDO_LENCOL (4000 – 7400ms) — ÚNICA etapa com BearArm articulado!
  //    Entra e sai exatamente em (±12°, 0°, 0°) para coincidir com OriginalArm(-112°/-114°) sem salto!
  // -----------------------------------------------------------
  else if (t < 7400) {
    state = 'RETIRANDO_LENCOL';
    p = getSleepingPose(ambientTimeMs);
    p.zzzOpacity = 0;
    p.earL = -2;
    p.earR = 0;
    p.lampGlow = 0.92;
    p.headTurnX = 0.16;
    p.neckRotate = 8;
    p.headShiftY = -3;
    p.eyeLOpen = 0.68;
    p.eyeROpen = 0.68;
    p.mouthMode = 'tired';
    p.mouthOpen = 0.22;
    p.browY = -1;
    p.browOpacity = 0.4;
    p.useArticulatedArms = true;

    const reachR = easeInOutCubic(seg(t, 4000, 4720));
    const reachL = easeInOutCubic(seg(t, 4220, 4940));
    const graspR = easeOutCubic(seg(t, 4560, 4840));
    const graspL = easeOutCubic(seg(t, 4780, 5060));

    const tension = easeOutCubic(seg(t, 4940, 5400));
    const lift = easeInOutCubic(seg(t, 5400, 6100));
    const pull = easeInOutCubic(seg(t, 6100, 6860));
    const release = easeInOutCubic(seg(t, 6860, 7400));

    // Braço direito (borda traseira do lençol): parte de (-12,0,0) e retorna a (-12,0,0)
    let sR = lerp(-12, 16, reachR);
    let eR = lerp(0, -18, reachR);
    let wR = lerp(0, 8, reachR);
    sR = lerp(sR, 4, tension * 0.4 + lift * 0.6);
    eR = lerp(eR, -34, lift);
    wR = lerp(wR, 12, lift);
    sR = lerp(sR, 28, pull);
    eR = lerp(eR, -12, pull);
    wR = lerp(wR, -6, pull);
    sR = lerp(sR, -12, release);
    eR = lerp(eR, 0, release);
    wR = lerp(wR, 0, release);

    // Braço esquerdo (borda frontal do lençol): acompanha 220ms depois, parte/retorna a (12,0,0)
    let sL = lerp(12, -16, reachL);
    let eL = lerp(0, 18, reachL);
    let wL = lerp(0, -8, reachL);
    sL = lerp(sL, -4, tension * 0.4 + lift * 0.6);
    eL = lerp(eL, 32, lift);
    wL = lerp(wL, -12, lift);
    sL = lerp(sL, -22, pull);
    eL = lerp(eL, 10, pull);
    wL = lerp(wL, 6, pull);
    sL = lerp(sL, 12, release);
    eL = lerp(eL, 0, release);
    wL = lerp(wL, 0, release);

    p.shoulderR = sR;
    p.elbowR = eR;
    p.wristR = wR;
    p.shoulderL = sL;
    p.elbowL = eL;
    p.wristL = wL;
    p.gripR = graspR * (1 - release);
    p.gripL = graspL * (1 - release);

    p.bodyRotate = lerp(BED_GEOM.sleepBodyRotate, -72, lift * 0.4 + pull * 0.6);
    p.torsoRotate = lerp(-1, 5, lift * 0.6) - release * 3;
    p.headRotate = lerp(18, 16, pull);

    // Braços nascem sob o lençol e emergem ao alcançar a borda (sem salto de camada)
    p.armRInFrontOfBlanket = reachR > 0.35;
    p.armLInFrontOfBlanket = reachL > 0.35;

    const pinActive = Math.max(graspR * 0.5 + graspL * 0.5, tension);
    p.blanketPinMix = clamp01(pinActive * (1 - release));
    p.blanketGripRWeight = clamp01(graspR * (1 - release));
    p.blanketGripLWeight = clamp01(graspL * (1 - release));
    p.blanketLift = clamp01(tension * 0.34 + lift * 0.66) * (1 - release * 0.92);
    p.blanketSlideX = clamp01(pull * 0.9 + release * 0.1);
    p.blanketFold = clamp01(tension * 0.2 + pull * 0.4 + release * 0.4);
  }

  // -----------------------------------------------------------
  // 4. SENTANDO (7400 – 10600ms) — sai pela LATERAL frontal da cama!
  //    OriginalArm volta instantaneamente sem salto (-112°/-114° -> -46°) atrás do tronco/cachecol.
  // -----------------------------------------------------------
  else if (t < 10600) {
    state = 'SENTANDO';
    p = getNeutralUprightPose(ambientTimeMs);
    p.lampGlow = 0.95;

    const pushPrep = easeOutCubic(seg(t, 7400, 8000));
    const sitRotate = easeInOutCubic(seg(t, 7750, 9150));
    const legRDrop = easeInOutCubic(seg(t, 8950, 9850)); // pé mais próximo da câmera desce primeiro
    const legLDrop = easeInOutCubic(seg(t, 9380, 10300)); // segundo pé acompanha
    const settleBalance = easeInOutCubic(seg(t, 10150, 10600));

    // Desloca o quadril até a beirada frontal da cama (lateral voltada para a câmera)
    p.rootX = lerp(BED_GEOM.sleepRootX, BED_GEOM.sitRootX, sitRotate);
    p.rootY = lerp(BED_GEOM.sleepRootY, BED_GEOM.sitRootY, sitRotate) + settleBalance * 3;
    p.rootScale = lerp(BED_GEOM.sleepScale, BED_GEOM.sitScale, sitRotate);
    p.bodyRotate = lerp(-72, 0, sitRotate);
    p.torsoRotate = lerp(1, 7, pushPrep * (1 - sitRotate)) + Math.sin(sitRotate * Math.PI) * 6;
    p.torsoScaleX = lerp(1 + breath * 0.025, 1 + breath * 0.015, sitRotate);
    p.torsoScaleY = lerp(1 + breath * 0.03, 1 + breath * 0.02, sitRotate);
    p.neckRotate = lerp(8, 2, sitRotate);
    p.headRotate = lerp(16, 2, sitRotate);
    p.headShiftY = lerp(-3, 0, sitRotate);
    p.headTurnX = lerp(0.16, 0, sitRotate);
    p.earL = lerp(-2, 0, sitRotate);
    p.earR = 0;

    // Braço original parte de -112°/-114° (exato fim de RETIRANDO_LENCOL!) e abre até -42°
    p.useArticulatedArms = false;
    p.armLInFrontOfBlanket = false;
    p.armRInFrontOfBlanket = false;
    const armSit = easeInOutCubic(seg(t, 7400, 9600));
    p.origArmL = lerp(-112, -42, armSit) + Math.sin(pushPrep * Math.PI) * 6;
    p.origArmR = lerp(-114, -42, armSit) + Math.sin(pushPrep * Math.PI) * 6;

    // Pernas descem em direção ao chão, uma de cada vez
    p.hipR = lerp(12, 4, legRDrop);
    p.kneeR = lerp(28, 12, legRDrop);
    p.ankleR = lerp(-8, 4, legRDrop);

    p.hipL = lerp(16, -4, legLDrop);
    p.kneeL = lerp(24, 14, legLDrop);
    p.ankleL = lerp(-6, 4, legLDrop);

    p.shadowOpacity = lerp(0, 0.22, legRDrop * 0.5 + legLDrop * 0.5);
    p.footFloorY = BED_GEOM.besideBedFloorY;

    p.eyeLOpen = lerp(0.68, 0.82, sitRotate);
    p.eyeROpen = lerp(0.68, 0.82, sitRotate);
    p.browOpacity = lerp(0.4, 0, sitRotate);
    p.blushOpacity = lerp(0.45, 0.56, sitRotate);
    p.mouthMode = 'tired';
    p.mouthOpen = 0.14;
    p.scarfSway = Math.sin(sitRotate * Math.PI) * -9;
  }

  // -----------------------------------------------------------
  // 5. LEVANTANDO (10600 – 13000ms) — inclina, empurra colchão, levanta ao lado da cama!
  // -----------------------------------------------------------
  else if (t < 13000) {
    state = 'LEVANTANDO';
    p = getNeutralUprightPose(ambientTimeMs);
    p.lampGlow = 0.98;

    const leanFwd = easeOutCubic(seg(t, 10600, 11180));
    const standUp = easeInOutCubic(seg(t, 11020, 12220));
    const balance = seg(t, 12220, 13000);
    const sway = Math.sin(balance * Math.PI * 2) * (1 - balance) * 3.0;

    const s = lerp(BED_GEOM.sitScale, BED_GEOM.besideBedScale, standUp);
    const floorY = BED_GEOM.besideBedFloorY;
    const standRootY = rootYForFloor(floorY, s);

    p.rootX = lerp(BED_GEOM.sitRootX, BED_GEOM.besideBedX, standUp);
    p.rootScale = s;
    p.footFloorY = floorY;
    p.rootY = lerp(BED_GEOM.sitRootY + 3, standRootY, standUp) - Math.sin(standUp * Math.PI) * 6.5;
    p.bodyRotate = sway;
    p.torsoRotate = leanFwd * (1 - standUp) * 14 + sway * 0.55;
    p.torsoScaleY = lerp(0.96, 1.0 + breath * 0.02, standUp);
    p.headRotate = lerp(2, 0, standUp);
    p.neckRotate = lerp(2, 0, standUp);
    p.headTurnX = 0;
    p.earL = 0;
    p.earR = 0;

    // Braço original começa em -42° (exato fim de SENTANDO) e relaxa a -46°
    p.useArticulatedArms = false;
    p.origArmL = lerp(-42, -46, standUp) + Math.sin(balance * Math.PI) * 7;
    p.origArmR = lerp(-42, -46, standUp) + Math.sin(balance * Math.PI) * 7;

    const kneeLoad = Math.sin(standUp * Math.PI) * 20;
    p.hipL = lerp(-4, 0, standUp);
    p.kneeL = lerp(14, 0, standUp) + kneeLoad;
    p.ankleL = lerp(4, 0, standUp);
    p.hipR = lerp(4, 0, standUp);
    p.kneeR = lerp(12, 0, standUp) + kneeLoad;
    p.ankleR = lerp(4, 0, standUp);

    p.shadowOpacity = lerp(0.22, 0.36, standUp);
    p.eyeLOpen = lerp(0.82, 0.85, standUp);
    p.eyeROpen = lerp(0.82, 0.85, standUp);
    p.blushOpacity = 0.56;
    p.mouthMode = 'flat';
    p.scarfSway = sway * 1.4;
  }

  // -----------------------------------------------------------
  // 6. ALONGANDO (13000 – 15400ms) — ao lado da cama, ainda distante!
  // -----------------------------------------------------------
  else if (t < 15400) {
    state = 'ALONGANDO';
    p = getNeutralUprightPose(ambientTimeMs);
    p.lampGlow = 1;

    const s = BED_GEOM.besideBedScale;
    const floorY = BED_GEOM.besideBedFloorY;
    const baseRootY = rootYForFloor(floorY, s);

    p.rootX = BED_GEOM.besideBedX;
    p.rootScale = s;
    p.footFloorY = floorY;
    p.shadowOpacity = 0.36;

    const bow = easeInOutCubic(seg(t, 13000, 13450));
    const stretchL = easeOutBack(seg(t, 13320, 14050));
    const stretchR = easeOutBack(seg(t, 13480, 14200));
    const relax = easeInOutCubic(seg(t, 14600, 15400));
    const stretchAmt = clamp01(Math.max(stretchL, stretchR) * (1 - relax));

    p.torsoScaleY = 1 + stretchAmt * 0.055;
    p.torsoScaleX = 1 - stretchAmt * 0.02;
    p.rootY = baseRootY - stretchAmt * 4.5;
    p.headRotate = lerp(0, 8, bow * (1 - stretchAmt) * (1 - relax)) - stretchAmt * 7;
    p.headShiftY = -stretchAmt * 4;
    p.earL = -stretchAmt * 4;
    p.earR = stretchAmt * 4;

    p.useArticulatedArms = false;
    p.origArmL = lerp(-46, 30, stretchL) * (1 - relax) + -46 * relax;
    p.origArmR = lerp(-46, 30, stretchR) * (1 - relax) + -46 * relax;

    const yawn = Math.sin(clamp01(seg(t, 13800, 15000)) * Math.PI);
    p.eyeLOpen = lerp(0.85, 0.14, yawn);
    p.eyeROpen = lerp(0.85, 0.14, yawn);
    p.mouthMode = yawn > 0.25 ? 'yawn' : 'sleepy';
    p.mouthOpen = yawn * 0.88;
    p.browY = lerp(0, -5, yawn);
    p.browOpacity = yawn * 0.5;
    p.blushOpacity = 0.56 + yawn * 0.18;
    p.scarfSway = Math.sin(t * 0.004) * 2.5 * stretchAmt;
  }

  // -----------------------------------------------------------
  // 7. CAMINHANDO (15400 – 19200ms) — CAMINHADA COM PROFUNDIDADE ATÉ A CÂMERA!
  // -----------------------------------------------------------
  else if (t < 19200) {
    state = 'CAMINHANDO';
    p = getNeutralUprightPose(ambientTimeMs);

    const walkU = seg(t, 15400, 18950);
    const depthProgress = easeInOutCubic(walkU);
    const settle = easeOutCubic(seg(t, 18650, 19200));

    const s = lerp(BED_GEOM.besideBedScale, BED_GEOM.workSpotScale, depthProgress);
    const floorY = lerp(BED_GEOM.besideBedFloorY, BED_GEOM.workSpotFloorY, depthProgress);
    const rootX = lerp(BED_GEOM.besideBedX, BED_GEOM.workSpotX, depthProgress);

    // 6 passos alternados com desaceleração orgânica ao chegar
    const fadeStride = Math.sin(Math.min(1, walkU) * Math.PI);
    const stride = Math.sin(walkU * Math.PI * 6) * Math.min(1, fadeStride * 1.45) * (1 - settle * 0.94);

    // Oscilação vertical proporcional à escala (sensação de peso)
    const bounce = Math.abs(stride) * 7.5 * (s / 0.56);

    p.rootX = rootX;
    p.rootScale = s;
    p.footFloorY = floorY;
    p.rootY = rootYForFloor(floorY, s) - bounce - settle * breath * 1.8;
    // Sombra contrai levemente quando o corpo sobe no meio da passada
    const liftDim = 1 - Math.abs(stride) * 0.08;
    p.shadowOpacity = lerp(0.36, 0.5, depthProgress) * liftDim;
    p.lampGlow = lerp(1, 0.86, depthProgress);

    p.bodyRotate = stride * 2.6;
    p.torsoRotate = -stride * 2.2;
    p.headRotate = stride * 2.0 + Math.sin(walkU * Math.PI * 6 - 0.8) * 1.3 * fadeStride;
    p.headTurnX = lerp(0.05, 0, settle);

    // Orelhas acompanham o passo com leve atraso
    p.earL = -stride * 3.2;
    p.earR = stride * 3.2;

    // Perna DIREITA avança primeiro (stride > 0), esquerda alterna
    p.hipR = -stride * 20;
    p.kneeR = Math.max(0, stride) * 28;
    p.ankleR = stride * 10;

    p.hipL = stride * 20;
    p.kneeL = Math.max(0, -stride) * 28;
    p.ankleL = -stride * 10;

    // Braços originais balançam opostos às pernas
    p.useArticulatedArms = false;
    p.origArmL = -46 + stride * 20;
    p.origArmR = -46 - stride * 20;

    // Cachecol acompanha cada passada
    p.scarfSway = -stride * 9;
    p.scarfLift = Math.abs(stride) * 2.2;

    p.eyeLOpen = lerp(0.85, 0.94, depthProgress) * blink;
    p.eyeROpen = lerp(0.85, 0.94, depthProgress) * blink;
    p.blushOpacity = lerp(0.56, 0.68, depthProgress);
    p.mouthMode = 'smile';
  }

  // -----------------------------------------------------------
  // 8. ACENANDO (19200 – 21200ms) — JÁ NO PRIMEIRO PLANO!
  //    Somente o braço direito original sobe e faz 3 acenos suaves.
  // -----------------------------------------------------------
  else if (t < 21200) {
    state = 'ACENANDO';
    p = getNeutralUprightPose(ambientTimeMs);
    p.lampGlow = 0.86;

    const s = BED_GEOM.workSpotScale;
    const floorY = BED_GEOM.workSpotFloorY;
    p.rootX = BED_GEOM.workSpotX;
    p.rootScale = s;
    p.footFloorY = floorY;
    p.rootY = rootYForFloor(floorY, s) - breath * 1.8;
    p.shadowOpacity = 0.5;

    const poseIn = easeInOutCubic(seg(t, 19200, 19560));
    const poseOut = easeInOutCubic(seg(t, 20820, 21200));
    const poseMix = poseIn * (1 - poseOut);

    p.torsoRotate = -2 * poseMix;
    p.headRotate = 4.5 * poseMix;
    p.headTurnX = 0.04 * poseMix;

    // Braço original: esquerdo relaxado, direito sobe e faz 3 acenos suaves!
    p.useArticulatedArms = false;
    p.origArmL = -46;
    const raise = easeOutCubic(seg(t, 19200, 19660));
    const lower = easeInOutCubic(seg(t, 20700, 21200));
    const active = clamp01(raise * (1 - lower));
    const waveT = seg(t, 19620, 20740);
    const waveDamp = Math.sin(waveT * Math.PI);
    const waveOsc = Math.sin(waveT * Math.PI * 6) * waveDamp;

    p.origArmR = lerp(-46, 10, active) + waveOsc * 16 * active;

    const wink = Math.sin(seg(t, 20050, 20420) * Math.PI);
    p.eyeLOpen = 0.94 * (1 - wink * 0.88);
    p.eyeROpen = 0.94 * (1 - wink * 0.88);
    p.mouthMode = poseMix > 0.25 ? 'happy' : 'smile';
    p.mouthOpen = 0.42;
    p.blushOpacity = lerp(0.68, 0.78, poseMix);
    p.browY = -2 * poseMix;
    p.heartOpacity = 0;
  }

  // -----------------------------------------------------------
  // 9. FALANDO (21200 – 24800ms) — balão no primeiro plano + texto progressivo!
  // -----------------------------------------------------------
  else if (t < 24800) {
    state = 'FALANDO';
    p = getNeutralUprightPose(ambientTimeMs);
    p.lampGlow = 0.86;

    const s = BED_GEOM.workSpotScale;
    const floorY = BED_GEOM.workSpotFloorY;
    p.rootX = BED_GEOM.workSpotX;
    p.rootScale = s;
    p.footFloorY = floorY;
    p.rootY = rootYForFloor(floorY, s) - breath * 1.8;
    p.shadowOpacity = 0.5;

    const headTalkIn = easeInOutCubic(seg(t, 21200, 21500));
    const headTalkOut = easeInOutCubic(seg(t, 24300, 24800));
    p.headRotate =
      Math.sin((t - 21200) * 0.0025) * 2.5 * headTalkIn * (1 - headTalkOut) +
      Math.sin(ambientTimeMs * 0.0018) * 1.6 * headTalkOut;
    p.headTurnX = 0;

    // Braço original relaxa e abre suavemente até a pose habitual do DownHub (0°)
    p.useArticulatedArms = false;
    const readyOpen = easeInOutCubic(seg(t, 23200, 24800));
    p.origArmL = lerp(-46, breath * 2.2, readyOpen);
    p.origArmR = lerp(-46, breath * 2.2, readyOpen);

    showBubble = true;
    const popIn = easeOutBack(seg(t, 21200, 21600));
    const popOut = 1 - easeInCubic(seg(t, 24450, 24800));
    bubbleScale = clamp01(popIn * popOut);

    const typeProgress = seg(t, 21450, 23300);
    speechVisibleChars = Math.round(typeProgress * WAKE_DIALOGUE.length);

    const talking = t > 21450 && t < 23400;
    p.mouthMode = talking ? 'talk' : 'smile';
    p.mouthOpen = talking ? (Math.sin(t * 0.022) * 0.5 + 0.5) * 0.52 + 0.14 : 0.25;
    p.eyeLOpen = 0.96 * blink;
    p.eyeROpen = 0.96 * blink;
    p.blushOpacity = 0.72;
    p.heartOpacity = 0;
  }

  // -----------------------------------------------------------
  // 10. TRABALHANDO (24800ms+) — posição habitual DownHub no primeiro plano!
  // -----------------------------------------------------------
  else {
    state = 'TRABALHANDO';
    p = getNeutralUprightPose(ambientTimeMs);
    p.lampGlow = 0.82;

    const s = BED_GEOM.workSpotScale;
    const floorY = BED_GEOM.workSpotFloorY;
    p.rootX = BED_GEOM.workSpotX;
    p.rootScale = s;
    p.footFloorY = floorY;
    p.rootY = rootYForFloor(floorY, s) - breath * 1.8;
    p.shadowOpacity = 0.5;
    p.torsoRotate = Math.sin(ambientTimeMs * 0.0014) * 0.8;
    p.headRotate = Math.sin(ambientTimeMs * 0.0018) * 1.6;
    p.eyeLOpen = blink;
    p.eyeROpen = blink;
    p.browY = -1.2;
    p.blushOpacity = 0.7;
    p.mouthMode = 'smile';
    // Pose habitual DownHub: 100% braço original urso6-braco-base em 0° com leve respiração!
    p.useArticulatedArms = false;
    p.origArmL = breath * 2.2;
    p.origArmR = breath * 2.2;
    p.scarfSway = Math.sin(ambientTimeMs * 0.002) * 3.5;
  }

  const meta = WAKE_TIMELINE.find((m) => m.id === state) ?? WAKE_TIMELINE[0];
  const stateSpan = Math.max(1, meta.endMs - meta.startMs);
  const stateProgress =
    state === 'TRABALHANDO' ? 1 : clamp01((t - meta.startMs) / stateSpan);

  return {
    state,
    stateMeta: meta,
    stateProgress,
    pose: p,
    speechVisibleChars,
    showBubble,
    bubbleScale,
    isComplete: t >= TOTAL_WAKE_DURATION_MS,
  };
}
