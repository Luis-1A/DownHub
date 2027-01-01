// ---------------------------------------------------------------------------
// URSO MASCOTE v6 (SVG desenhado em código — mexe e reage)
// Visual aprovado pelo Luis em 14/12/2026: urso fofo liso sem relevo, sem
// língua, cachecol de mel com franjas, almofadinhas e garrinhas. Animações
// da prévia aprovada (respiração, piscada, aceno, pulinho, dancinha,
// pezinhos, farejo, notinhas com fone, física de queda
// do fone/óculos) + reações do data-humor do dispararHumor(). As pupilas
// (.pupila) seguem o ponteiro pelo olharPara(). Fone bonito cobrindo as
// orelhas no formato mp3; óculos presos na cabeça com o histórico aberto.
// Ids prefixados com urso6- para não colidir; partes por classe p/ o CSS.
// ---------------------------------------------------------------------------
// Acessório do Teddy (Luis): 05:57-11h óculos, 11h-14h nada, 14h-20h fone, 20h-23h nada; madrugada e mesversário mandam. ?teddyHora=HH:MM simula o relógio.
// 22h-09h sono (acorda na interação via dispararHumor).
import { ChapeuAniversario } from './MesversarioFesta';

export function periodoDoDia(d = new Date()): 'manha' | 'tarde' | 'madrugada' {
  const h = d.getHours();
  if (h >= 9 && h < 13) return 'manha';
  if (h >= 13 && h < 22) return 'tarde';
  return 'madrugada';
}
export const FALA_PERIODO = {
  manha: 'Bom dia! Cole um link aqui 👇',
  tarde: 'Boa tarde! Cole um link aqui 👇',
  madrugada: 'Tá tarde… mas cola o link aí 👇',
} as const;
// Teddy dormindo de madrugada (23h-05h57): ele acorda quando o link
// chega e, nesse horário, o cenário do site inteiro vira noite pra
// combinar com o quarto dele (classe madrugada-noite no body).
export const minutosTeddy = (d = new Date()) => { const m = new URLSearchParams(window.location.search).get('teddyHora')?.match(/^(\d{1,2}):(\d{2})$/); return m ? Number(m[1]) * 60 + Number(m[2]) : d.getHours() * 60 + d.getMinutes(); }; export const acessorioTeddy = () => { const min = minutosTeddy(); if (min >= 23 * 60 || min < 5 * 60 + 57) return 'nada'; if (min < 11 * 60) return 'oculos'; if (min < 14 * 60) return 'nada'; if (min < 20 * 60) return 'fone'; return 'nada'; }; export const ehMadrugadaTeddy = (d = new Date()) => {
  const minutos = minutosTeddy(d);
  return minutos >= 23 * 60 || minutos < 5 * 60 + 57;
};

export function UrsoMascote({
  humor,
  formato,
  historyOpen,
  periodo,
  mesversario = false,
}: {
  humor: string;
  formato: 'mp4' | 'mp3';
  historyOpen: boolean;
  periodo: ReturnType<typeof periodoDoDia>;
  mesversario?: boolean;
}) {
  return (
    <svg
      className={`urso ${mesversario ? 'mesversario' : ''} ${!mesversario && acessorioTeddy() === 'fone' ? 'fones' : ''} ${!mesversario && acessorioTeddy() === 'oculos' ? 'oculos' : ''}`} data-acessorio={mesversario ? 'chapeu' : acessorioTeddy()} data-formato={formato} data-historico={historyOpen} data-periodo={periodo}
      data-humor={humor}
      viewBox="0 0 400 400"
      aria-hidden="true"
      focusable="false"
    >
<defs><radialGradient id="urso6-pelo" cx="40%" cy="28%" r="78%"><stop offset="0" stopColor="#dba77a" stopOpacity="1"/><stop offset="0.5" stopColor="#b98259" stopOpacity="1"/><stop offset="0.85" stopColor="#9f6b45" stopOpacity="1"/><stop offset="1" stopColor="#8a5838" stopOpacity="1"/></radialGradient><radialGradient id="urso6-creme" cx="45%" cy="32%" r="72%"><stop offset="0" stopColor="#fff6ea" stopOpacity="1"/><stop offset="0.65" stopColor="#f3d9bd" stopOpacity="1"/><stop offset="1" stopColor="#dfbc9a" stopOpacity="1"/></radialGradient><radialGradient id="urso6-sombra-suave" ><stop offset="0" stopColor="#3a2218" stopOpacity="0.36"/><stop offset="1" stopColor="#3a2218" stopOpacity="0"/></radialGradient><radialGradient id="urso6-luz" ><stop offset="0" stopColor="#ffe2bd" stopOpacity="0.55"/><stop offset="1" stopColor="#ffe2bd" stopOpacity="0"/></radialGradient><radialGradient id="urso6-rosa" ><stop offset="0" stopColor="#ff7f8e" stopOpacity="0.7"/><stop offset="1" stopColor="#ff7f8e" stopOpacity="0"/></radialGradient><radialGradient id="urso6-iris" cx="50%" cy="65%" r="60%"><stop offset="0" stopColor="#a5663c" stopOpacity="1"/><stop offset="0.6" stopColor="#5a3421" stopOpacity="1"/><stop offset="1" stopColor="#2a170f" stopOpacity="1"/></radialGradient><radialGradient id="urso6-nariz" cx="42%" cy="28%" r="75%"><stop offset="0" stopColor="#75503f" stopOpacity="1"/><stop offset="0.55" stopColor="#3a2218" stopOpacity="1"/><stop offset="1" stopColor="#1f100a" stopOpacity="1"/></radialGradient><linearGradient id="urso6-branco" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#d9dbe6" stopOpacity="1"/><stop offset="0.35" stopColor="#fff" stopOpacity="1"/></linearGradient><linearGradient id="urso6-mel" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ffdc8c" stopOpacity="1"/><stop offset="0.55" stopColor="#ffbd59" stopOpacity="1"/><stop offset="1" stopColor="#e8952f" stopOpacity="1"/></linearGradient><linearGradient id="urso6-laranja" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ffac52" stopOpacity="1"/><stop offset="1" stopColor="#d9661a" stopOpacity="1"/></linearGradient><linearGradient id="urso6-mecha" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#e6b48a" stopOpacity="0"/><stop offset="1" stopColor="#e6b48a" stopOpacity="0.6"/></linearGradient><clipPath id="urso6-clip-olho-esq"><ellipse cx="158" cy="130" rx="23" ry="27"/></clipPath>
<clipPath id="urso6-clip-olho-dir"><ellipse cx="242" cy="130" rx="23" ry="27"/></clipPath><path id="urso6-f-braco" d="M150.0 232.0Q145.1 228.9 140.0 231.4Q134.4 227.8 127.9 229.1Q123.9 223.7 117.3 224.9Q113.9 220.1 108.0 219.2Q106.1 213.1 99.8 211.9Q98.5 205.7 92.7 203.3Q90.2 197.5 84.5 194.7Q80.7 190.1 74.9 191.6Q68.8 191.0 64.0 194.6Q58.1 197.9 57.4 204.6Q55.2 210.7 57.7 216.7Q57.3 224.1 61.5 230.2Q61.9 237.9 67.9 242.8Q69.1 250.8 76.6 254.0Q80.3 260.7 87.3 263.8Q92.1 270.1 99.8 272.0Q102.9 277.4 109.0 276.4Q112.5 282.1 118.9 279.9Q123.2 284.5 129.2 282.5Q134.2 286.2 140.0 284.0Q147.0 283.7 148.5 276.8Q153.2 273.5 154.1 267.9Q159.4 264.0 157.0 258.0Q159.7 251.9 156.8 245.8Q155.6 237.8 150.0 232.0Z"/><path id="urso6-f-corpo" d="M148.0 210.0Q141.6 213.6 138.8 220.4Q132.5 224.6 130.8 232.0Q124.0 236.4 124.1 244.5Q119.1 250.1 118.8 257.6Q113.5 263.5 114.8 271.2Q110.0 277.4 112.3 285.0Q108.8 291.6 111.3 298.6Q108.3 305.5 112.0 312.0Q111.4 319.5 115.3 326.0Q116.3 332.8 121.4 337.4Q123.8 343.7 129.9 346.5Q133.3 353.0 140.6 353.4Q145.8 358.7 153.3 358.4Q159.8 362.8 167.5 361.6Q175.0 365.9 183.2 363.4Q188.6 366.8 194.3 363.9Q200.0 366.7 205.7 363.9Q211.4 367.6 216.8 363.4Q225.0 366.2 232.5 361.6Q240.2 362.6 246.7 358.4Q254.3 359.0 259.4 353.4Q266.5 352.7 270.1 346.5Q277.3 344.7 278.6 337.4Q284.9 333.5 284.7 326.0Q289.0 319.6 288.0 312.0Q292.6 305.5 288.7 298.6Q290.6 291.6 287.7 285.0Q289.5 277.5 285.2 271.2Q286.9 263.3 281.2 257.6Q280.9 250.1 275.9 244.5Q275.3 236.7 269.2 232.0Q267.0 224.9 261.2 220.4Q259.3 212.8 252.0 210.0Q200.0 206.2 148.0 210.0Z"/><path id="urso6-f-cachecol" d="M132 207Q200 253 268 207Q285 222 275 241Q200 287 125 241Q115 222 132 207Z"/><g id="urso6-braco-base"><use href="#urso6-f-braco" fill="url(#urso6-pelo)"/>
<path d="M60 222C70 256 100 278 140 282C118 268 82 254 60 222Z" fill="#6b3f26" opacity=".28"/>
<ellipse cx="126" cy="262" rx="30" ry="28" fill="url(#urso6-sombra-suave)"/>
<path d="M68 196Q85 191 96 210Q110 230 135 236" fill="none" stroke="#e8b88c" strokeWidth="7" strokeLinecap="round" opacity=".38"/>
<g transform="rotate(-35 76 210)"><ellipse cx="76" cy="215" rx="11" ry="12" fill="url(#urso6-creme)"/>
<g fill="url(#urso6-creme)"><ellipse cx="65" cy="201" rx="4.5" ry="5.5"/><ellipse cx="76" cy="197" rx="4.5" ry="5.5"/><ellipse cx="87" cy="201" rx="4.5" ry="5.5"/></g>
<g fill="#fff0dc" stroke="#9c6842" strokeWidth=".7"><ellipse cx="64" cy="193" rx="2" ry="3" transform="rotate(-15 64 193)"/><ellipse cx="76" cy="188.5" rx="2" ry="3"/><ellipse cx="88" cy="193" rx="2" ry="3" transform="rotate(15 88 193)"/></g></g></g><g id="urso6-orelha-base"><path d="M154.0 65.0Q155.5 70.3 152.6 75.0Q152.6 80.6 148.5 84.3Q147.2 89.8 142.1 92.2Q139.3 97.0 133.8 98.0Q129.9 102.3 124.2 101.3Q119.3 104.6 114.1 101.9Q108.6 103.2 104.2 99.7Q98.8 99.0 95.3 94.9Q89.7 93.4 87.9 87.9Q83.1 84.9 82.8 79.2Q78.6 75.0 80.3 69.3Q76.6 64.2 80.5 59.2Q78.8 53.4 83.4 49.5Q83.7 43.7 88.9 41.0Q90.6 35.3 96.4 34.2Q99.6 29.1 105.6 29.8Q110.2 26.9 115.5 28.0Q120.9 24.9 125.6 29.0Q131.6 27.7 135.1 32.7Q141.3 32.9 143.2 38.8Q149.0 40.8 149.3 46.9Q153.6 50.7 153.0 56.4Q156.2 60.4 154.0 65.0Z" fill="url(#urso6-pelo)"/>
<circle cx="120" cy="68" r="23" fill="#9c6842" opacity=".55"/><circle cx="120" cy="69" r="20" fill="url(#urso6-creme)"/>
<ellipse cx="124" cy="75" rx="12" ry="11" fill="url(#urso6-rosa)"/>
<g fill="none" strokeLinecap="round" stroke="#fff8ee" strokeWidth="3.2"><path d="M104 63q8 1 11 8M105 74q7-1 11 6M111 56q7 3 8 10"/></g></g><g id="urso6-pata-base"><path d="M185.0 355.0Q185.6 359.8 182.6 363.7Q181.7 368.9 176.6 370.5Q173.7 374.4 168.9 375.2Q164.8 378.5 159.5 378.5Q155.4 381.1 150.6 379.8Q146.0 381.8 141.4 379.8Q136.6 381.4 132.5 378.5Q127.2 378.5 123.1 375.2Q118.3 374.3 115.4 370.5Q110.9 368.3 109.4 363.7Q106.4 359.8 107.0 355.0Q106.0 350.1 109.4 346.3Q111.1 341.8 115.4 339.5Q117.6 334.5 123.1 334.8Q126.9 330.6 132.5 331.5Q136.7 329.0 141.4 330.2Q146.0 328.1 150.6 330.2Q155.4 328.6 159.5 331.5Q165.0 331.0 168.9 334.8Q173.8 335.5 176.6 339.5Q181.9 340.9 182.6 346.3Q187.0 349.8 185.0 355.0Z" fill="url(#urso6-pelo)" stroke="#8a5838" strokeWidth="1"/>
<ellipse cx="144" cy="364" rx="20" ry="12" fill="url(#urso6-creme)"/><ellipse cx="139" cy="361" rx="8" ry="3.5" fill="#fff" opacity=".5"/>
<g fill="url(#urso6-creme)"><ellipse cx="123" cy="350" rx="5.5" ry="6" transform="rotate(-25 123 350)"/><ellipse cx="139" cy="344" rx="6" ry="6.5"/><ellipse cx="157" cy="345" rx="6" ry="6.5" transform="rotate(12 157 345)"/></g>
<g fill="#fff0dc" stroke="#9c6842" strokeWidth=".7"><ellipse cx="119" cy="341" rx="2.3" ry="3.4" transform="rotate(-28 119 341)"/><ellipse cx="139" cy="334" rx="2.3" ry="3.4"/><ellipse cx="160" cy="335" rx="2.3" ry="3.4" transform="rotate(16 160 335)"/></g></g></defs>
<g id="urso6-sombra" className="sombra"><ellipse cx="200" cy="381" rx="132" ry="15" fill="url(#urso6-sombra-suave)"/><ellipse cx="200" cy="379" rx="100" ry="8" fill="#3a2218" opacity=".12"/></g>
<g id="urso6-braco-esq" className="braco braco-acena"><use href="#urso6-braco-base"/></g>
<g id="urso6-braco-dir" className="braco braco-celular"><use href="#urso6-braco-base" transform="matrix(-1 0 0 1 400 0)"/></g>
<g id="urso6-corpo" className="corpo"><use href="#urso6-f-corpo" fill="url(#urso6-pelo)"/>
<ellipse cx="128" cy="270" rx="22" ry="48" fill="url(#urso6-sombra-suave)"/><ellipse cx="272" cy="270" rx="22" ry="48" fill="url(#urso6-sombra-suave)"/><ellipse cx="200" cy="350" rx="72" ry="17" fill="url(#urso6-sombra-suave)"/>
<path d="M262.0 307.0Q265.5 314.8 259.7 321.1Q260.4 329.8 252.9 334.2Q253.1 343.4 243.8 343.8Q241.3 352.4 232.4 351.3Q227.2 357.6 219.2 356.5Q212.6 361.4 204.9 358.8Q197.5 362.5 190.3 358.4Q181.8 362.9 176.3 355.0Q167.3 357.5 163.6 349.1Q155.8 348.0 152.9 340.8Q144.0 339.5 144.8 330.6Q135.8 326.4 139.2 317.1Q133.1 310.4 138.2 302.9Q135.6 294.8 141.8 289.0Q141.4 279.9 149.8 276.4Q152.2 269.1 159.7 267.5Q164.1 261.1 171.9 260.7Q176.7 252.2 185.5 256.4Q192.2 250.2 200.0 255.0Q207.7 250.6 214.5 256.4Q223.2 252.3 228.1 260.7Q236.6 259.9 240.3 267.5Q249.4 267.3 250.2 276.4Q259.3 279.4 258.2 289.0Q264.1 297.2 262.0 307.0Z" fill="#d7ab85" opacity=".55"/>
<path d="M254.0 308.0Q257.5 315.0 252.0 320.5Q253.1 328.4 246.0 332.0Q243.8 339.3 236.7 341.8Q233.3 347.9 226.4 348.1Q221.9 354.2 214.7 352.3Q208.9 357.0 202.1 354.0Q195.4 359.2 189.5 353.1Q182.5 354.9 177.4 349.8Q170.5 349.8 166.6 344.1Q157.4 344.1 156.3 335.0Q148.8 332.0 149.3 323.9Q144.3 318.7 146.2 311.6Q141.8 305.0 147.0 299.0Q146.5 291.9 151.9 287.1Q152.4 278.9 160.3 276.8Q162.5 267.7 171.8 268.8Q175.4 261.1 183.3 264.3Q188.7 258.0 195.8 262.1Q202.2 258.4 208.4 262.6Q215.6 259.9 220.7 265.5Q227.8 264.9 231.7 270.8Q240.6 270.9 242.4 279.5Q250.1 282.2 249.9 290.4Q257.3 297.9 254.0 308.0Z" fill="url(#urso6-creme)"/><ellipse cx="190" cy="300" rx="34" ry="28" fill="url(#urso6-luz)"/>
<path d="M160 264Q166 285 180 282Q184 297 200 294Q216 299 221 282Q236 285 240 264Q200 282 160 264Z" fill="#fff0de"/>
<g fill="none" stroke="#dcb794" strokeWidth="2" strokeLinecap="round" opacity=".7"><path d="M174 311q6 6 13 2M213 313q7 4 13-2M192 327q8 6 16 0M168 333q5 5 11 3M221 336q6 2 11-3"/></g>
<ellipse cx="200" cy="260" rx="78" ry="25" fill="url(#urso6-sombra-suave)"/></g>
<g id="urso6-pata-esq" className="pata pata-esq"><use href="#urso6-pata-base"/></g>
<g id="urso6-pata-dir" className="pata pata-dir"><use href="#urso6-pata-base" transform="matrix(-1 0 0 1 400 0)"/></g>
<g id="urso6-cabeca" className="cabeca">
<g id="urso6-orelha-esq" className="orelha orelha-e"><use href="#urso6-orelha-base"/></g>
<g id="urso6-orelha-dir" className="orelha orelha-d"><use href="#urso6-orelha-base" transform="matrix(-1 0 0 1 400 0)"/></g>
<path id="urso6-boch" d="M108.0 136.0Q101.2 140.3 104.3 147.8Q96.0 150.5 97.3 159.1Q90.6 160.7 88.5 167.2Q84.0 173.2 89.8 178.0Q83.7 183.8 89.5 190.0Q93.3 197.8 101.7 195.5Q106.4 202.2 113.5 198.1Q119.6 202.8 125.9 198.4Q131.7 198.3 132.9 192.6Q136.3 184.8 129.1 180.4Q130.4 172.3 124.0 167.2Q126.1 158.2 117.9 153.8Q118.3 141.9 108.0 136.0Z" fill="#ac764e"/><use href="#urso6-boch" transform="matrix(-1 0 0 1 400 0)"/>
<path d="M306.0 135.0Q308.5 142.3 304.7 149.1Q306.4 157.0 300.8 162.8Q300.0 170.5 294.4 175.9Q292.9 183.9 285.8 187.9Q282.6 195.6 275.0 198.6Q270.5 205.8 262.3 207.8Q256.6 214.1 248.1 215.2Q241.7 221.4 232.8 220.6Q225.5 226.1 216.6 223.9Q208.5 227.4 200.0 225.0Q191.5 227.8 183.4 223.9Q174.9 224.4 167.2 220.6Q158.4 221.2 151.9 215.2Q143.2 214.5 137.7 207.8Q129.0 206.5 125.0 198.6Q117.0 195.9 114.2 187.9Q107.8 183.4 105.6 175.9Q99.8 170.6 99.2 162.8Q94.0 156.9 95.3 149.1Q92.6 142.2 94.0 135.0Q91.7 127.7 95.3 120.9Q95.0 113.4 99.2 107.2Q100.3 99.7 105.6 94.1Q108.1 86.9 114.2 82.1Q117.1 74.2 125.0 71.4Q130.0 64.9 137.7 62.2Q143.6 56.2 151.9 54.8Q158.6 49.4 167.2 49.4Q174.6 44.0 183.4 46.1Q191.6 43.4 200.0 45.0Q208.5 42.6 216.6 46.1Q225.3 44.7 232.8 49.4Q241.7 48.5 248.1 54.8Q256.9 55.2 262.3 62.2Q270.9 63.7 275.0 71.4Q282.2 74.9 285.8 82.1Q292.4 86.4 294.4 94.1Q300.1 99.4 300.8 107.2Q306.5 113.0 304.7 120.9Q309.3 127.6 306.0 135.0Z" fill="url(#urso6-pelo)"/>
<ellipse cx="167" cy="83" rx="56" ry="32" fill="url(#urso6-luz)"/>
<path d="M172 53C172 43 180 37 190 39C188 28 202 19 214 25C210 29 209 33 211 37C219 30 232 34 232 44C228 42 224 44 223 47C229 48 232 52 232 55Q202 40 172 53Z" fill="#c8936a"/>
<path d="M183 44q3-4 7-3M198 37q1-7 10-10M216 41q6-4 11 0" fill="none" stroke="#e8b88c" strokeWidth="2.2" strokeLinecap="round"/>
<ellipse className="bochecha" cx="125" cy="168" rx="27" ry="17" fill="url(#urso6-rosa)"/><ellipse className="bochecha" cx="275" cy="168" rx="27" ry="17" fill="url(#urso6-rosa)"/>
<path className="sobr" d="M142 94Q156 83 171 92M229 92Q244 83 258 94" fill="none" stroke="#754529" strokeWidth="5" strokeLinecap="round"/>
<g id="urso6-olho-esq" className="olho olho-e">
<ellipse cx="158" cy="131" rx="27" ry="31" fill="#8a5637" opacity=".35"/>
<ellipse cx="158" cy="130" rx="23" ry="27" fill="url(#urso6-branco)"/>
<g id="urso6-pupila-esq" className="pupila pupila-esq">
<ellipse cx="158" cy="134" rx="16.5" ry="19.5" fill="url(#urso6-iris)"/>
<ellipse cx="158" cy="133" rx="8.5" ry="11" fill="#1c0e08"/>
<path d="M147 143Q158 153 169 143Q158 148 147 143Z" fill="#f0b47e" opacity=".75"/>
<ellipse cx="164" cy="125" rx="6.5" ry="7.5" fill="#fff"/><circle cx="151" cy="142" r="3" fill="#fff"/><circle cx="167" cy="138" r="1.4" fill="#fff"/>
</g>
<path d="M135 126Q139 103 158 103Q177 103 181 126" fill="none" stroke="#4a2a1b" strokeWidth="3.5" strokeLinecap="round"/>
<g clipPath="url(#urso6-clip-olho-esq)"><g id="urso6-palpebra-esq" className="palpebra palpebra-esq" transform="translate(0 -70)">
<path d="M130 96H186V154Q158 167 130 154Z" fill="#c08b62"/>
<path d="M135 152Q158 165 181 152" fill="none" stroke="#3a2218" strokeWidth="4" strokeLinecap="round"/>
</g></g></g>
<g id="urso6-olho-dir" className="olho olho-d">
<ellipse cx="242" cy="131" rx="27" ry="31" fill="#8a5637" opacity=".35"/>
<ellipse cx="242" cy="130" rx="23" ry="27" fill="url(#urso6-branco)"/>
<g id="urso6-pupila-dir" className="pupila pupila-dir">
<ellipse cx="242" cy="134" rx="16.5" ry="19.5" fill="url(#urso6-iris)"/>
<ellipse cx="242" cy="133" rx="8.5" ry="11" fill="#1c0e08"/>
<path d="M231 143Q242 153 253 143Q242 148 231 143Z" fill="#f0b47e" opacity=".75"/>
<ellipse cx="248" cy="125" rx="6.5" ry="7.5" fill="#fff"/><circle cx="235" cy="142" r="3" fill="#fff"/><circle cx="251" cy="138" r="1.4" fill="#fff"/>
</g>
<path d="M219 126Q223 103 242 103Q261 103 265 126" fill="none" stroke="#4a2a1b" strokeWidth="3.5" strokeLinecap="round"/>
<g clipPath="url(#urso6-clip-olho-dir)"><g id="urso6-palpebra-dir" className="palpebra palpebra-dir" transform="translate(0 -70)">
<path d="M214 96H270V154Q242 167 214 154Z" fill="#c08b62"/>
<path d="M219 152Q242 165 265 152" fill="none" stroke="#3a2218" strokeWidth="4" strokeLinecap="round"/>
</g></g></g>
<g id="urso6-focinho" className="focinho"><ellipse cx="200" cy="183" rx="56" ry="42" fill="url(#urso6-sombra-suave)"/><path d="M249.0 180.0Q250.2 184.7 247.6 188.9Q247.2 193.8 243.7 197.3Q243.1 202.0 238.5 203.5Q236.9 208.4 231.8 208.9Q229.2 213.4 223.9 213.2Q220.4 217.1 215.1 216.1Q210.9 219.5 205.8 217.7Q201.0 220.3 196.2 217.9Q191.2 219.0 186.7 216.6Q181.6 217.3 177.8 213.9Q172.8 213.6 169.7 209.8Q165.3 208.4 162.7 204.7Q158.9 202.6 157.2 198.6Q153.4 195.3 152.8 190.3Q150.2 186.3 151.0 181.5Q149.1 176.8 151.9 172.6Q151.1 167.3 155.5 164.1Q156.3 159.6 160.4 157.7Q161.7 152.8 166.7 152.1Q169.1 147.4 174.4 147.6Q177.7 143.3 183.0 144.3Q187.3 141.5 192.3 142.5Q197.0 140.5 201.9 142.0Q206.9 140.8 211.4 143.0Q216.4 142.6 220.5 145.5Q225.4 145.8 228.8 149.3Q233.7 149.8 236.0 154.2Q240.8 155.3 241.8 160.1Q246.5 162.8 246.6 168.3Q249.9 173.7 249.0 180.0Z" fill="url(#urso6-creme)"/>
<g fill="#b98a66" opacity=".6"><circle cx="170" cy="178" r="1.3"/><circle cx="165" cy="186" r="1.3"/><circle cx="173" cy="188" r="1.1"/><circle cx="230" cy="178" r="1.3"/><circle cx="235" cy="186" r="1.3"/><circle cx="227" cy="188" r="1.1"/></g>
<path d="M181 161C182 149 218 149 219 161C219 169 207 176 200 176S181 169 181 161Z" fill="url(#urso6-nariz)"/>
<ellipse cx="193" cy="157" rx="7" ry="3.5" fill="#fff" opacity=".6"/><circle cx="208" cy="156" r="1.8" fill="#fff" opacity=".5"/>
<path d="M188 168q4 2 6 0M206 168q4 2 6 0" fill="none" stroke="#140905" strokeWidth="2" strokeLinecap="round"/></g>
<g id="urso6-boca" className="boca">
<path className="boca-sorriso" d="M200 176V186M178 185Q181 199 191 198Q199 197 200 186Q201 197 209 198Q219 199 222 185" fill="none" stroke="#3a2218" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round"/></g>

    
        <path className="olho-fechado" d="M138 134 Q158 112 178 134" stroke="#3a2218" strokeWidth="7" fill="none" strokeLinecap="round" />
        <path className="olho-fechado" d="M222 134 Q242 112 262 134" stroke="#3a2218" strokeWidth="7" fill="none" strokeLinecap="round" />
        <path className="olho-sono" d="M140 126 Q158 144 176 126" stroke="#3a2218" strokeWidth="7" fill="none" strokeLinecap="round" />
        <path className="olho-sono" d="M224 126 Q242 144 260 126" stroke="#3a2218" strokeWidth="7" fill="none" strokeLinecap="round" />
        <path className="olho-tonto" d="M146 118 L170 142 M170 118 L146 142" stroke="#3a2218" strokeWidth="7" fill="none" strokeLinecap="round" />
        <path className="olho-tonto" d="M230 118 L254 142 M254 118 L230 142" stroke="#3a2218" strokeWidth="7" fill="none" strokeLinecap="round" />
        <g className="boca-aberta">
          <path d="M182 192 Q200 216 218 192 Q200 202 182 192 Z" fill="#8a2f35" />
          <ellipse cx="200" cy="205" rx="10" ry="4.5" fill="#ff8fa3" />
        </g>
        <path className="boca-triste" d="M184 206 Q200 192 216 206" stroke="#3a2218" strokeWidth="6" fill="none" strokeLinecap="round" />
        <ellipse className="boca-o" cx="200" cy="198" rx="8" ry="11" fill="#8a2f35" />
        <path className="boca-reta" d="M184 198 Q200 193 216 200" stroke="#3a2218" strokeWidth="6" fill="none" strokeLinecap="round" />
        <g id="urso6-fone" className="fone" >
      <defs>
        <linearGradient id="urso6-fone-concha" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#4a4a58"/><stop offset=".5" stopColor="#2b2b33"/><stop offset="1" stopColor="#17171d"/></linearGradient>
        <radialGradient id="urso6-fone-almofada" cx=".5" cy=".45" r=".65"><stop offset="0" stopColor="#ffd08a"/><stop offset=".6" stopColor="#ffb347"/><stop offset="1" stopColor="#f08a1d"/></radialGradient>
        <linearGradient id="urso6-fone-arco" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#3a3a46"/><stop offset=".5" stopColor="#55556a"/><stop offset="1" stopColor="#3a3a46"/></linearGradient>
      </defs>
      <path d="M117 66Q200 -44 283 66" fill="none" stroke="url(#urso6-fone-arco)" strokeWidth="17" strokeLinecap="round"/>
      <path d="M132 38Q200 -30 268 38" fill="none" stroke="#ffb347" strokeWidth="5" strokeLinecap="round" opacity=".85"/>
      <path d="M117 66Q200 -44 283 66" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity=".18" transform="translate(0 -5)"/>
      <rect x="88" y="30" width="58" height="72" rx="24" fill="url(#urso6-fone-concha)" stroke="#101016" strokeWidth="2"/>
      <rect x="254" y="30" width="58" height="72" rx="24" fill="url(#urso6-fone-concha)" stroke="#101016" strokeWidth="2"/>
      <rect x="99" y="41" width="36" height="50" rx="17" fill="url(#urso6-fone-almofada)"/>
      <rect x="265" y="41" width="36" height="50" rx="17" fill="url(#urso6-fone-almofada)"/>
      <ellipse cx="117" cy="66" rx="9" ry="14" fill="#e87f14" opacity=".55"/>
      <ellipse cx="283" cy="66" rx="9" ry="14" fill="#e87f14" opacity=".55"/>
      <ellipse cx="108" cy="50" rx="5" ry="9" fill="#fff" opacity=".5" transform="rotate(-14 108 50)"/>
      <ellipse cx="274" cy="50" rx="5" ry="9" fill="#fff" opacity=".5" transform="rotate(-14 274 50)"/>
      <circle cx="117" cy="66" r="4" fill="#fff" opacity=".9"/>
      <circle cx="283" cy="66" r="4" fill="#fff" opacity=".9"/>
    </g>
    <g id="urso6-oculos" className="oculos-acessorio" >
      <circle cx="158" cy="130" r="34" fill="rgba(255,255,255,.08)" stroke="#2b2b33" strokeWidth="6"/>
      <circle cx="242" cy="130" r="34" fill="rgba(255,255,255,.08)" stroke="#2b2b33" strokeWidth="6"/>
      <path d="M192 126Q200 118 208 126" fill="none" stroke="#2b2b33" strokeWidth="6" strokeLinecap="round"/>
      <path d="M124 122L96 104M276 122L304 104" stroke="#2b2b33" strokeWidth="6" strokeLinecap="round"/>
    </g>
</g>
<g id="urso6-cachecol" className="cachecol"><ellipse cx="200" cy="260" rx="82" ry="17" fill="url(#urso6-sombra-suave)"/><use href="#urso6-f-cachecol" fill="url(#urso6-mel)"/>
<path d="M132 207Q200 253 268 207Q250 248 200 248T132 207Z" fill="#9a5512" opacity=".3"/>
<path d="M123 232Q200 278 277 232" fill="none" stroke="#c4761f" strokeWidth="5" strokeLinecap="round" opacity=".55"/>
<path d="M125 227Q200 272 275 227" fill="none" stroke="#ffe3a1" strokeWidth="2.5" strokeLinecap="round" opacity=".8"/></g>
<g id="urso6-no-cachecol" className="cachecol-pontas">
<g id="urso6-franja-1" className="franja franja-1" style={{ transformOrigin: '237px 310px' }}><path d="M226 310l-3 11M231 314l-2 12M237 317v12M243 315l2 12M249 311l3 11" stroke="#e8781f" strokeWidth="2.8" strokeLinecap="round" fill="none"/></g>
<g id="urso6-franja-2" className="franja franja-2" style={{ transformOrigin: '283px 292px' }}><path d="M273 299l5 11M279 297l6 11M285 293l7 10M291 288l8 8" stroke="#e8781f" strokeWidth="2.8" strokeLinecap="round" fill="none"/></g>
<path d="M234 254Q226 287 222 309Q237 322 252 310Q252 282 252 254ZM248 253Q263 277 272 298Q288 297 294 285Q279 262 264 244Z" fill="url(#urso6-laranja)"/>
<path d="M243 264q-6 22-7 43M257 263q11 14 21 29" fill="none" stroke="#a84d10" strokeWidth="3" strokeLinecap="round" opacity=".45"/>
<path d="M224 302q13 9 27 1M269 291q11 0 20-9" fill="none" stroke="#ffd27a" strokeWidth="3" strokeLinecap="round"/>
<ellipse cx="249" cy="266" rx="22" ry="9" fill="url(#urso6-sombra-suave)"/>
<ellipse cx="247" cy="250" rx="21" ry="18" transform="rotate(-18 247 250)" fill="url(#urso6-laranja)"/>
<path d="M233 246Q243 235 259 240" fill="none" stroke="#ffd27a" strokeWidth="3.5" strokeLinecap="round"/>
<path d="M238 263Q247 252 263 249M242 239q-6 12 0 27" fill="none" stroke="#a84d10" strokeWidth="2.4" strokeLinecap="round" opacity=".6"/>
</g>

      <path id="urso6-lagrima" className="lagrima" d="M248 150Q258 168 248 176Q238 168 248 150Z" fill="#7ec8ff"/>
  <text id="urso6-zzz" className="zzz-solo" x="300" y="70" fontSize="30" fontWeight="bold" fill="#cfe8ff" fontFamily="sans-serif">z z z</text>

  
      <text className="sinal sinal-confuso" x="338" y="96" fill="#ffd166" fontSize="36" fontWeight="800">?</text>
      <text className="sinal sinal-surpreso" x="340" y="96" fill="#ff8fa3" fontSize="36" fontWeight="800">!</text>
      <text className="zzz" x="332" y="104" fill="#9fd8ff" fontSize="20" fontWeight="800">z</text>
      <text className="zzz zzz-2" x="350" y="82" fill="#9fd8ff" fontSize="25" fontWeight="800">z</text>
      <text className="zzz zzz-3" x="368" y="56" fill="#9fd8ff" fontSize="31" fontWeight="800">z</text>
      <g id="urso6-notas" pointerEvents="none">
    <text className="nota n1" x="316" y="70" fontSize="26" fill="#ffb347" fontFamily="sans-serif">♪</text>
    <text className="nota n2" x="46" y="80" fontSize="20" fill="#ffb347" fontFamily="sans-serif">♫</text>
  </g>
      {mesversario && <ChapeuAniversario />}
    </svg>
  );
}
