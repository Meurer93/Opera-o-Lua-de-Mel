/**
 * Casamento André & Érika — convite, confirmação de presença, lotação,
 * lista de presentes (reserva ou Pix por cotas) e fotos dos convidados.
 *
 * Regras centrais (ver docs/especificacao-convite.md):
 *  - Lotação = assentos (padrão 100), contando staff. Ninguém em pé.
 *  - Convite pendente RESERVA o teto (4 ou 7) até o prazo; depois do prazo libera.
 *  - Depois de confirmar N pessoas, o teto vira N. Aumentar = pedido ao casal.
 *  - Crianças de colo não ocupam assento.
 *  - Dinheiro de presentes (cobrancas.tipo='presente') NÃO entra na estrada.
 */
import { EmailMessage } from "cloudflare:email";
import { avaliarMensagem } from "./moderacao.js";

const TETO_TIPO = { padrao: 4, grande: 7 };
const PAPEIS = new Set(["convidado", "padrinhos", "pais"]);
const ALFABETO = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const RE_CODIGO = /^[A-HJ-NP-Z2-9]{8}$/;
const EXPIRA_PIX_S = 1800;
const MAX_FOTO_BYTES = 12 * 1024 * 1024;
const FOTOS_POR_IP_HORA = 60;
const TIPOS_FOTO = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/heic": "heic", "image/heif": "heif" };

export const EVENTO_PADRAO = {
  noivos: "André e Érika",
  data: "2027-04-25",
  horario: "", // vazio até a definição com o padre
  cerimonia: "missa e cerimônia",
  local_nome: "Capela São João Batista",
  local_endereco: "Estrada Geral do Sertão, 5.300 — Sertão do Trombudo, Itapema/SC",
  mapa: "",
  convite_texto: "Com a bênção de Deus e de nossas famílias,",
  convite_chamada: "têm a honra de convidar para a celebração de seu casamento",
  recepcao: "seguida de recepção no salão da igreja",
  traje: "Esporte fino com tecidos leves — abril ainda costuma ser quente por aqui. Se quiser, use um detalhe em vinho, a cor da nossa festa. Pedimos apenas que evitem branco e off-white.",
  acesso: "A capela fica no alto do morro, com acesso de carro até a porta. Para quem tiver dificuldade de locomoção, o desembarque pode ser feito em frente à igreja.",
  repelente: "Estamos em área rural: recomendamos levar repelente.",
  padrinhos: "Madrinhas: vestido verde-sálvia, modelo livre. Padrinhos: gravata vinho (cor do terno a definir).",
  whatsapp: "5548988273452",
  envio_endereco: "André e Érika — Rua Geraldo Rebelo, 1580, Bairro Universitário, Tijucas/SC — CEP 88201-570",
  lotacao: 100,
  staff: 7,
  prazo_original: "2027-04-05",
  prazo_final: "2027-04-24",
  fotos_inicio: "2027-04-25",
  fotos_fim: "2027-05-02",
  fotos_teste: false,
  emails: "andrejosemeurer@gmail.com,eriikabianca12@gmail.com",
};
const CAMPOS_TEXTO = ["noivos", "horario", "cerimonia", "local_nome", "local_endereco", "mapa", "convite_texto", "convite_chamada", "recepcao", "traje", "acesso", "repelente", "padrinhos", "whatsapp", "envio_endereco", "emails"];
const CAMPOS_DATA = ["data", "prazo_original", "prazo_final", "fotos_inicio", "fotos_fim"];
const PRIVADOS = ["emails", "envio_endereco"];

// ---------------------------------------------------------------- utilidades
const hojeBR = () => new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);
const somarDias = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10);

function novoCodigo() {
  const b = crypto.getRandomValues(new Uint8Array(8));
  return [...b].map((x) => ALFABETO[x % ALFABETO.length]).join("");
}

function lerPessoas(s) {
  try { const a = JSON.parse(s || "[]"); return Array.isArray(a) ? a : []; } catch (_) { return []; }
}

async function lerEvento(env) {
  const r = await env.DB.prepare("SELECT valor FROM config WHERE chave = 'evento'").first();
  let salvo = {};
  try { salvo = r ? JSON.parse(r.valor) : {}; } catch (_) {}
  return { ...EVENTO_PADRAO, ...salvo };
}

function eventoPublico(ev) {
  const p = { ...ev };
  for (const k of PRIVADOS) delete p[k];
  delete p.staff; delete p.lotacao; delete p.fotos_teste;
  return p;
}

function prazoParaNovo(ev) {
  return hojeBR() <= ev.prazo_original ? ev.prazo_original : ev.prazo_final;
}

/** Contagem de assentos. */
async function calcularLotacao(env, ev, linhas) {
  const hoje = hojeBR();
  if (!linhas) linhas = (await env.DB.prepare("SELECT status, teto, pessoas, criancas, prazo FROM convites WHERE arquivado = 0").all()).results;
  let confirmados = 0, pessoas = 0, criancas = 0, pendentes = 0, nPend = 0, nConf = 0, nRec = 0, nExp = 0;
  for (const c of linhas) {
    if (c.status === "confirmado") { confirmados += c.teto; pessoas += lerPessoas(c.pessoas).length; criancas += c.criancas || 0; nConf++; }
    else if (c.status === "pendente") {
      if (hoje <= c.prazo) { pendentes += c.teto; nPend++; } else nExp++;
    } else nRec++;
  }
  const staff = Number(ev.staff) || 0, total = Number(ev.lotacao) || 100;
  const ocupado = staff + confirmados + pendentes;
  return { lotacao: total, staff, confirmados, pessoas, criancas, pendentes, ocupado, livres: total - ocupado, familias: { confirmadas: nConf, pendentes: nPend, recusadas: nRec, expiradas: nExp } };
}

function b64utf8(s) {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

/** Aviso por e-mail ao casal (Cloudflare Email Routing). Silencioso se não configurado. */
async function notificar(env, ev, assunto, linhas) {
  if (!env.EMAIL) return;
  const destinos = String(ev.emails || "").split(",").map((s) => s.trim()).filter((s) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s));
  const remetente = env.EMAIL_REMETENTE || "avisos@operacaoluademel.com";
  const corpo = linhas.filter((l) => l !== null && l !== undefined).join("\n") + "\n\n— Painel: https://operacaoluademel.com/painel\n";
  for (const para of destinos) {
    const raw = [
      `From: =?UTF-8?B?${b64utf8("Convite André & Érika")}?= <${remetente}>`,
      `To: <${para}>`,
      `Subject: =?UTF-8?B?${b64utf8(assunto)}?=`,
      `Date: ${new Date().toUTCString()}`,
      `Message-ID: <${crypto.randomUUID()}@operacaoluademel.com>`,
      "MIME-Version: 1.0",
      "Content-Type: text/plain; charset=UTF-8",
      "Content-Transfer-Encoding: base64",
      "",
      b64utf8(corpo).replace(/.{76}/g, "$&\r\n"),
    ].join("\r\n");
    try { await env.EMAIL.send(new EmailMessage(remetente, para, raw)); }
    catch (e) { try { await env.DB.prepare("INSERT INTO eventos (tipo, detalhe, criado_em) VALUES ('erro_email', ?, ?)").bind(String(e.message).slice(0, 500), new Date().toISOString()).run(); } catch (_) {} }
  }
}

function resumoConvite(c) {
  const pessoas = lerPessoas(c.pessoas);
  return { ...c, pessoas, limite_tipo: TETO_TIPO[c.tipo] || 4 };
}

// ---------------------------------------------------------------- convite (público)
async function rotaConviteGet(env, h, codigo) {
  const c = await env.DB.prepare("SELECT * FROM convites WHERE codigo = ? AND arquivado = 0").bind(codigo).first();
  if (!c) return h.json({ erro: "convite_nao_encontrado" }, 404);
  const ev = await lerEvento(env);
  const ped = await env.DB.prepare("SELECT quantidade, criado_em FROM pedidos WHERE codigo = ? AND status = 'pendente' ORDER BY id DESC LIMIT 1").bind(codigo).first();
  const hoje = hojeBR();
  return h.json({
    familia: c.familia, tipo: c.tipo, papel: c.papel, mensagem: c.mensagem,
    teto: c.teto, limite_tipo: TETO_TIPO[c.tipo] || 4, prazo: c.prazo, status: c.status,
    pessoas: lerPessoas(c.pessoas), criancas: c.criancas,
    pode_confirmar: c.status === "confirmado" ? hoje <= ev.data : hoje <= c.prazo,
    pedido_pendente: ped ? ped.quantidade : null,
    evento: eventoPublico(ev),
  }, 200, { "Cache-Control": "no-store" });
}

async function rotaConviteResponder(req, env, ctx, h, codigo) {
  const c = await env.DB.prepare("SELECT * FROM convites WHERE codigo = ? AND arquivado = 0").bind(codigo).first();
  if (!c) return h.json({ erro: "convite_nao_encontrado" }, 404);
  const ev = await lerEvento(env);
  const b = await req.json().catch(() => ({}));
  const hoje = hojeBR();
  const agora = h.agoraISO();
  const antes = lerPessoas(c.pessoas);

  if (b.acao === "recusar") {
    if (hoje > ev.data) return h.json({ erro: "evento_passou" }, 410);
    await env.DB.prepare("UPDATE convites SET status = 'recusado', teto = 0, pessoas = '[]', criancas = 0, atualizado_em = ?, respondido_em = ? WHERE codigo = ?").bind(agora, agora, codigo).run();
    ctx.waitUntil(notificar(env, ev, `${c.status === "confirmado" ? "Cancelamento" : "Não comparecerá"}: ${c.familia}`, [
      `${c.familia} ${c.status === "confirmado" ? "CANCELOU a presença" : "informou que não poderá comparecer"}.`,
      antes.length ? `Antes estavam confirmados: ${antes.join(", ")}` : null,
      "", await linhaLotacao(env, ev),
    ]));
    return h.json({ ok: true, status: "recusado" });
  }

  if (b.acao !== "confirmar") return h.json({ erro: "acao_invalida" }, 400);
  const prazoOk = c.status === "confirmado" ? hoje <= ev.data : hoje <= c.prazo;
  if (!prazoOk) return h.json({ erro: "prazo_encerrado", mensagem: "O prazo de confirmação deste convite terminou. Por favor, fale com os noivos." }, 410);
  const pessoas = (Array.isArray(b.pessoas) ? b.pessoas : []).map((p) => h.limparTexto(p, 80)).filter(Boolean);
  const criancas = Math.max(0, Math.min(10, parseInt(b.criancas, 10) || 0));
  if (!pessoas.length) return h.json({ erro: "sem_pessoas", mensagem: "Informe o nome de pelo menos uma pessoa." }, 400);
  if (new Set(pessoas.map((p) => p.toLowerCase())).size !== pessoas.length) return h.json({ erro: "nomes_repetidos", mensagem: "Há nomes repetidos." }, 400);
  if (pessoas.length > c.teto)
    return h.json({ erro: "acima_do_limite", teto: c.teto, mensagem: c.teto ? `Seu convite comporta ${c.teto} ${c.teto === 1 ? "pessoa" : "pessoas"}. Para incluir mais alguém, fale com os noivos.` : "Para confirmar novamente, fale com os noivos." }, 409);

  // Remover pessoas libera os assentos para outros convidados (teto passa a ser o confirmado).
  await env.DB.prepare("UPDATE convites SET status = 'confirmado', teto = ?, pessoas = ?, criancas = ?, atualizado_em = ?, respondido_em = COALESCE(respondido_em, ?) WHERE codigo = ?")
    .bind(pessoas.length, JSON.stringify(pessoas), criancas, agora, agora, codigo).run();

  const novo = c.status !== "confirmado";
  const removidos = antes.filter((p) => !pessoas.includes(p));
  const incluidos = pessoas.filter((p) => !antes.includes(p));
  ctx.waitUntil(notificar(env, ev, `${novo ? "Presença confirmada" : "Alteração"}: ${c.familia} (${pessoas.length})`, [
    `${c.familia} ${novo ? "CONFIRMOU presença" : "ALTEROU a confirmação"}.`,
    `Pessoas (${pessoas.length}): ${pessoas.join(", ")}`,
    criancas ? `Crianças de colo: ${criancas}` : null,
    !novo && removidos.length ? `Saíram: ${removidos.join(", ")}` : null,
    !novo && incluidos.length ? `Entraram: ${incluidos.join(", ")}` : null,
    "", await linhaLotacao(env, ev),
  ]));
  return h.json({ ok: true, status: "confirmado", teto: pessoas.length });
}

async function linhaLotacao(env, ev) {
  const l = await calcularLotacao(env, ev);
  return `Lotação: ${l.ocupado}/${l.lotacao} assentos (staff ${l.staff} · confirmados ${l.confirmados} · reservados p/ pendentes ${l.pendentes}) — livres: ${l.livres}`;
}

async function rotaConvitePedido(req, env, ctx, h, codigo) {
  const c = await env.DB.prepare("SELECT * FROM convites WHERE codigo = ? AND arquivado = 0").bind(codigo).first();
  if (!c) return h.json({ erro: "convite_nao_encontrado" }, 404);
  const ev = await lerEvento(env);
  if (hojeBR() > ev.data) return h.json({ erro: "evento_passou" }, 410);
  const b = await req.json().catch(() => ({}));
  const q = parseInt(b.quantidade, 10);
  if (!Number.isFinite(q) || q <= c.teto || q > 15) return h.json({ erro: "quantidade_invalida", mensagem: `Informe um total maior que ${c.teto}.` }, 400);
  const motivo = h.limparTexto(b.motivo, 300);
  await env.DB.batch([
    env.DB.prepare("UPDATE pedidos SET status = 'substituido', resolvido_em = ? WHERE codigo = ? AND status = 'pendente'").bind(h.agoraISO(), codigo),
    env.DB.prepare("INSERT INTO pedidos (codigo, quantidade, motivo, criado_em) VALUES (?, ?, ?, ?)").bind(codigo, q, motivo, h.agoraISO()),
  ]);
  ctx.waitUntil(notificar(env, ev, `Pedido de mais lugares: ${c.familia}`, [
    `${c.familia} pediu para ter ${q} lugares (hoje: ${c.teto}).`,
    motivo ? `Motivo: ${motivo}` : null,
    "Aprove ou recuse no painel, aba Convites.",
    "", await linhaLotacao(env, ev),
  ]));
  return h.json({ ok: true });
}

// ---------------------------------------------------------------- presentes (público)
const SQL_OCUPADAS = `SELECT COALESCE(SUM(cotas),0) FROM presentes WHERE item_id = i.id AND (status IN ('reservado','pago') OR (status = 'pendente' AND expira_em > ?))`;

const valorCota = (it) => Math.ceil(it.valor_centavos / Math.max(1, it.cotas));

async function conviteValido(env, codigo) {
  if (!RE_CODIGO.test(String(codigo || ""))) return null;
  return env.DB.prepare("SELECT codigo, familia FROM convites WHERE codigo = ? AND arquivado = 0").bind(codigo).first();
}

async function rotaPresentesGet(env, h, codigo) {
  const conv = await conviteValido(env, codigo);
  if (!conv) return h.json({ erro: "convite_nao_encontrado" }, 404);
  const ev = await lerEvento(env);
  const agora = h.agoraISO();
  const itens = (await env.DB.prepare(`SELECT i.*, (${SQL_OCUPADAS}) AS ocupadas FROM itens i WHERE i.ativo = 1 ORDER BY i.ordem, i.id`).bind(agora).all()).results;
  const meus = (await env.DB.prepare(
    `SELECT p.id, p.item_id, p.modo, p.cotas, p.valor_centavos, p.entrega, p.status, p.txid, p.expira_em, p.mensagem, i.nome AS item_nome
       FROM presentes p JOIN itens i ON i.id = p.item_id
      WHERE p.codigo = ? AND (p.status IN ('reservado','pago') OR (p.status = 'pendente' AND p.expira_em > ?)) ORDER BY p.id DESC`
  ).bind(codigo, agora).all()).results;
  return h.json({
    familia: conv.familia,
    itens: itens.map((i) => ({
      id: i.id, nome: i.nome, descricao: i.descricao, cor: i.cor, voltagem: i.voltagem, link: i.link, foto: i.foto,
      valor_centavos: i.valor_centavos, cotas: i.cotas, valor_cota: valorCota(i), cotas_livres: Math.max(0, i.cotas - i.ocupadas),
    })),
    meus,
    envio_endereco: meus.some((m) => m.entrega === "envio") ? ev.envio_endereco : null,
    whatsapp: ev.whatsapp, noivos: ev.noivos,
  }, 200, { "Cache-Control": "no-store" });
}

/** Mensagem deixada junto com um presente também vai para o mural (sem dizer qual presente), se o convidado permitir. */
async function recadoDoPresente(env, h, codigo, nome, mensagem, mural) {
  if (!mensagem || mural === false) return;
  const mod = await avaliarMensagem(env, `${nome}: ${mensagem}`);
  await env.DB.prepare("INSERT INTO recados (codigo, nome, mensagem, publico, moderacao, motivo, criado_em) VALUES (?, ?, ?, 1, ?, ?, ?)").bind(codigo, nome, mensagem, mod.status, mod.motivo, h.agoraISO()).run();
}

async function rotaReservar(req, env, ctx, h) {
  const b = await req.json().catch(() => ({}));
  const conv = await conviteValido(env, b.c);
  if (!conv) return h.json({ erro: "convite_nao_encontrado" }, 404);
  const id = parseInt(b.item_id, 10);
  const entrega = b.entrega === "envio" ? "envio" : "dia";
  const item = await env.DB.prepare("SELECT * FROM itens WHERE id = ? AND ativo = 1").bind(id).first();
  if (!item) return h.json({ erro: "item_nao_encontrado" }, 404);
  if (item.cotas > 1) return h.json({ erro: "item_por_cotas", mensagem: "Este presente é por cotas, somente via Pix." }, 400);
  const agora = h.agoraISO();
  const nome = h.limparTexto(b.nome, 80) || conv.familia;
  const mensagem = h.limparTexto(b.mensagem, 600);
  const r = await env.DB.prepare(
    `INSERT INTO presentes (item_id, codigo, modo, cotas, valor_centavos, entrega, nome, mensagem, status, criado_em)
     SELECT i.id, ?, 'reserva', 1, i.valor_centavos, ?, ?, ?, 'reservado', ? FROM itens i
      WHERE i.id = ? AND i.ativo = 1 AND (${SQL_OCUPADAS}) + 1 <= i.cotas`
  ).bind(b.c, entrega, nome, mensagem, agora, id, agora).run();
  if (!r.meta.changes) return h.json({ erro: "indisponivel", mensagem: "Que pena — alguém acabou de escolher este presente." }, 409);
  await recadoDoPresente(env, h, b.c, nome, mensagem, b.mural);
  const ev = await lerEvento(env);
  ctx.waitUntil(notificar(env, ev, `Presente reservado: ${item.nome}`, [
    `${conv.familia} (${nome}) reservou: ${item.nome}.`,
    `Entrega: ${entrega === "envio" ? "vai ENVIAR para o endereço" : "vai levar no dia"}.`,
    mensagem ? `Mensagem: ${mensagem}` : null,
  ]));
  return h.json({ ok: true, envio_endereco: entrega === "envio" ? ev.envio_endereco : null });
}

async function rotaCancelarReserva(req, env, ctx, h) {
  const b = await req.json().catch(() => ({}));
  const conv = await conviteValido(env, b.c);
  if (!conv) return h.json({ erro: "convite_nao_encontrado" }, 404);
  const p = await env.DB.prepare("SELECT p.*, i.nome AS item_nome FROM presentes p JOIN itens i ON i.id = p.item_id WHERE p.id = ? AND p.codigo = ?").bind(parseInt(b.id, 10), b.c).first();
  if (!p || p.status !== "reservado") return h.json({ erro: "nao_cancelavel" }, 400);
  await env.DB.prepare("UPDATE presentes SET status = 'cancelado' WHERE id = ?").bind(p.id).run();
  const ev = await lerEvento(env);
  ctx.waitUntil(notificar(env, ev, `Reserva cancelada: ${p.item_nome}`, [`${conv.familia} cancelou a reserva de: ${p.item_nome}. O item voltou para a lista.`]));
  return h.json({ ok: true });
}

async function rotaPixPresente(req, env, ctx, h) {
  if (!h.efiConfigurada(env)) return h.json({ erro: "pix_nao_configurado", mensagem: "O Pix está em configuração. Tente mais tarde." }, 503);
  const b = await req.json().catch(() => ({}));
  const conv = await conviteValido(env, b.c);
  if (!conv) return h.json({ erro: "convite_nao_encontrado" }, 404);
  const id = parseInt(b.item_id, 10);
  const item = await env.DB.prepare("SELECT * FROM itens WHERE id = ? AND ativo = 1").bind(id).first();
  if (!item) return h.json({ erro: "item_nao_encontrado" }, 404);
  const n = item.cotas > 1 ? parseInt(b.cotas, 10) : 1;
  if (!Number.isFinite(n) || n < 1 || n > item.cotas) return h.json({ erro: "cotas_invalidas" }, 400);
  const centavos = item.cotas > 1 ? Math.min(item.valor_centavos, valorCota(item) * n) : item.valor_centavos;
  if (centavos < 100) return h.json({ erro: "valor_invalido" }, 400);

  const lim = await h.limiteIp(req, env);
  if (lim) return lim;

  const agora = h.agoraISO();
  const expira = new Date(Date.now() + EXPIRA_PIX_S * 1000).toISOString();
  const txid = crypto.randomUUID().replace(/-/g, "");
  const nome = h.limparTexto(b.nome, 80) || conv.familia;
  const mensagem = h.limparTexto(b.mensagem, 600);
  // 1) segura as cotas (atômico); 2) cria a cobrança na Efí.
  const r = await env.DB.prepare(
    `INSERT INTO presentes (item_id, codigo, modo, cotas, valor_centavos, nome, mensagem, txid, status, criado_em, expira_em)
     SELECT i.id, ?, 'pix', ?, ?, ?, ?, ?, 'pendente', ?, ? FROM itens i
      WHERE i.id = ? AND i.ativo = 1 AND (${SQL_OCUPADAS}) + ? <= i.cotas`
  ).bind(b.c, n, centavos, nome, mensagem, txid, agora, expira, id, agora, n).run();
  if (!r.meta.changes) return h.json({ erro: "indisponivel", mensagem: item.cotas > 1 ? "Não há mais cotas suficientes livres. Atualize a página." : "Que pena — alguém acabou de escolher este presente." }, 409);

  let cob, qr;
  try {
    cob = await h.efi(env, "PUT", `/v2/cob/${txid}`, {
      calendario: { expiracao: EXPIRA_PIX_S },
      valor: { original: h.centavosParaReais(centavos) },
      chave: env.EFI_PIX_KEY,
      solicitacaoPagador: `Presente de casamento: ${item.nome}`.slice(0, 140),
    });
    qr = await h.efi(env, "GET", `/v2/loc/${cob.loc.id}/qrcode`);
  } catch (e) {
    await env.DB.prepare("UPDATE presentes SET status = 'cancelado' WHERE txid = ?").bind(txid).run();
    ctx.waitUntil(h.registrarEvento(env, "erro_criar_cobranca_presente", { msg: e.message, dados: e.dados }));
    return h.json({ erro: "falha_efi", mensagem: "Não conseguimos gerar o Pix agora. Tente novamente em instantes." }, 502);
  }
  await env.DB.prepare(
    "INSERT INTO cobrancas (txid, valor_centavos, nome, mensagem, status, criado_em, expira_em, ip_hash, publico, tipo) VALUES (?, ?, ?, ?, 'ATIVA', ?, ?, ?, 0, 'presente')"
  ).bind(txid, centavos, nome, mensagem, agora, expira, await h.ipHash(req, env)).run();
  await recadoDoPresente(env, h, b.c, nome, mensagem, b.mural);
  return h.json({ txid, valor: centavos / 100, copiaECola: qr.qrcode || cob.pixCopiaECola, imagemQrcode: qr.imagemQrcode || null, expiraEm: expira });
}

/** Chamado pelo núcleo do Pix sempre que um pagamento novo é confirmado pela API da Efí. */
export async function posPagamento(env, txid) {
  const p = await env.DB.prepare("SELECT p.*, i.nome AS item_nome, c.familia FROM presentes p JOIN itens i ON i.id = p.item_id LEFT JOIN convites c ON c.codigo = p.codigo WHERE p.txid = ?").bind(txid).first();
  if (!p || p.status === "pago") return;
  await env.DB.prepare("UPDATE presentes SET status = 'pago' WHERE id = ?").bind(p.id).run();
  const ev = await lerEvento(env);
  await notificar(env, ev, `Presente pago por Pix: ${p.item_nome}`, [
    `${p.familia || "Convidado"} (${p.nome || "—"}) pagou ${(p.valor_centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} por Pix.`,
    `Presente: ${p.item_nome}${p.cotas > 1 ? ` — ${p.cotas} cotas` : ""}.`,
    p.status === "expirado" || (p.expira_em && p.expira_em < new Date().toISOString()) ? "Atenção: o pagamento chegou depois do prazo da reserva — confira se as cotas não foram escolhidas por outra pessoa." : null,
    p.mensagem ? `Mensagem: ${p.mensagem}` : null,
  ]);
}

// ---------------------------------------------------------------- recados (mural)
const MAX_RECADOS_CONVITE = 10;

async function rotaRecadosGet(env, h, codigo) {
  const conv = await conviteValido(env, codigo);
  if (!conv) return h.json({ erro: "convite_nao_encontrado" }, 404);
  const r = await env.DB.prepare("SELECT id, nome, mensagem, criado_em FROM recados WHERE publico = 1 AND oculto = 0 AND moderacao = 'ok' ORDER BY id DESC LIMIT 500").all();
  const meus = await env.DB.prepare("SELECT id, publico, oculto FROM recados WHERE codigo = ?").bind(codigo).all();
  return h.json({ familia: conv.familia, recados: r.results.map((x) => ({ nome: x.nome, mensagem: x.mensagem, data: x.criado_em.slice(0, 10) })), enviados: meus.results.length, privados: meus.results.filter((x) => !x.publico).length },
    200, { "Cache-Control": "no-store" });
}

async function rotaRecadoPost(req, env, ctx, h) {
  const b = await req.json().catch(() => ({}));
  const conv = await conviteValido(env, b.c);
  if (!conv) return h.json({ erro: "convite_nao_encontrado" }, 404);
  const nome = h.limparTexto(b.nome, 80) || conv.familia;
  const mensagem = typeof b.mensagem === "string" ? b.mensagem.replace(/[\u0000-\u0009\u000b-\u001f\u007f<>]/g, "").trim().slice(0, 1000) : "";
  if (mensagem.length < 2) return h.json({ erro: "mensagem_vazia", mensagem: "Escreva sua mensagem." }, 400);
  const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM recados WHERE codigo = ?").bind(b.c).first();
  if ((n?.n || 0) >= MAX_RECADOS_CONVITE) return h.json({ erro: "limite", mensagem: "Vocês já deixaram muitas mensagens — obrigado por tanto carinho! ♡" }, 429);
  const publico = b.publico === false ? 0 : 1;
  const mod = publico ? await avaliarMensagem(env, `${nome}: ${mensagem}`) : { status: "ok", motivo: null };
  await env.DB.prepare("INSERT INTO recados (codigo, nome, mensagem, publico, moderacao, motivo, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(b.c, nome, mensagem, publico, mod.status, mod.motivo, h.agoraISO()).run();
  const ev = await lerEvento(env);
  ctx.waitUntil(notificar(env, ev, `${mod.status === "pendente" ? "Mensagem aguardando aprovação" : "Nova mensagem"}: ${nome}`, [
    `${nome} (${conv.familia}) deixou uma mensagem${publico ? " no mural" : " só para vocês"}:`, "", mensagem,
    mod.status === "pendente" ? `\nO filtro reteve esta mensagem (${mod.motivo}). Ela só aparece no mural se vocês aprovarem no painel, aba Mensagens.` : null,
  ]));
  return h.json({ ok: true });
}

// ---------------------------------------------------------------- fotos
function fotosAbertas(ev) {
  const hoje = hojeBR();
  return Boolean(ev.fotos_teste) || (hoje >= ev.fotos_inicio && hoje <= ev.fotos_fim);
}

async function moderadorOk(req, env, h) {
  if (h.admin(req, env)) return true;
  const tok = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!tok) return false;
  const r = await env.DB.prepare("SELECT valor FROM config WHERE chave = 'moderacao'").first();
  return Boolean(r && h.iguaisTempoConstante(await h.sha256Hex("mod|" + tok), r.valor));
}

async function rotaFotoEnviar(req, env, h) {
  const ev = await lerEvento(env);
  if (!fotosAbertas(ev)) return h.json({ erro: "fotos_fechadas", mensagem: "O envio de fotos abre no dia do casamento." }, 403);
  if (!env.FOTOS) return h.json({ erro: "fotos_nao_configuradas", mensagem: "O envio de fotos está em configuração." }, 503);
  if (req.headers.get("x-consentimento") !== "1") return h.json({ erro: "sem_consentimento" }, 400);
  const tipo = (req.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  if (!TIPOS_FOTO[tipo]) return h.json({ erro: "tipo_invalido", mensagem: "Envie uma imagem (JPG, PNG, WEBP ou HEIC)." }, 415);
  const tam = parseInt(req.headers.get("content-length") || "0", 10);
  if (tam > MAX_FOTO_BYTES) return h.json({ erro: "muito_grande" }, 413);
  const ipHash = await h.ipHash(req, env);
  const desde = new Date(Date.now() - 3600 * 1000).toISOString();
  const rec = await env.DB.prepare("SELECT COUNT(*) AS n FROM fotos WHERE ip_hash = ? AND criado_em > ?").bind(ipHash, desde).first();
  if ((rec?.n || 0) >= FOTOS_POR_IP_HORA) return h.json({ erro: "muitas_fotos", mensagem: "Muitas fotos em pouco tempo — tente daqui a pouco." }, 429);
  const dados = await req.arrayBuffer();
  if (!dados.byteLength || dados.byteLength > MAX_FOTO_BYTES) return h.json({ erro: "muito_grande" }, 413);
  // Teto de espaço total: fica abaixo dos 10 GB grátis do R2 (custo zero garantido pelo próprio site).
  const limiteBytes = (parseFloat(env.FOTOS_LIMITE_GB) || 8) * 1024 ** 3;
  const usado = await env.DB.prepare("SELECT COALESCE(SUM(tamanho), 0) AS b FROM fotos").first();
  if ((usado?.b || 0) + dados.byteLength > limiteBytes) {
    await h.registrarEvento(env, "fotos_espaco_esgotado", String(usado?.b || 0)).catch(() => {});
    return h.json({ erro: "espaco_esgotado", mensagem: "O álbum atingiu o limite de espaço. Mandem as fotos direto para os noivos pelo WhatsApp. ♡" }, 507);
  }
  const id = crypto.randomUUID().replace(/-/g, "");
  let nome = null;
  try { nome = h.limparTexto(decodeURIComponent(req.headers.get("x-nome") || ""), 60); } catch (_) {}
  const codigo = RE_CODIGO.test(req.headers.get("x-codigo") || "") ? req.headers.get("x-codigo") : null;
  await env.FOTOS.put(`fotos/${id}`, dados, { httpMetadata: { contentType: tipo } });
  await env.DB.prepare("INSERT INTO fotos (id, nome, codigo, tipo, tamanho, ip_hash, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(id, nome, codigo, tipo, dados.byteLength, ipHash, h.agoraISO()).run();
  return h.json({ ok: true, id });
}

async function rotaFotoArquivo(req, env, h, id) {
  if (!/^[a-f0-9]{32}$/.test(id)) return h.json({ erro: "id_invalido" }, 400);
  const f = await env.DB.prepare("SELECT status, tipo FROM fotos WHERE id = ?").bind(id).first();
  if (!f) return h.json({ erro: "nao_encontrada" }, 404);
  if (f.status !== "aprovada" && !(await moderadorOk(req, env, h))) return h.json({ erro: "nao_autorizado" }, 401);
  if (!env.FOTOS) return h.json({ erro: "fotos_nao_configuradas" }, 503);
  const obj = await env.FOTOS.get(`fotos/${id}`);
  if (!obj) return h.json({ erro: "nao_encontrada" }, 404);
  return new Response(obj.body, { headers: { "content-type": f.tipo, "Cache-Control": f.status === "aprovada" ? "public, max-age=86400" : "private, no-store" } });
}

async function rotaModeracao(req, env, h, p) {
  if (!(await moderadorOk(req, env, h))) return h.json({ erro: "nao_autorizado" }, 401);
  if (p === "/api/moderacao/fotos" && req.method === "GET") {
    const st = new URL(req.url).searchParams.get("status") || "pendente";
    const r = await env.DB.prepare("SELECT id, nome, tipo, tamanho, status, criado_em FROM fotos WHERE (? = 'todas' OR status = ?) ORDER BY criado_em DESC LIMIT 500").bind(st, st).all();
    const cont = await env.DB.prepare("SELECT status, COUNT(*) AS n FROM fotos GROUP BY status").all();
    return h.json({ fotos: r.results, contagem: Object.fromEntries(cont.results.map((x) => [x.status, x.n])) });
  }
  if (p === "/api/moderacao/decidir" && req.method === "POST") {
    const b = await req.json().catch(() => ({}));
    if (!/^[a-f0-9]{32}$/.test(String(b.id || "")) || !["aprovada", "rejeitada", "pendente"].includes(b.status)) return h.json({ erro: "dados_invalidos" }, 400);
    const r = await env.DB.prepare("UPDATE fotos SET status = ?, decidido_em = ? WHERE id = ?").bind(b.status, h.agoraISO(), b.id).run();
    return h.json({ ok: r.meta.changes === 1 });
  }
  return h.json({ erro: "rota_desconhecida" }, 404);
}

// ---------------------------------------------------------------- admin (casal)
async function rotaAdminCasamento(req, env, ctx, h, p) {
  const ev = await lerEvento(env);
  const corpo = () => req.json().catch(() => ({}));

  if (p === "/api/admin/casamento/resumo" && req.method === "GET") {
    const convites = (await env.DB.prepare("SELECT * FROM convites WHERE arquivado = 0 ORDER BY criado_em DESC").all()).results;
    const pedidos = (await env.DB.prepare("SELECT p.*, c.familia, c.teto FROM pedidos p JOIN convites c ON c.codigo = p.codigo WHERE p.status = 'pendente' ORDER BY p.id").all()).results;
    const mod = await env.DB.prepare("SELECT 1 FROM config WHERE chave = 'moderacao'").first();
    return h.json({
      evento: ev, lotacao: await calcularLotacao(env, ev, convites), hoje: hojeBR(), prazo_novos: prazoParaNovo(ev),
      convites: convites.map(resumoConvite), pedidos,
      moderacao: Boolean(mod), email: Boolean(env.EMAIL), fotos_r2: Boolean(env.FOTOS),
    });
  }

  if (p === "/api/admin/casamento/convite" && req.method === "POST") {
    const b = await corpo();
    const familia = h.limparTexto(b.familia, 100);
    const tipo = b.tipo === "grande" ? "grande" : "padrao";
    const papel = PAPEIS.has(b.papel) ? b.papel : "convidado";
    const mensagem = papel === "convidado" ? null : h.limparTexto(b.mensagem, 800);
    if (!familia) return h.json({ erro: "familia_obrigatoria" }, 400);
    const teto = TETO_TIPO[tipo];
    const lot = await calcularLotacao(env, ev);
    if (lot.livres - teto < 0 && b.forcar !== true) return h.json({ erro: "lotacao", livres: lot.livres, teto, mensagem: `Restam ${lot.livres} assentos livres e este convite reserva ${teto}.` }, 409);
    let codigo;
    for (let i = 0; i < 5; i++) {
      codigo = novoCodigo();
      if (!(await env.DB.prepare("SELECT 1 FROM convites WHERE codigo = ?").bind(codigo).first())) break;
    }
    const agora = h.agoraISO();
    await env.DB.prepare("INSERT INTO convites (codigo, familia, tipo, papel, mensagem, teto, prazo, criado_em, atualizado_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(codigo, familia, tipo, papel, mensagem, teto, prazoParaNovo(ev), agora, agora).run();
    return h.json({ ok: true, codigo });
  }

  if (p === "/api/admin/casamento/convite/editar" && req.method === "POST") {
    const b = await corpo();
    const c = await env.DB.prepare("SELECT * FROM convites WHERE codigo = ?").bind(b.codigo).first();
    if (!c) return h.json({ erro: "convite_nao_encontrado" }, 404);
    const novo = { ...c };
    if (b.familia !== undefined) novo.familia = h.limparTexto(b.familia, 100) || c.familia;
    if (b.papel !== undefined && PAPEIS.has(b.papel)) novo.papel = b.papel;
    if (b.mensagem !== undefined) novo.mensagem = novo.papel === "convidado" ? null : h.limparTexto(b.mensagem, 800);
    if (b.tipo !== undefined && TETO_TIPO[b.tipo]) novo.tipo = b.tipo;
    if (b.prazo !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(b.prazo)) novo.prazo = b.prazo;
    if (b.teto !== undefined) {
      const t = parseInt(b.teto, 10);
      if (!Number.isFinite(t) || t < lerPessoas(c.pessoas).length || t > 15) return h.json({ erro: "teto_invalido", mensagem: "O total não pode ser menor que o número de pessoas já confirmadas." }, 400);
      novo.teto = t;
    }
    if (b.reabrir === true && c.status === "recusado") { novo.status = "pendente"; novo.teto = Math.max(novo.teto, 1); }
    if (b.arquivado === true) novo.arquivado = 1;
    const delta = (novo.arquivado ? 0 : novo.teto) - (c.arquivado ? 0 : c.teto);
    if (delta > 0 && b.forcar !== true) {
      const lot = await calcularLotacao(env, ev);
      if (lot.livres - delta < 0) return h.json({ erro: "lotacao", livres: lot.livres, mensagem: `Restam ${lot.livres} assentos livres e a mudança usa mais ${delta}.` }, 409);
    }
    await env.DB.prepare("UPDATE convites SET familia = ?, papel = ?, mensagem = ?, tipo = ?, prazo = ?, teto = ?, status = ?, arquivado = ?, atualizado_em = ? WHERE codigo = ?")
      .bind(novo.familia, novo.papel, novo.mensagem, novo.tipo, novo.prazo, novo.teto, novo.status, novo.arquivado, h.agoraISO(), c.codigo).run();
    return h.json({ ok: true });
  }

  if (p === "/api/admin/casamento/pedido" && req.method === "POST") {
    const b = await corpo();
    const ped = await env.DB.prepare("SELECT p.*, c.teto, c.prazo, c.status AS c_status FROM pedidos p JOIN convites c ON c.codigo = p.codigo WHERE p.id = ? AND p.status = 'pendente'").bind(parseInt(b.id, 10)).first();
    if (!ped) return h.json({ erro: "pedido_nao_encontrado" }, 404);
    if (b.aprovar === true) {
      const delta = ped.quantidade - ped.teto;
      const lot = await calcularLotacao(env, ev);
      if (delta > 0 && lot.livres - delta < 0 && b.forcar !== true) return h.json({ erro: "lotacao", livres: lot.livres, mensagem: `Restam ${lot.livres} assentos livres e o pedido usa mais ${delta}.` }, 409);
      const prazo = ped.prazo < ev.prazo_final ? ev.prazo_final : ped.prazo;
      await env.DB.batch([
        env.DB.prepare("UPDATE convites SET teto = ?, prazo = ?, status = CASE WHEN status = 'recusado' THEN 'pendente' ELSE status END, atualizado_em = ? WHERE codigo = ?").bind(ped.quantidade, prazo, h.agoraISO(), ped.codigo),
        env.DB.prepare("UPDATE pedidos SET status = 'aprovado', resolvido_em = ? WHERE id = ?").bind(h.agoraISO(), ped.id),
      ]);
    } else {
      await env.DB.prepare("UPDATE pedidos SET status = 'recusado', resolvido_em = ? WHERE id = ?").bind(h.agoraISO(), ped.id).run();
    }
    return h.json({ ok: true });
  }

  if (p === "/api/admin/casamento/evento" && req.method === "POST") {
    const b = await corpo();
    const novo = { ...ev };
    for (const k of CAMPOS_TEXTO) if (typeof b[k] === "string") novo[k] = b[k].replace(/[\u0000-\u0008\u000b-\u001f\u007f<>]/g, "").trim().slice(0, 1200);
    for (const k of CAMPOS_DATA) if (typeof b[k] === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b[k])) novo[k] = b[k];
    if (b.staff !== undefined) novo.staff = Math.max(0, Math.min(30, parseInt(b.staff, 10) || 0));
    if (b.lotacao !== undefined) novo.lotacao = Math.max(1, Math.min(1000, parseInt(b.lotacao, 10) || 100));
    if (b.fotos_teste !== undefined) novo.fotos_teste = b.fotos_teste === true;
    if (novo.mapa && !/^https:\/\//.test(novo.mapa)) novo.mapa = "";
    novo.whatsapp = String(novo.whatsapp || "").replace(/\D/g, "").slice(0, 15);
    await env.DB.prepare("INSERT INTO config (chave, valor) VALUES ('evento', ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor").bind(JSON.stringify(novo)).run();
    return h.json({ ok: true, evento: novo });
  }

  if (p === "/api/admin/casamento/moderacao" && req.method === "POST") {
    const b = crypto.getRandomValues(new Uint8Array(9));
    const senha = [...b].map((x) => ALFABETO[x % ALFABETO.length]).join("").replace(/(.{3})(?=.)/g, "$1-");
    await env.DB.prepare("INSERT INTO config (chave, valor) VALUES ('moderacao', ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor").bind(await h.sha256Hex("mod|" + senha)).run();
    return h.json({ ok: true, senha });
  }

  // ---- lista de presentes
  if (p === "/api/admin/casamento/presentes" && req.method === "GET") {
    const agora = h.agoraISO();
    const itens = (await env.DB.prepare(`SELECT i.*, (${SQL_OCUPADAS}) AS ocupadas FROM itens i ORDER BY i.ativo DESC, i.ordem, i.id`).bind(agora).all()).results;
    const escolhas = (await env.DB.prepare(
      `SELECT p.*, i.nome AS item_nome, c.familia, (SELECT COUNT(*) FROM pagamentos g WHERE g.txid = p.txid) AS pagos
         FROM presentes p JOIN itens i ON i.id = p.item_id LEFT JOIN convites c ON c.codigo = p.codigo
        WHERE p.status IN ('reservado','pago') OR (p.status = 'pendente' AND p.expira_em > ?) ORDER BY p.id DESC`
    ).bind(agora).all()).results;
    const tot = await env.DB.prepare(
      "SELECT COALESCE(SUM(p.valor_centavos - p.devolvido_centavos),0) AS c, COUNT(*) AS n FROM pagamentos p JOIN cobrancas c ON c.txid = p.txid WHERE c.tipo = 'presente'"
    ).first();
    return h.json({ itens: itens.map((i) => ({ ...i, valor_cota: valorCota(i) })), escolhas, total_pix_centavos: tot?.c || 0, pix_pagos: tot?.n || 0 });
  }

  if (p === "/api/admin/casamento/item" && req.method === "POST") {
    const b = await corpo();
    const nome = h.limparTexto(b.nome, 120);
    const valor = Math.round(Number(String(b.valor).replace(",", ".")) * 100);
    const cotas = Math.max(1, Math.min(200, parseInt(b.cotas, 10) || 1));
    if (!nome || !Number.isFinite(valor) || valor < 100) return h.json({ erro: "dados_invalidos", mensagem: "Informe nome e valor (mínimo R$ 1)." }, 400);
    const url = (s) => { const t = h.limparTexto(s, 600); return t && /^https:\/\//.test(t) ? t : null; };
    const campos = [nome, h.limparTexto(b.descricao, 400), h.limparTexto(b.cor, 80), h.limparTexto(b.voltagem, 20), url(b.link), url(b.foto), valor, cotas, parseInt(b.ordem, 10) || 0, b.ativo === false ? 0 : 1];
    if (b.id) {
      const id = parseInt(b.id, 10);
      const ocup = await env.DB.prepare(`SELECT (${SQL_OCUPADAS.replace("i.id", "?")}) AS n`).bind(id, h.agoraISO()).first();
      if (cotas < (ocup?.n || 0)) return h.json({ erro: "cotas_em_uso", mensagem: `Já há ${ocup.n} cota(s) escolhida(s); não dá para reduzir abaixo disso.` }, 409);
      await env.DB.prepare("UPDATE itens SET nome = ?, descricao = ?, cor = ?, voltagem = ?, link = ?, foto = ?, valor_centavos = ?, cotas = ?, ordem = ?, ativo = ? WHERE id = ?").bind(...campos, id).run();
      return h.json({ ok: true, id });
    }
    const r = await env.DB.prepare("INSERT INTO itens (nome, descricao, cor, voltagem, link, foto, valor_centavos, cotas, ordem, ativo, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").bind(...campos, h.agoraISO()).run();
    return h.json({ ok: true, id: r.meta.last_row_id });
  }

  if (p === "/api/admin/casamento/mensagens" && req.method === "GET") {
    const recados = (await env.DB.prepare("SELECT r.*, c.familia FROM recados r LEFT JOIN convites c ON c.codigo = r.codigo ORDER BY r.id DESC").all()).results;
    const presentes = (await env.DB.prepare(
      `SELECT p.id, p.nome, p.mensagem, p.criado_em, p.modo, p.status, i.nome AS item_nome, c.familia FROM presentes p JOIN itens i ON i.id = p.item_id LEFT JOIN convites c ON c.codigo = p.codigo
        WHERE p.mensagem IS NOT NULL AND p.mensagem <> '' AND (p.status IN ('reservado','pago') OR (p.status = 'pendente' AND p.expira_em > ?)) ORDER BY p.id DESC`
    ).bind(h.agoraISO()).all()).results;
    return h.json({ recados, presentes });
  }

  if (p === "/api/admin/casamento/recado/ocultar" && req.method === "POST") {
    const b = await corpo();
    const r = await env.DB.prepare("UPDATE recados SET oculto = ? WHERE id = ?").bind(b.oculto === false ? 0 : 1, parseInt(b.id, 10)).run();
    return h.json({ ok: r.meta.changes === 1 });
  }

  if (p === "/api/admin/casamento/presente/cancelar" && req.method === "POST") {
    const b = await corpo();
    const r = await env.DB.prepare("UPDATE presentes SET status = 'cancelado' WHERE id = ? AND status = 'reservado'").bind(parseInt(b.id, 10)).run();
    return h.json({ ok: r.meta.changes === 1 });
  }

  return h.json({ erro: "rota_desconhecida" }, 404);
}

// ---------------------------------------------------------------- roteador
export async function rotaCasamento(req, env, ctx, h, p) {
  let m;
  if ((m = p.match(/^\/api\/convite\/([A-Za-z0-9]{8})$/)) && req.method === "GET") return rotaConviteGet(env, h, m[1].toUpperCase());
  if ((m = p.match(/^\/api\/convite\/([A-Za-z0-9]{8})\/responder$/)) && req.method === "POST") return rotaConviteResponder(req, env, ctx, h, m[1].toUpperCase());
  if ((m = p.match(/^\/api\/convite\/([A-Za-z0-9]{8})\/pedido$/)) && req.method === "POST") return rotaConvitePedido(req, env, ctx, h, m[1].toUpperCase());
  if (p === "/api/presentes" && req.method === "GET") return rotaPresentesGet(env, h, String(new URL(req.url).searchParams.get("c") || "").toUpperCase());
  if (p === "/api/presentes/reservar" && req.method === "POST") return rotaReservar(req, env, ctx, h);
  if (p === "/api/presentes/cancelar" && req.method === "POST") return rotaCancelarReserva(req, env, ctx, h);
  if (p === "/api/presentes/pix" && req.method === "POST") return rotaPixPresente(req, env, ctx, h);
  if (p === "/api/recados" && req.method === "GET") return rotaRecadosGet(env, h, String(new URL(req.url).searchParams.get("c") || "").toUpperCase());
  if (p === "/api/recados" && req.method === "POST") return rotaRecadoPost(req, env, ctx, h);
  if (p === "/api/fotos/status" && req.method === "GET") {
    const ev = await lerEvento(env);
    return h.json({ aberto: fotosAbertas(ev), inicio: ev.fotos_inicio, fim: ev.fotos_fim, disponivel: Boolean(env.FOTOS) }, 200, { "Cache-Control": "no-store" });
  }
  if (p === "/api/fotos" && req.method === "POST") return rotaFotoEnviar(req, env, h);
  if (p === "/api/fotos/mural" && req.method === "GET") {
    const r = await env.DB.prepare("SELECT id, nome, criado_em FROM fotos WHERE status = 'aprovada' ORDER BY criado_em DESC LIMIT 1000").all();
    return h.json({ fotos: r.results }, 200, { "Cache-Control": "public, max-age=30" });
  }
  if ((m = p.match(/^\/api\/fotos\/arquivo\/([a-f0-9]{32})$/)) && req.method === "GET") return rotaFotoArquivo(req, env, h, m[1]);
  if (p.startsWith("/api/moderacao/")) return rotaModeracao(req, env, h, p);
  if (p.startsWith("/api/admin/casamento/")) {
    if (!h.admin(req, env)) return h.json({ erro: "nao_autorizado" }, 401);
    return rotaAdminCasamento(req, env, ctx, h, p);
  }
  return null;
}

export const _casamento = { hojeBR, calcularLotacao, somarDias, novoCodigo, RE_CODIGO };
