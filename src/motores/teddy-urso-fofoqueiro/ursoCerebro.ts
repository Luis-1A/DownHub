// ---------------------------------------------------------------------------
// Cérebro do urso do DownHub: falas, humor, memória local e sugestões.
//
// Módulo puro e testável: nenhuma dependência, nenhum acesso a DOM além do
// armazenamento local opcional (injetável nos testes). O visual do urso não
// mora aqui — este arquivo só decide O QUE ele fala e com QUAL humor.
//
// A memória guarda apenas contagens e as últimas falas, no aparelho da
// pessoa. Nada de link, título, nome ou qualquer dado pessoal.
// ---------------------------------------------------------------------------

/** Períodos do dia para a saudação. */
export type Periodo = 'manha' | 'tarde' | 'noite' | 'madrugada';

/** Plataformas que o urso reconhece pelo link colado. */
export type Plataforma =
  | 'tiktok'
  | 'instagram'
  | 'kwai'
  | 'telegram'
  | 'pinterest'
  | 'facebook'
  | 'soundcloud'
  | 'threads'
  | 'bluesky'
  | 'streamable'
  | 'archive'
  | 'wikimedia'
  | 'x'
  | 'youtube-pausado'
  | 'desconhecida';

/** Tipos de mídia de um download que deu certo. */
export type TipoSucesso = 'video' | 'foto' | 'audio' | 'carrossel';

/** Tipos de erro que o urso sabe explicar sem assustar ninguém. */
export type TipoErro = 'linkInvalido' | 'naoEntregou' | 'privado';

/**
 * Humores que o mascote já sabe mostrar no App (data-humor).
 * 'cocegas' e 'tonto' são reações ao toque no urso, por isso não aparecem
 * no mapa de contextos abaixo — ficam reservados para a interação direta.
 */
export type HumorUrso =
  | 'normal'
  | 'feliz'
  | 'festa'
  | 'cocegas'
  | 'pensando'
  | 'atento'
  | 'surpreso'
  | 'confuso'
  | 'triste'
  | 'sono'
  | 'tonto';

/**
 * Contexto de uma fala, como chave de texto simples: fácil de guardar na
 * memória local e de passar para escolherFala()/humorDoContexto().
 */
export type ContextoFala =
  | `saudacao:${Periodo}`
  | 'colouLink'
  | `plataformaDetectada:${Plataforma}`
  | 'procurando'
  | `sucesso:${TipoSucesso}`
  | `erro:${TipoErro}`
  | 'baixando'
  | 'favorito'
  | 'historico'
  | 'sugestao';

/** Todos os contextos, na ordem em que o banco de falas os apresenta. */
export const CONTEXTOS_FALA: readonly ContextoFala[] = [
  'saudacao:manha',
  'saudacao:tarde',
  'saudacao:noite',
  'saudacao:madrugada',
  'colouLink',
  'plataformaDetectada:tiktok',
  'plataformaDetectada:instagram',
  'plataformaDetectada:kwai',
  'plataformaDetectada:telegram',
  'plataformaDetectada:pinterest',
  'plataformaDetectada:facebook',
  'plataformaDetectada:soundcloud',
  'plataformaDetectada:threads',
  'plataformaDetectada:bluesky',
  'plataformaDetectada:streamable',
  'plataformaDetectada:archive',
  'plataformaDetectada:wikimedia',
  'plataformaDetectada:x',
  'plataformaDetectada:youtube-pausado',
  'plataformaDetectada:desconhecida',
  'procurando',
  'sucesso:video',
  'sucesso:foto',
  'sucesso:audio',
  'sucesso:carrossel',
  'erro:linkInvalido',
  'erro:naoEntregou',
  'erro:privado',
  'baixando',
  'favorito',
  'historico',
  'sugestao',
];

/**
 * Banco de falas do urso, em pt-BR e tom fofo. Cada contexto tem pelo menos
 * cinco variações para o balão não ficar repetitivo; escolherFala() ainda
 * evita repetir a última fala do mesmo contexto.
 */
export const FALAS_POR_CONTEXTO: Record<ContextoFala, readonly string[]> = {
  'saudacao:manha': [
    'Bom dia! ☀️ Cola um link aqui que eu baixo pra você 👇',
    'Bom diaaa! Acordei, tomei meu mel e já tô pronto 🍯 Cola o link aí!',
    'Oi, oi! Manhã boa pra baixar vídeo, hein? Manda o link 🐻',
    'Bom dia! Patinhas aquecidas e focinho farejando link novo 👃✨',
    'E aí! Dormiu bem? Eu sim. Agora cola um link pra gente começar 💚',
    'Bom dia! Óculos postos, olhar atento: cadê o link de hoje? 🤓',
  ],
  'saudacao:tarde': [
    'Boa tarde! 🎧 Cola um link aqui que eu baixo pra você 👇',
    'Boa tardeee! Fone no ouvido e patinha no botão de baixar 🐾',
    'Oi! Tarde perfeita pra salvar aquele vídeo. Manda o link 🐻',
    'Boa tarde! Já farejei o ar… só falta o seu link 👃✨',
    'E aí! Bora baixar alguma coisa boa essa tarde? Cola aí 💚',
    'Boa tarde! Tô de fone, mas ouço seu link chegando de longe 🎵',
  ],
  'saudacao:noite': [
    'Boa noite! 🌙 Cola um link aqui que eu baixo pra você 👇',
    'Boa noiteee! Ainda acordado por aqui, só esperando seu link 🐻',
    'Oi! Noite boa pra guardar vídeo pra ver depois. Manda aí ✨',
    'Boa noite! Cachecol ajeitado, patinhas prontas 🧣 Cola o link!',
    'E aí! Antes de dormir, que tal baixar aquele vídeo? 💚',
    'Boa noite! As estrelas já saíram e eu também tô por aqui ⭐',
  ],
  'saudacao:madrugada': [
    'Tá tarde… mas cola o link aí que eu baixo rapidinho 🌙',
    'Shhh… acordei só pra você 🐻 Cola o link baixinho aí 👇',
    'Madrugada, hein? Eu entendo. Manda o link que eu resolvo 💤',
    'Boa madrugada! Um olhinho aberto, outro quase… mas baixo sim 😴',
    'Oi, coruja! 🦉 Cola o link que eu baixo antes do soninho voltar',
    'Tá tarde, mas urso bom não deixa ninguém na mão. Cadê o link? 💚',
  ],
  colouLink: [
    'Colou! Agora é só apertar pra baixar 👇',
    'Opa, link recebido! Patinhas a postos 🐾',
    'Isso aí! Já farejei o link, pode baixar 👃✨',
    'Colado com sucesso! Bora baixar? 🎬',
    'Recebido! Esse aí eu pego rapidinho 🐻',
    'Aê! Link na mão, agora é só confirmar 💚',
  ],
  'plataformaDetectada:tiktok': [
    'Ah, TikTok! Conheço bem esse cantinho 🎵',
    'TikTok detectado! Esse eu baixo dançando 💃',
    'Opa, veio do TikTok! Pode deixar comigo 🐻',
    'TikTok, meu queridinho! Bora baixar 🎬',
    'Farejei TikTok no ar 👃✨ Agora é só baixar!',
    'Link do TikTok? Moleza pra esse urso aqui 💚',
  ],
  'plataformaDetectada:instagram': [
    'Ah, Instagram! Conheço bem esse cantinho 📸',
    'Instagram detectado! Foto, vídeo ou carrossel, eu pego 🐻',
    'Opa, veio do Instagram! Pode deixar comigo ✨',
    'Instagram, adoro! Bora baixar isso aí 🎬',
    'Farejei Instagram no ar 👃✨ Agora é só baixar!',
    'Link do Instagram? Esse urso aqui manja 💚',
  ],
  'plataformaDetectada:kwai': [
    'Ah, Kwai! Conheço bem esse cantinho 🎬',
    'Kwai detectado! Esse eu baixo rapidinho 🐻',
    'Opa, veio do Kwai! Pode deixar comigo ✨',
    'Kwai, boa! Bora baixar esse vídeo aí 💚',
    'Farejei Kwai no ar 👃✨ Agora é só baixar!',
    'Link do Kwai? Moleza pra esse urso aqui 🐾',
  ],
  'plataformaDetectada:telegram': [
    'Ah, Telegram! Conheço bem esse cantinho ✈️',
    'Telegram detectado! Esse eu baixo rapidinho 🐻',
    'Opa, veio do Telegram! Pode deixar comigo ✨',
    'Telegram, boa! Bora baixar isso aí 💚',
    'Farejei Telegram no ar 👃✨ Agora é só baixar!',
    'Link do Telegram? Esse urso aqui manja 🐾',
  ],
  'plataformaDetectada:pinterest': [
    'Ah, Pinterest! Conheço bem esse cantinho 📌',
    'Pinterest detectado! Pin bonito a gente guarda 🐻',
    'Opa, veio do Pinterest! Pode deixar comigo ✨',
    'Pinterest, adoro! Bora baixar isso aí 💚',
    'Farejei Pinterest no ar 👃✨ Agora é só baixar!',
    'Link do Pinterest? Moleza pra esse urso aqui 🐾',
  ],
  'plataformaDetectada:facebook': [
    'Ah, Facebook! Conheço bem esse cantinho 👍',
    'Facebook detectado! Esse eu baixo rapidinho 🐻',
    'Opa, veio do Facebook! Pode deixar comigo ✨',
    'Facebook, boa! Bora baixar esse vídeo aí 💚',
    'Farejei Facebook no ar 👃✨ Agora é só baixar!',
    'Link do Facebook? Esse urso aqui manja 🐾',
  ],
  'plataformaDetectada:soundcloud': [
    'Ah, SoundCloud! Conheço bem esse cantinho 🎧',
    'SoundCloud detectado! Fone no ouvido e patinha no play 🐻',
    'Opa, veio do SoundCloud! Pode deixar comigo 🎵',
    'SoundCloud, boa! Bora baixar essa faixa aí 💚',
    'Farejei SoundCloud no ar 👃✨ Agora é só baixar!',
    'Link do SoundCloud? Esse urso aqui manja de música 🐾',
  ],
  'plataformaDetectada:threads': [
    'Ah, Threads! Conheço bem esse cantinho 🧵',
    'Threads detectado! Esse eu baixo rapidinho 🐻',
    'Opa, veio do Threads! Pode deixar comigo ✨',
    'Threads, boa! Bora baixar isso aí 💚',
    'Farejei Threads no ar 👃✨ Agora é só baixar!',
    'Link do Threads? Esse urso aqui manja 🐾',
  ],
  'plataformaDetectada:bluesky': [
    'Ah, Bluesky! Céu azul e download garantido 🦋',
    'Bluesky detectado! Esse eu baixo rapidinho 🐻',
    'Opa, veio do Bluesky! Pode deixar comigo ✨',
    'Bluesky, boa! Bora baixar isso aí 💚',
    'Farejei Bluesky no ar 👃✨ Agora é só baixar!',
    'Link do Bluesky? Moleza pra esse urso aqui 🐾',
  ],
  'plataformaDetectada:streamable': [
    'Ah, Streamable! Clip curtinho, do jeitinho que eu gosto 🎬',
    'Streamable detectado! Esse eu baixo rapidinho 🐻',
    'Opa, veio do Streamable! Pode deixar comigo ✨',
    'Streamable, boa! Bora baixar esse clip aí 💚',
    'Farejei Streamable no ar 👃✨ Agora é só baixar!',
    'Link do Streamable? Moleza pra esse urso aqui 🐾',
  ],
  'plataformaDetectada:archive': [
    'Ah, Internet Archive! Tesouro antigo a gente guarda 📚',
    'Internet Archive detectado! Esse eu baixo com carinho 🐻',
    'Opa, veio do Internet Archive! Pode deixar comigo ✨',
    'Internet Archive, boa! Bora baixar isso aí 💚',
    'Farejei Internet Archive no ar 👃✨ Agora é só baixar!',
    'Link do Internet Archive? Esse urso aqui adora um acervo 🐾',
  ],
  'plataformaDetectada:wikimedia': [
    'Ah, Wikimedia Commons! Arquivo livre, do jeitinho que eu gosto 🌍',
    'Wikimedia Commons detectado! Esse eu baixo rapidinho 🐻',
    'Opa, veio do Wikimedia Commons! Pode deixar comigo ✨',
    'Wikimedia Commons, boa! Bora baixar isso aí 💚',
    'Farejei Wikimedia Commons no ar 👃✨ Agora é só baixar!',
    'Link do Wikimedia Commons? Moleza pra esse urso aqui 🐾',
  ],
  'plataformaDetectada:x': [
    'Ah, X! Conheço bem esse cantinho 🐦',
    'X detectado! Esse eu baixo rapidinho 🐻',
    'Opa, veio do X! Pode deixar comigo ✨',
    'X, boa! Bora baixar esse vídeo aí 💚',
    'Farejei X no ar 👃✨ Agora é só baixar!',
    'Link do X? Moleza pra esse urso aqui 🐾',
  ],
  'plataformaDetectada:youtube-pausado': [
    'Oi, sou eu, o urso do DownHub! 🐻 O YouTube tá pausado por aqui no momento — ele tá bloqueando os downloads. Cola um link do TikTok ou do Instagram que eu baixo pra você! 💚',
    'Hmm, YouTube… esse tá pausado por aqui, ele anda bloqueando a gente 😢 Que tal um link do TikTok ou do Instagram?',
    'Esse é do YouTube, e ele tá pausado no DownHub por enquanto 🐻 Manda um do TikTok ou do Kwai que eu pego na hora!',
    'Queria muito, mas o YouTube tá bloqueando os downloads por aqui 😔 Cola um link do Instagram que eu baixo com o maior carinho 💚',
    'YouTube pausado por aqui, infelizmente 🐻 TikTok, Instagram e Kwai seguem firmes — manda um desses!',
  ],
  'plataformaDetectada:desconhecida': [
    'Hmm, esse cantinho eu não conheço… mas tento baixar mesmo assim! 🐻',
    'Link misterioso! Farejei e não reconheci, mas bora tentar 👃✨',
    'Esse site é novo pra mim, mas urso curioso não desiste 💪',
    'Não sei de onde veio, mas se tiver vídeo ou foto, eu tento pegar! 💚',
    'Opa, link diferente! Deixa eu farejar melhor quando você baixar 🐾',
  ],
  procurando: [
    'Procurando… 🔍',
    'Farejando seu vídeo… 👃✨',
    'Um segundinho, tô fuçando aqui 🐻',
    'Procurando com as patinhas… 🐾',
    'Quase lá, tô farejando o arquivo certo 🔍',
    'Deixa comigo, tô procurando… 💚',
  ],
  'sucesso:video': [
    'Vídeo na mão! Pode baixar 🎉',
    'Achei! Vídeo prontinho pra você 🎬💚',
    'Consegui! Esse vídeo é seu agora 🐻✨',
    'Pronto, prontinho! Pode baixar e assistir 🎉',
    'Farejei, achei, entreguei! Vídeo na mão 🎬',
    'Uhuuul! Vídeo encontrado e prontinho pra baixar 🥳',
  ],
  'sucesso:foto': [
    'Foto na mão! Pode baixar 📸',
    'Achei! Foto linda, prontinha pra você 🖼️💚',
    'Consegui! Essa foto é sua agora 🐻✨',
    'Pronto, prontinho! Pode baixar a foto 🎉',
    'Farejei, achei, entreguei! Foto na mão 📸',
    'Uhuuul! Foto encontrada e prontinha pra baixar 🥳',
  ],
  'sucesso:audio': [
    'Áudio na mão! Pode baixar 🎧',
    'Achei! Só o som, do jeitinho que você pediu 🎵💚',
    'Consegui! Esse áudio é seu agora 🐻✨',
    'Pronto, prontinho! Pode baixar e ouvir 🎉',
    'Farejei, achei, entreguei! Áudio na mão 🎧',
    'Uhuuul! Áudio encontrado e prontinho pra baixar 🥳',
  ],
  'sucesso:carrossel': [
    'Carrossel na mão! Pode baixar 🎠',
    'Achei tudinho! Carrossel completo pra você 🖼️💚',
    'Consegui! Todas as fotinhas do carrossel 🐻✨',
    'Pronto, prontinho! Pode baixar o carrossel 🎉',
    'Farejei, achei, entreguei! Carrossel na mão 🎠',
    'Uhuuul! Carrossel encontrado e prontinho pra baixar 🥳',
  ],
  'erro:linkInvalido': [
    'Hmm… isso não parece um link 🤔 Confere e cola de novo?',
    'Farejei e não achei link aí 👃 Cola o endereço completinho?',
    'Ops, esse texto não vira download 😅 Manda o link de verdade?',
    'Cadê o link? Não achei aqui 🐻 Cola de novo pra mim?',
    'Hmm, link estranho… copia de novo lá do app e cola aqui 💚',
  ],
  'erro:naoEntregou': [
    'Ops… a plataforma não entregou dessa vez 😢 Tenta de novo?',
    'Farejei tudo e não veio nada 😔 Cola o link de novo pra mim?',
    'Poxa, não consegui pegar esse 😢 Às vezes tentar de novo resolve!',
    'Esse escapou das minhas patinhas 🐾 Tenta outra vez?',
    'Não entregaram pra mim dessa vez 😔 Que tal colar o link de novo?',
  ],
  'erro:privado': [
    'Hmm, esse perfil é privado… não consigo ver o que tem lá 🔒',
    'Tá trancadinho! Conta privada eu não consigo farejar 😢',
    'Ops, conteúdo privado 🔒 Se tiver um link público, eu baixo!',
    'Esse aí tá escondido atrás de conta privada 🐻 Não consigo pegar, desculpa!',
    'Farejei uma portinha trancada 🔒 Perfil privado não entrega pra mim 😔',
  ],
  baixando: [
    'Baixando! 🎉',
    'Segura aí, tá baixando… 🐾',
    'Baixando com carinho, já já chega 💚',
    'Patinhas trabalhando: baixando! 🐻',
    'Tá vindo, tá vindo… baixando! ✨',
    'Baixando rapidinho pra você 🎬',
  ],
  favorito: [
    'Favoritado! ⭐',
    'Guardadinho nos favoritos, com carinho 💚',
    'Estrelinha posta! Esse fica salvo ⭐🐻',
    'Pronto, favoritei pra você não perder ✨',
    'Salvo nos favoritos! Bom gosto, hein? ⭐',
  ],
  historico: [
    'Vamos ver o que você já baixou… 🐻',
    'Abrindo seu histórico, só um segundinho 📜',
    'Aqui estão suas baixadas recentes ✨',
    'Farejando seu histórico… 👃',
    'Suas últimas baixadas, prontinhas pra rever 💚',
  ],
  sugestao: [
    'Psst… tenho uma dica pra você 👀',
    'Posso te contar um segredinho do DownHub? 🐻',
    'Olha só essa dica que preparei pra você ✨',
    'Farejei uma ideia boa pra você 👃💚',
    'Um conselho de urso amigo, rapidinho… 🍯',
  ],
};

/** Humor que combina com cada contexto de fala. */
export const HUMOR_POR_CONTEXTO: Record<ContextoFala, HumorUrso> = {
  'saudacao:manha': 'feliz',
  'saudacao:tarde': 'feliz',
  'saudacao:noite': 'normal',
  'saudacao:madrugada': 'sono',
  colouLink: 'atento',
  'plataformaDetectada:tiktok': 'feliz',
  'plataformaDetectada:instagram': 'feliz',
  'plataformaDetectada:kwai': 'feliz',
  'plataformaDetectada:telegram': 'feliz',
  'plataformaDetectada:pinterest': 'feliz',
  'plataformaDetectada:facebook': 'feliz',
  'plataformaDetectada:soundcloud': 'feliz',
  'plataformaDetectada:threads': 'feliz',
  'plataformaDetectada:bluesky': 'feliz',
  'plataformaDetectada:streamable': 'feliz',
  'plataformaDetectada:archive': 'feliz',
  'plataformaDetectada:wikimedia': 'feliz',
  'plataformaDetectada:x': 'feliz',
  'plataformaDetectada:youtube-pausado': 'triste',
  'plataformaDetectada:desconhecida': 'atento',
  procurando: 'pensando',
  'sucesso:video': 'festa',
  'sucesso:foto': 'festa',
  'sucesso:audio': 'festa',
  'sucesso:carrossel': 'festa',
  'erro:linkInvalido': 'confuso',
  'erro:naoEntregou': 'triste',
  'erro:privado': 'triste',
  baixando: 'festa',
  favorito: 'feliz',
  historico: 'atento',
  sugestao: 'atento',
};

/** Humor do urso para um contexto de fala. */
export function humorDoContexto(contexto: ContextoFala): HumorUrso {
  return HUMOR_POR_CONTEXTO[contexto] ?? 'normal';
}

/**
 * Período do dia a partir da hora local (0–23):
 * 05h–11h manhã, 12h–17h tarde, 18h–22h noite, 23h–04h madrugada.
 */
export function periodoDaHora(hora: number): Periodo {
  const h = ((Math.floor(hora) % 24) + 24) % 24;
  if (h >= 5 && h < 12) return 'manha';
  if (h >= 12 && h < 18) return 'tarde';
  if (h >= 18 && h < 23) return 'noite';
  return 'madrugada';
}

/** Período do dia de uma data (por padrão, agora). */
export function periodoDoDia(data: Date = new Date()): Periodo {
  return periodoDaHora(data.getHours());
}

// ---------------------------------------------------------------------------
// Escolha de fala com anti-repetição
// ---------------------------------------------------------------------------

/**
 * Histórico recente aceito por escolherFala():
 * - um mapa contexto → última fala daquele contexto (o formato guardado na
 *   memória local, em memoria.ultimasFalas), ou
 * - uma lista de falas recentes, da mais antiga para a mais nova.
 */
export type HistoricoRecente =
  | Readonly<Partial<Record<ContextoFala, string>>>
  | readonly string[]
  | null
  | undefined;

/** Fonte de aleatoriedade: devolve um número em [0, 1), como Math.random. */
export type Rng = () => number;

function falasRecentesDoContexto(
  banco: readonly string[],
  contexto: ContextoFala,
  historicoRecente: HistoricoRecente,
): string[] {
  if (!historicoRecente) return [];
  if (Array.isArray(historicoRecente)) {
    // Da mais nova para a mais antiga, só as que pertencem a este contexto.
    const recentes: string[] = [];
    for (let i = historicoRecente.length - 1; i >= 0 && recentes.length < 2; i--) {
      const fala = historicoRecente[i];
      if (typeof fala === 'string' && banco.includes(fala) && !recentes.includes(fala)) {
        recentes.push(fala);
      }
    }
    return recentes;
  }
  const ultima = (historicoRecente as Partial<Record<ContextoFala, string>>)[contexto];
  return typeof ultima === 'string' && banco.includes(ultima) ? [ultima] : [];
}

/**
 * Escolhe uma fala do contexto sem repetir a última fala dele (se houver
 * alternativa). Com histórico em lista, também evita a penúltima do mesmo
 * contexto quando sobra opção. Função pura: o rng pode ser injetado nos
 * testes para um resultado determinístico.
 */
export function escolherFala(
  contexto: ContextoFala,
  historicoRecente?: HistoricoRecente,
  rng: Rng = Math.random,
): string {
  const banco = FALAS_POR_CONTEXTO[contexto];
  if (!banco || banco.length === 0) return '';
  if (banco.length === 1) return banco[0];

  const recentes = falasRecentesDoContexto(banco, contexto, historicoRecente);
  let candidatas = banco.filter((fala) => !recentes.includes(fala));
  if (candidatas.length === 0) {
    // Banco pequeno demais para evitar todas as recentes: pelo menos a
    // última fala do contexto fica de fora.
    candidatas = banco.filter((fala) => fala !== recentes[0]);
  }
  if (candidatas.length === 0) candidatas = [...banco];

  const sorteio = rng();
  const indice = Math.min(
    candidatas.length - 1,
    Math.max(0, Math.floor((Number.isFinite(sorteio) ? sorteio : 0) * candidatas.length)),
  );
  return candidatas[indice];
}

/** Atalho: fala de saudação para o período. */
export function falaSaudacao(
  periodo: Periodo,
  historicoRecente?: HistoricoRecente,
  rng?: Rng,
): string {
  return escolherFala(`saudacao:${periodo}`, historicoRecente, rng);
}

/** Atalho: fala de plataforma detectada. */
export function falaPlataformaDetectada(
  plataforma: Plataforma,
  historicoRecente?: HistoricoRecente,
  rng?: Rng,
): string {
  return escolherFala(`plataformaDetectada:${plataforma}`, historicoRecente, rng);
}

/** Atalho: fala de sucesso pelo tipo de mídia. */
export function falaSucesso(
  tipo: TipoSucesso,
  historicoRecente?: HistoricoRecente,
  rng?: Rng,
): string {
  return escolherFala(`sucesso:${tipo}`, historicoRecente, rng);
}

/** Atalho: fala de erro pelo tipo do problema. */
export function falaErro(
  tipo: TipoErro,
  historicoRecente?: HistoricoRecente,
  rng?: Rng,
): string {
  return escolherFala(`erro:${tipo}`, historicoRecente, rng);
}

// ---------------------------------------------------------------------------
// Memória local do urso (só contagens e últimas falas, sem dado pessoal)
// ---------------------------------------------------------------------------

/** Chave da memória do urso no armazenamento local do navegador. */
export const CHAVE_MEMORIA_URSO = 'downhub:urso-memoria';

/** Formatos de download que o DownHub oferece. */
export type FormatoDownload = 'mp4' | 'mp3';

export interface ContagemFormatos {
  mp4: number;
  mp3: number;
}

export interface MemoriaUrso {
  versao: 1;
  /** Última fala mostrada em cada contexto (para a anti-repetição). */
  ultimasFalas: Partial<Record<ContextoFala, string>>;
  /** Downloads concluídos por plataforma. */
  downloadsPorPlataforma: Partial<Record<Plataforma, number>>;
  /** Downloads concluídos por plataforma e formato (mp4 x só o som). */
  formatosPorPlataforma: Partial<Record<Plataforma, ContagemFormatos>>;
  totalDownloads: number;
  totalFavoritos: number;
  /** Sucessos seguidos sem erro no meio (zera quando algo falha). */
  sequenciaSucessos: number;
  /** Último uso em milissegundos desde a época, ou null se nunca usou. */
  ultimoUso: number | null;
  ultimoDownload: number | null;
}

/** Memória novinha, como na primeira visita. */
export function memoriaVazia(): MemoriaUrso {
  return {
    versao: 1,
    ultimasFalas: {},
    downloadsPorPlataforma: {},
    formatosPorPlataforma: {},
    totalDownloads: 0,
    totalFavoritos: 0,
    sequenciaSucessos: 0,
    ultimoUso: null,
    ultimoDownload: null,
  };
}

const PLATAFORMAS: readonly Plataforma[] = [
  'tiktok',
  'instagram',
  'kwai',
  'telegram',
  'pinterest',
  'facebook',
  'soundcloud',
  'threads',
  'bluesky',
  'streamable',
  'archive',
  'wikimedia',
  'x',
  'youtube-pausado',
  'desconhecida',
];

function contagemSegura(valor: unknown): number {
  if (typeof valor !== 'number' || !Number.isFinite(valor) || valor <= 0) return 0;
  return Math.floor(valor);
}

function instanteSeguro(valor: unknown): number | null {
  if (typeof valor !== 'number' || !Number.isFinite(valor) || valor <= 0) return null;
  return Math.floor(valor);
}

function ehObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

/**
 * Transforma qualquer valor (inclusive lixo de uma memória corrompida ou de
 * uma versão antiga) numa MemoriaUrso válida. Nunca lança erro: o que não
 * presta é descartado e o que falta volta ao padrão.
 */
export function normalizarMemoria(valor: unknown): MemoriaUrso {
  const memoria = memoriaVazia();
  if (!ehObjeto(valor)) return memoria;

  if (ehObjeto(valor.ultimasFalas)) {
    for (const contexto of CONTEXTOS_FALA) {
      const fala = valor.ultimasFalas[contexto];
      if (typeof fala === 'string' && fala.length > 0 && fala.length <= 500) {
        memoria.ultimasFalas[contexto] = fala;
      }
    }
  }

  if (ehObjeto(valor.downloadsPorPlataforma)) {
    for (const plataforma of PLATAFORMAS) {
      const total = contagemSegura(valor.downloadsPorPlataforma[plataforma]);
      if (total > 0) memoria.downloadsPorPlataforma[plataforma] = total;
    }
  }

  if (ehObjeto(valor.formatosPorPlataforma)) {
    for (const plataforma of PLATAFORMAS) {
      const formatos = valor.formatosPorPlataforma[plataforma];
      if (ehObjeto(formatos)) {
        const mp4 = contagemSegura(formatos.mp4);
        const mp3 = contagemSegura(formatos.mp3);
        if (mp4 > 0 || mp3 > 0) memoria.formatosPorPlataforma[plataforma] = { mp4, mp3 };
      }
    }
  }

  memoria.totalDownloads = contagemSegura(valor.totalDownloads);
  memoria.totalFavoritos = contagemSegura(valor.totalFavoritos);
  memoria.sequenciaSucessos = contagemSegura(valor.sequenciaSucessos);
  memoria.ultimoUso = instanteSeguro(valor.ultimoUso);
  memoria.ultimoDownload = instanteSeguro(valor.ultimoDownload);
  return memoria;
}

/** Armazenamento mínimo compatível com o localStorage do navegador. */
export interface ArmazenamentoMinimo {
  getItem(chave: string): string | null;
  setItem(chave: string, valor: string): void;
}

function armazenamentoPadrao(): ArmazenamentoMinimo | null {
  try {
    const local = (globalThis as { localStorage?: unknown }).localStorage;
    if (ehObjeto(local)) {
      const candidato = local as Partial<ArmazenamentoMinimo>;
      if (typeof candidato.getItem === 'function' && typeof candidato.setItem === 'function') {
        return candidato as ArmazenamentoMinimo;
      }
    }
  } catch {
    // Sem acesso ao armazenamento (ex.: modo privado restrito): segue sem memória.
  }
  return null;
}

/**
 * Lê a memória do urso do armazenamento local. Qualquer problema (sem
 * armazenamento, JSON quebrado, formato inesperado) devolve uma memória
 * vazia em vez de quebrar a tela.
 */
export function lerMemoriaUrso(armazenamento?: ArmazenamentoMinimo | null): MemoriaUrso {
  try {
    const loja = armazenamento === undefined ? armazenamentoPadrao() : armazenamento;
    if (!loja) return memoriaVazia();
    const bruto = loja.getItem(CHAVE_MEMORIA_URSO);
    if (!bruto) return memoriaVazia();
    return normalizarMemoria(JSON.parse(bruto));
  } catch {
    return memoriaVazia();
  }
}

/**
 * Guarda a memória do urso no armazenamento local. Devolve true se salvou;
 * se o armazenamento recusar (cheio, bloqueado), devolve false sem lançar.
 */
export function salvarMemoriaUrso(
  memoria: MemoriaUrso,
  armazenamento?: ArmazenamentoMinimo | null,
): boolean {
  try {
    const loja = armazenamento === undefined ? armazenamentoPadrao() : armazenamento;
    if (!loja) return false;
    loja.setItem(CHAVE_MEMORIA_URSO, JSON.stringify(normalizarMemoria(memoria)));
    return true;
  } catch {
    return false;
  }
}

function instanteDe(agora: number | Date | undefined): number {
  if (agora instanceof Date) return agora.getTime();
  if (typeof agora === 'number' && Number.isFinite(agora)) return agora;
  return Date.now();
}

/** Registra a fala mostrada (para não repeti-la da próxima vez). Não altera a memória recebida. */
export function registrarFala(
  memoria: MemoriaUrso,
  contexto: ContextoFala,
  fala: string,
  agora?: number | Date,
): MemoriaUrso {
  const base = normalizarMemoria(memoria);
  return {
    ...base,
    ultimasFalas: { ...base.ultimasFalas, [contexto]: fala },
    ultimoUso: instanteDe(agora),
  };
}

/** Registra um download concluído: contagens, sequência de sucessos e último uso. */
export function registrarDownload(
  memoria: MemoriaUrso,
  plataforma: Plataforma,
  formato: FormatoDownload,
  agora?: number | Date,
): MemoriaUrso {
  const base = normalizarMemoria(memoria);
  const instante = instanteDe(agora);
  const formatos = base.formatosPorPlataforma[plataforma] ?? { mp4: 0, mp3: 0 };
  return {
    ...base,
    downloadsPorPlataforma: {
      ...base.downloadsPorPlataforma,
      [plataforma]: (base.downloadsPorPlataforma[plataforma] ?? 0) + 1,
    },
    formatosPorPlataforma: {
      ...base.formatosPorPlataforma,
      [plataforma]: { ...formatos, [formato]: formatos[formato] + 1 },
    },
    totalDownloads: base.totalDownloads + 1,
    sequenciaSucessos: base.sequenciaSucessos + 1,
    ultimoUso: instante,
    ultimoDownload: instante,
  };
}

/** Registra que a pessoa favoritou algo. */
export function registrarFavorito(memoria: MemoriaUrso, agora?: number | Date): MemoriaUrso {
  const base = normalizarMemoria(memoria);
  return {
    ...base,
    totalFavoritos: base.totalFavoritos + 1,
    ultimoUso: instanteDe(agora),
  };
}

/** Registra um erro: a sequência de sucessos volta a zero. */
export function registrarErro(memoria: MemoriaUrso, agora?: number | Date): MemoriaUrso {
  const base = normalizarMemoria(memoria);
  return {
    ...base,
    sequenciaSucessos: 0,
    ultimoUso: instanteDe(agora),
  };
}

/**
 * Marca o uso de agora sem mexer nas contagens. Atenção à ordem: para a
 * sugestão de "retorno depois de dias" funcionar, chame sugestaoDoUrso()
 * com a memória lida ANTES de registrar o uso novo.
 */
export function registrarUso(memoria: MemoriaUrso, agora?: number | Date): MemoriaUrso {
  const base = normalizarMemoria(memoria);
  return { ...base, ultimoUso: instanteDe(agora) };
}

/**
 * Escolhe a próxima fala já respeitando a anti-repetição da memória e
 * devolve também o humor e a memória atualizada (pronta para salvar).
 */
export function proximaFala(
  memoria: MemoriaUrso,
  contexto: ContextoFala,
  rng: Rng = Math.random,
  agora?: number | Date,
): { fala: string; humor: HumorUrso; memoria: MemoriaUrso } {
  const base = normalizarMemoria(memoria);
  const fala = escolherFala(contexto, base.ultimasFalas, rng);
  return {
    fala,
    humor: humorDoContexto(contexto),
    memoria: registrarFala(base, contexto, fala, agora),
  };
}

// ---------------------------------------------------------------------------
// Sugestões úteis a partir da memória local
// ---------------------------------------------------------------------------

/** Limiares das regras de sugestão, num lugar só para facilitar o ajuste. */
export const LIMIARES_SUGESTAO = {
  /** Dias sem aparecer para o urso comemorar o retorno. */
  diasDeAusencia: 3,
  /** Sucessos seguidos para comemorar a sequência. */
  sequenciaDeSucessos: 5,
  /** Vídeos de TikTok em mp4 (sem nunca baixar só o som) para sugerir o mp3. */
  tiktokMp4SemMp3: 5,
  /** Downloads sem nenhum favorito para sugerir a estrelinha. */
  downloadsSemFavoritar: 3,
  /** Downloads totais para sugerir conhecer outra plataforma. */
  downloadsParaExplorar: 10,
  /** Fração dos downloads numa plataforma só para ela ser a "queridinha". */
  fracaoPlataformaDominante: 0.8,
} as const;

const DIA_MS = 24 * 60 * 60 * 1000;

const NOME_PLATAFORMA: Record<Plataforma, string> = {
  tiktok: 'TikTok',
  instagram: 'Instagram',
  kwai: 'Kwai',
  telegram: 'Telegram',
  pinterest: 'Pinterest',
  facebook: 'Facebook',
  soundcloud: 'SoundCloud',
  threads: 'Threads',
  bluesky: 'Bluesky',
  streamable: 'Streamable',
  archive: 'Internet Archive',
  wikimedia: 'Wikimedia Commons',
  x: 'X',
  'youtube-pausado': 'YouTube',
  desconhecida: 'esse site',
};

/**
 * Sugestão do urso a partir da memória local, ou null quando não há nada
 * útil para dizer. Regras avaliadas nesta ordem (a primeira que casar vence):
 *
 * 1. Retorno: último uso há 3 dias ou mais → comemora a volta.
 * 2. Sequência: 5 ou mais sucessos seguidos → comemora a sequência.
 * 3. Estreia: nenhum download ainda → convida a colar o primeiro link.
 * 4. Só o som: 5+ vídeos de TikTok em mp4 e nenhum mp3 de TikTok → sugere
 *    testar baixar só o som.
 * 5. Favoritos: 3+ downloads e nenhum favorito → sugere a estrelinha.
 * 6. Explorar: 10+ downloads com 80% ou mais numa plataforma só → lembra
 *    que o urso também baixa de outros cantinhos.
 *
 * Função pura: mesma memória + mesmo instante = mesma sugestão.
 */
export function sugestaoDoUrso(memoria: MemoriaUrso, agora: number | Date = Date.now()): string | null {
  const base = normalizarMemoria(memoria);
  const instante = instanteDe(agora);

  // 1. Retorno depois de dias.
  if (base.ultimoUso !== null && instante - base.ultimoUso >= LIMIARES_SUGESTAO.diasDeAusencia * DIA_MS) {
    return 'Que saudade! Faz uns dias que você não aparece por aqui 🐻💚 Cola um link que minhas patinhas já estavam coçando!';
  }

  // 2. Sequência de sucessos.
  if (base.sequenciaSucessos >= LIMIARES_SUGESTAO.sequenciaDeSucessos) {
    return `Uau, ${base.sequenciaSucessos} downloads seguidos dando certo! 🎉 Esse urso aqui tá orgulhoso de você 🐻`;
  }

  // 3. Estreia: ainda nenhum download.
  if (base.totalDownloads === 0) {
    return 'Primeira vez por aqui? Cola o link de um vídeo ou foto que eu baixo pra você, sem marca d\'água e sem complicação 🐻💚';
  }

  // 4. Muito TikTok em vídeo, nunca só o som.
  const formatosTiktok = base.formatosPorPlataforma.tiktok;
  if (
    formatosTiktok &&
    formatosTiktok.mp4 >= LIMIARES_SUGESTAO.tiktokMp4SemMp3 &&
    formatosTiktok.mp3 === 0
  ) {
    return 'Você baixa muito TikTok em vídeo! 🎵 Já testou baixar só o som em mp3? É perfeito pra guardar aquela música 🎧';
  }

  // 5. Baixa, mas nunca favoritou.
  if (
    base.totalDownloads >= LIMIARES_SUGESTAO.downloadsSemFavoritar &&
    base.totalFavoritos === 0
  ) {
    return 'Dica de urso: toca na estrelinha ⭐ pra favoritar e achar seus downloads rapidinho depois!';
  }

  // 6. Quase tudo de uma plataforma só: vale conhecer os outros cantinhos.
  if (base.totalDownloads >= LIMIARES_SUGESTAO.downloadsParaExplorar) {
    for (const plataforma of PLATAFORMAS) {
      if (plataforma === 'youtube-pausado' || plataforma === 'desconhecida') continue;
      const total = base.downloadsPorPlataforma[plataforma] ?? 0;
      if (total / base.totalDownloads >= LIMIARES_SUGESTAO.fracaoPlataformaDominante) {
        const outra = plataforma === 'tiktok' ? 'Instagram e do Kwai' : 'TikTok e do Kwai';
        return `Você adora o ${NOME_PLATAFORMA[plataforma]}! 🐻 Sabia que eu também baixo do ${outra}? Cola um link de lá pra testar 💚`;
      }
    }
  }

  return null;
}
