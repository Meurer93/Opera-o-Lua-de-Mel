/**
 * Filtro de mensagens com teor negativo (murais da Lua de Mel e do casamento).
 *
 * 1) Lista de palavras (grátis, instantâneo): palavrões, ofensas, mau agouro, spam.
 * 2) IA (Workers AI, Llama 4 Scout 17B): pega ironia/indireta sem palavrão.
 *
 * Mensagem suspeita NÃO é apagada: fica "pendente" até o casal aprovar no painel.
 * Se a IA falhar ou demorar, vale só a lista de palavras (o mural não trava).
 * Teste de calibração (30 frases em português): 28/30 (Llama 4 Scout, dez/2026), erros só para o lado seguro.
 * O modelo anterior (Llama 3.1 8B) foi descontinuado pela Cloudflare em 30/05/2026.
 */
const MODELO = "@cf/meta/llama-4-scout-17b-16e-instruct";
const TIMEOUT_IA_MS = 5000;

const SISTEMA = `Você modera recados deixados por convidados no site de casamento de André e Érika (presentes, lua de mel).
Responda APENAS com uma palavra:
OK = mensagem carinhosa, alegre, neutra, emotiva, saudosa, engraçada de forma amigável, religiosa, ou só informativa (ex.: "coloquei dinheiro na caixinha").
SUSPEITA = ofensa, xingamento, deboche, ironia maldosa, indireta, mau agouro sobre o casamento (ex.: dizer que não vai durar), conteúdo sexual, ódio, spam/propaganda, ameaça.
Na dúvida entre carinho e ironia maldosa, responda SUSPEITA.`;

// Radicais (texto normalizado: minúsculo, sem acento, leetspeak desfeito, letras repetidas reduzidas).
const RADICAIS = [
  "porra", "caralh", "merda", "bosta", "puta", "puto", "putinh", "fdp", "foder", "fode", "fodid", "fodas", "fudid", "fuder",
  "buceta", "boceta", "piroca", "cacete", "cuzao", "arrombad", "vagabund", "vadia", "piranha", "safad", 
  "otario", "idiota", "imbecil", "babaca", "cretin", "retardad", "escrot", "nojent", "lixo", "desgrac", "corno", "chifrud",
  "viado", "bicha", "sapatao", "macaco", "golpist", "aproveitador", "interesseir", "esmola", "cara de pau", 
  "nao vai durar", "vai durar pouco", "nao dura", "dou 6 meses", "dou seis meses", "divorci", "separacao",
  "pobre coitad", "coitado do", "coitada da", "furada", "se arrepend", "odeio", "odio",
  "ganhe dinheiro", "pix gratis",
];
const PALAVRAS_EXATAS = new Set(["cu", "vsf", "vtnc", "pqp", "tnc", "krl", "crl", "fdp", "porra", "merda"]);

function normalizar(t) {
  return String(t || "")
    .toLowerCase()
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/0/g, "o").replace(/1/g, "i").replace(/3/g, "e").replace(/4/g, "a").replace(/5/g, "s").replace(/7/g, "t").replace(/@/g, "a").replace(/\$/g, "s")
    .replace(/\*/g, "")
    .replace(/([a-z])\1{2,}/g, "$1");
}

export function palavraSuspeita(texto) {
  const n = normalizar(texto);
  const palavras = n.split(/[^a-z0-9]+/).filter(Boolean);
  for (const p of palavras) if (PALAVRAS_EXATAS.has(p)) return p;
  const corrido = " " + palavras.join(" ") + " ";
  for (const r of RADICAIS) {
    // radical no início de palavra (evita "computador" casar com "puta")
    if (corrido.includes(" " + r)) return r;
  }
  if (/https?:|www\.|\.com\b|\.bet\b/i.test(String(texto))) return "link";
  return null;
}

async function iaSuspeita(env, texto) {
  if (!env.AI) return null;
  const tarefa = env.AI.run(MODELO, {
    messages: [{ role: "system", content: SISTEMA }, { role: "user", content: `Mensagem: """${String(texto).slice(0, 600)}"""` }],
    max_tokens: 5,
    temperature: 0,
  });
  const r = await Promise.race([tarefa, new Promise((_, rej) => setTimeout(() => rej(new Error("timeout IA")), TIMEOUT_IA_MS))]);
  return String(r?.response || "").toUpperCase().includes("SUSPEITA");
}

/** Devolve 'ok' ou 'pendente' (+ motivo, só para o painel). Nunca lança erro. */
export async function avaliarMensagem(env, texto) {
  if (!texto || !String(texto).trim()) return { status: "ok", motivo: null };
  const p = palavraSuspeita(texto);
  if (p) return { status: "pendente", motivo: `palavra: ${p}` };
  try {
    const s = await iaSuspeita(env, texto);
    if (s) return { status: "pendente", motivo: "tom negativo (IA)" };
  } catch (e) {
    try { await env.DB.prepare("INSERT INTO eventos (tipo, detalhe, criado_em) VALUES ('erro_ia_moderacao', ?, ?)").bind(String(e.message).slice(0, 300), new Date().toISOString()).run(); } catch (_) {}
  }
  return { status: "ok", motivo: null };
}
