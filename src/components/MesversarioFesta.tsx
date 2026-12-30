// Cenário de festa + chapéu do mesversário (dia 27), como a prévia
// aprovada pelo Luis: bandeirinhas, balões laterais, confete caindo
// devagar, bolinho com vela e presente, no verde do site.
// O urso continua o Teddy literal — aqui só entram chapéu e cenário.

const CORES = ['#f04438', '#facc15', '#22c55e', '#3b82f6', '#ec4899', '#a855f7'];

// Bandeirinhas: duas catenárias com triângulos ao longo da curva.
function Bandeirinhas({ x0, x1, classe }: { x0: number; x1: number; classe: string }) {
  const n = 9;
  const ponto = (t: number) => {
    const x = x0 + (x1 - x0) * t;
    // curva quadrática com controle no meio, descida de ~94px
    const y = 6 + 2 * (1 - t) * t * 94 + t * t * 20;
    return { x, y };
  };
  const tris = Array.from({ length: n }, (_, i) => {
    const a = ponto(i / n);
    const b = ponto((i + 1) / n);
    const meio = ponto((i + 0.5) / n);
    return (
      <polygon
        key={i}
        points={`${a.x},${a.y} ${b.x},${b.y} ${meio.x},${meio.y + 34}`}
        fill={CORES[i % CORES.length]}
        stroke="#0d1d17"
        strokeOpacity=".25"
      />
    );
  });
  return (
    <g className={`bandeirinhas ${classe}`}>
      <path d={`M${x0},6 Q${(x0 + x1) / 2},100 ${x1},26`} fill="none" stroke="#e8dcc0" strokeWidth="2.4" opacity=".8" />
      {tris}
    </g>
  );
}

function Balao({ cx, cy, rx, ry, cor, dur, delay }: {
  cx: number; cy: number; rx: number; ry: number; cor: string; dur: string; delay: string;
}) {
  const base = cy + ry;
  return (
    <g className="balao-festa" style={{ animationDuration: dur, animationDelay: delay }}>
      <path
        d={`M${cx},${base + 8} C${cx - 14},${base + 52} ${cx + 14},${base + 97} ${cx - 4},${base + 150}`}
        fill="none" stroke="#e8dcc0" strokeWidth="1.8" opacity=".65"
      />
      <polygon points={`${cx - 6},${base + 2} ${cx + 6},${base + 2} ${cx},${base + 11}`} fill={cor} />
      <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill={cor} />
      <ellipse cx={cx - rx * 0.38} cy={cy - ry * 0.36} rx={rx * 0.26} ry={ry * 0.33} fill="#fff" opacity=".38" transform={`rotate(-18 ${cx - rx * 0.38} ${cy - ry * 0.36})`} />
    </g>
  );
}

// Confetes determinísticos (sem Math.random: render estável).
const CONFETES = Array.from({ length: 34 }, (_, i) => {
  const x = (i * 173 + 41) % 640;
  const dur = 5.2 + ((i * 37) % 33) / 10;
  const delay = -((i * 53) % 83) / 10;
  const cor = CORES[i % CORES.length];
  const giro = 2.2 + ((i * 29) % 11) / 10;
  return { x, dur, delay, cor, giro, tipo: i % 3 };
});

export function CenarioFesta() {
  return (
    <svg className="festa-cenario" viewBox="0 0 640 560" aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id="festa-fundo" cx="50%" cy="34%" r="85%">
          <stop offset="0%" stopColor="#256048" />
          <stop offset="55%" stopColor="#143327" />
          <stop offset="100%" stopColor="#0b1f17" />
        </radialGradient>
        <radialGradient id="festa-luz" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ffe2bd" stopOpacity=".34" />
          <stop offset="100%" stopColor="#ffe2bd" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="640" height="560" rx="28" fill="url(#festa-fundo)" />
      <ellipse cx="320" cy="300" rx="265" ry="245" fill="url(#festa-luz)" />
      <ellipse cx="320" cy="512" rx="215" ry="26" fill="#000" opacity=".28" />
      <Bandeirinhas x0={-10} x1={330} classe="b1" />
      <Bandeirinhas x0={310} x1={650} classe="b2" />
      <Balao cx={58} cy={150} rx={34} ry={42} cor="#e63946" dur="4.6s" delay="-0.4s" />
      <Balao cx={112} cy={205} rx={28} ry={34} cor="#2ec4b6" dur="5.4s" delay="-1.7s" />
      <Balao cx={582} cy={150} rx={34} ry={42} cor="#f4b942" dur="5.0s" delay="-1.1s" />
      <Balao cx={528} cy={208} rx={28} ry={34} cor="#ec4899" dur="4.3s" delay="-2.3s" />
      {/* bolinho com vela */}
      <g className="bolo">
        <ellipse cx="76" cy="530" rx="62" ry="10" fill="#000" opacity=".3" />
        <rect x="30" y="522" width="92" height="7" rx="3.5" fill="#d9c9a8" />
        <rect x="38" y="486" width="76" height="38" rx="7" fill="#8a4b2a" />
        <path d="M38,493 q10,12 19,2 q9,12 19,2 q9,12 19,2 q9,10 19,0 l0,-13 l-76,0 Z" fill="#fff3e0" />
        <rect x="50" y="458" width="52" height="30" rx="6" fill="#e63946" />
        <path d="M50,464 q8,10 13,2 q8,10 13,2 q8,10 13,2 q7,8 13,0 l0,-12 l-52,0 Z" fill="#ffe3ec" />
        <circle cx="62" cy="506" r="4" fill="#facc15" />
        <circle cx="80" cy="512" r="4" fill="#ec4899" />
        <circle cx="97" cy="505" r="4" fill="#3b82f6" />
        <rect x="72" y="430" width="7" height="28" rx="3" fill="#facc15" />
        <rect x="72" y="436" width="7" height="5" fill="#ec4899" />
        <rect x="72" y="447" width="7" height="5" fill="#ec4899" />
        <g className="chama">
          <path d="M75.5,412 C82,421 81,429 75.5,431 C70,429 69,421 75.5,412 Z" fill="#ffb347" />
          <path d="M75.5,419 C78.5,424 78,428 75.5,429.5 C73,428 72.5,424 75.5,419 Z" fill="#ffe9a8" />
        </g>
      </g>
      {/* presente */}
      <g className="presente">
        <ellipse cx="566" cy="532" rx="46" ry="8" fill="#000" opacity=".3" />
        <rect x="532" y="486" width="68" height="44" rx="5" fill="#2ec4b6" />
        <rect x="526" y="472" width="80" height="18" rx="5" fill="#25a99b" />
        <rect x="560" y="472" width="12" height="58" fill="#facc15" />
        <path d="M566,472 C548,452 530,464 540,474 C548,482 562,478 566,472 C570,478 584,482 592,474 C602,464 584,452 566,472 Z" fill="#facc15" stroke="#c79a12" strokeWidth="1.5" />
      </g>
      {CONFETES.map((c, i) => (
        <g key={i} className="confete" style={{ animationDuration: `${c.dur}s`, animationDelay: `${c.delay}s` }}>
          <g transform={`translate(${c.x},-24)`}>
            <g className="confete-giro" style={{ animationDuration: `${c.giro}s`, animationDelay: `${c.delay}s` }}>
              {c.tipo === 0 ? (
                <rect x="-5" y="-3" width="10" height="6" rx="2" fill={c.cor} />
              ) : c.tipo === 1 ? (
                <circle r="3.6" fill={c.cor} />
              ) : (
                <rect x="-2" y="-6" width="4" height="12" rx="2" fill={c.cor} />
              )}
            </g>
          </g>
        </g>
      ))}
    </svg>
  );
}

// Chapéu vermelho reto no meio da cabeça, no viewBox 400 do urso.
// Entra dentro do <svg> do UrsoMascote, por cima da cabeça.
export function ChapeuAniversario() {
  return (
    <g className="chapeu-aniversario">
      <defs>
        <linearGradient id="chapeu-vermelho" x1="0%" y1="0%" x2="100%" y2="20%">
          <stop offset="0%" stopColor="#f04438" />
          <stop offset="55%" stopColor="#d92d20" />
          <stop offset="100%" stopColor="#b42318" />
        </linearGradient>
        <radialGradient id="chapeu-pompom" cx="38%" cy="35%" r="65%">
          <stop offset="0%" stopColor="#fef08a" />
          <stop offset="65%" stopColor="#facc15" />
          <stop offset="100%" stopColor="#eab308" />
        </radialGradient>
        <clipPath id="chapeu-clip">
          <path d="M146,70 L195,-32 C197,-37 203,-37 205,-32 L254,70 A54,14 0 0,1 146,70 Z" />
        </clipPath>
      </defs>
      <ellipse cx="200" cy="74" rx="56" ry="13" fill="#7a2d12" opacity=".28" />
      <path d="M146,70 L195,-32 C197,-37 203,-37 205,-32 L254,70 A54,14 0 0,1 146,70 Z" fill="url(#chapeu-vermelho)" />
      <g clipPath="url(#chapeu-clip)">
        <polygon points="132,58 268,26 272,40 128,72" fill="#facc15" />
        <polygon points="146,34 262,6 266,18 142,46" fill="#ec4899" />
        <polygon points="162,10 250,-12 254,-1 158,21" fill="#b42318" />
        <polygon points="130,82 270,50 274,62 126,94" fill="#ec4899" opacity=".85" />
      </g>
      <path d="M146,70 L195,-32 C197,-37 203,-37 205,-32 L254,70 A54,14 0 0,1 146,70 Z" fill="none" stroke="#80502c" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
      <path d="M144,70 A56,14 0 0,0 256,70" fill="none" stroke="#facc15" strokeWidth="7" strokeLinecap="round" />
      <path d="M144,70 A56,14 0 0,0 256,70" fill="none" stroke="#80502c" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="200" cy="-38" r="12.5" fill="url(#chapeu-pompom)" stroke="#80502c" strokeWidth="2.6" />
      <circle cx="196" cy="-42" r="3.4" fill="#fef9c3" opacity=".9" />
    </g>
  );
}
