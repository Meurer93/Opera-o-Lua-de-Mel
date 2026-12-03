// Teste de integração LOCAL do backend contra uma Efí SIMULADA.
// Nada aqui toca a Efí real nem cria pagamentos reais: serve para validar a lógica
// (criação de cobrança, confirmação só via API, idempotência, webhook com HMAC,
// devolução, conciliação). Executar: npm test
import http from "node:http";
import { spawn } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const MOCK_PORT = 18787, API_PORT = 18788;
const CHAVE = "chave-teste-0000";
const cobs = new Map();
let tokenCalls = 0;

const mock = http.createServer(async (req, res) => {
  let body = "";
  for await (const c of req) body += c;
  const send = (s, d) => { res.writeHead(s, { "content-type": "application/json" }); res.end(JSON.stringify(d)); };
  const u = new URL(req.url, "http://x");
  if (u.pathname === "/oauth/token") {
    tokenCalls++;
    const ok = req.headers.authorization === "Basic " + Buffer.from("cid:csecret").toString("base64");
    return ok ? send(200, { access_token: "tok", expires_in: 3600 }) : send(401, {});
  }
  if (req.headers.authorization !== "Bearer tok") return send(401, {});
  let m;
  if ((m = u.pathname.match(/^\/v2\/cob\/([A-Za-z0-9]+)$/)) && req.method === "PUT") {
    const b = JSON.parse(body);
    if (b.chave !== CHAVE) return send(400, { nome: "chave" });
    const cob = { txid: m[1], status: "ATIVA", valor: b.valor, loc: { id: cobs.size + 1 }, pixCopiaECola: "000201COPIA" + m[1] };
    cobs.set(m[1], cob);
    return send(201, cob);
  }
  if ((m = u.pathname.match(/^\/v2\/loc\/(\d+)\/qrcode$/))) return send(200, { qrcode: "000201QR" + m[1], imagemQrcode: "data:image/png;base64,AAAA" });
  if ((m = u.pathname.match(/^\/v2\/cob\/([A-Za-z0-9]+)$/)) && req.method === "GET") {
    const c = cobs.get(m[1]);
    return c ? send(200, c) : send(404, {});
  }
  if (u.pathname === "/v2/pix") return send(200, { pix: [...cobs.values()].flatMap((c) => c.pix || []) });
  send(404, { nome: "rota" });
});

function pagar(txid, e2e, valor) {
  const c = cobs.get(txid);
  c.status = "CONCLUIDA";
  c.pix = [...(c.pix || []), { endToEndId: e2e, txid, chave: CHAVE, valor, horario: new Date().toISOString() }];
}

let falhas = 0;
const DEBUG = process.env.DEBUG_TEST;
const ok = (cond, msg) => { console.log(`${cond ? "✔" : "✘"} ${msg}`); if (!cond) falhas++; };
const api = (p, init = {}) => fetch(`http://127.0.0.1:${API_PORT}${p}`, init).then(async (r) => ({ s: r.status, d: await r.json().catch(() => null) }));

await new Promise((r) => mock.listen(MOCK_PORT, r));
const persist = mkdtempSync(join(tmpdir(), "lua-d1-"));
const vars = { EFI_BASE_URL: `http://127.0.0.1:${MOCK_PORT}`, EFI_CLIENT_ID: "cid", EFI_CLIENT_SECRET: "csecret", EFI_PIX_KEY: CHAVE, WEBHOOK_HMAC: "segredo-hmac", ADMIN_TOKEN: "adm", EFI_WEBHOOK_IPS: "", PIX_POR_IP_10MIN: "100" };
writeFileSync(".dev.vars", Object.entries(vars).map(([k, v]) => `${k}=${v}`).join("\n"));

// Cópia da configuração sem o certificado mTLS (que só existe no Cloudflare real).
writeFileSync("wrangler.test.toml", readFileSync("wrangler.toml", "utf8").replace(/\[\[mtls_certificates\]\][^\[]*/s, "").replace(/\[ai\][^\[]*/s, "").replace(/\[\[r2_buckets\]\][^\[]*/s, "") +
  '\n[[r2_buckets]]\nbinding = "FOTOS"\nbucket_name = "fotos-teste"\n\n[[send_email]]\nname = "EMAIL"\n');
const run = (args) => new Promise((res, rej) => { const p = spawn("npx", ["wrangler", ...args], { stdio: "inherit" }); p.on("exit", (c) => (c ? rej(new Error("falhou " + args.join(" "))) : res())); });
await run(["d1", "execute", "lua-de-mel", "--config", "wrangler.test.toml", "--local", "--persist-to", persist, "--file", "schema.sql"]);
await run(["d1", "execute", "lua-de-mel", "--config", "wrangler.test.toml", "--local", "--persist-to", persist, "--file", "casamento.sql"]);
const dev = spawn("npx", ["wrangler", "dev", "--config", "wrangler.test.toml", "--port", String(API_PORT), "--persist-to", persist, "--test-scheduled"], { stdio: ["ignore", "pipe", "pipe"], detached: true });
let log = ""; dev.stdout.on("data", (d) => (log += d)); dev.stderr.on("data", (d) => (log += d));
for (let i = 0; i < 90; i++) { try { if ((await api("/api/saude")).s === 200) break; } catch {} await new Promise((r) => setTimeout(r, 1000)); }

try {
  let r = await api("/api/total");
  if (DEBUG) console.log("DEBUG total:", r.s, JSON.stringify(r.d));
  ok(r.s === 200 && r.d.totalCentavos === 0, "total inicial é zero");

  r = await api("/api/pix", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ valor: 0.5 }) });
  ok(r.s === 400, "rejeita valor abaixo do mínimo");

  r = await api("/api/pix", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ valor: 150.5, nome: "Tia <b>Ana</b>", mensagem: "Felicidades" }) });
  ok(r.s === 200 && /^[a-f0-9]{32}$/.test(r.d.txid) && r.d.copiaECola.startsWith("000201"), "cria cobrança e devolve copia-e-cola");
  const tx = r.d.txid;
  ok(cobs.get(tx).valor.original === "150.50", "envia valor.original no formato da Efí (150.50)");

  r = await api(`/api/pix/${tx}`);
  ok(r.d.status === "ATIVA" && r.d.pago === false, "QR aberto NÃO conta como pago");
  ok((await api("/api/total")).d.totalCentavos === 0, "total continua zero com cobrança apenas aberta");

  pagar(tx, "E00000000202611191234abcdef", "150.50");
  await new Promise((r) => setTimeout(r, 4200));
  r = await api(`/api/pix/${tx}`);
  ok(r.d.status === "CONCLUIDA" && r.d.pago, "confirma pagamento consultando a API");
  ok((await api("/api/total")).d.totalCentavos === 15050, "total = R$ 150,50");

  // webhook: HMAC errado
  r = await fetch(`http://127.0.0.1:${API_PORT}/api/webhook/efi?hmac=errado&ignorar=`, { method: "POST", body: "{}" });
  ok(r.status === 403, "webhook com HMAC inválido é rejeitado");

  // webhook forjado: corpo diz que pagou, mas a API não confirma
  const r2 = await api("/api/pix", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ valor: 1000 }) });
  const tx2 = r2.d.txid;
  r = await fetch(`http://127.0.0.1:${API_PORT}/api/webhook/efi?hmac=segredo-hmac&ignorar=`, { method: "POST", body: JSON.stringify({ pix: [{ txid: tx2, endToEndId: "EFALSO", valor: "1000.00" }] }) });
  await new Promise((r) => setTimeout(r, 800));
  ok(r.status === 200 && (await api("/api/total")).d.totalCentavos === 15050, "webhook forjado não altera o total (reconsulta a API)");

  // webhook legítimo repetido 2x → conta uma vez só
  pagar(tx2, "E00000000202611191234zzzzzz", "1000.00");
  for (let i = 0; i < 2; i++) await fetch(`http://127.0.0.1:${API_PORT}/api/webhook/efi?hmac=segredo-hmac&ignorar=`, { method: "POST", body: JSON.stringify({ pix: [{ txid: tx2 }] }) });
  await new Promise((r) => setTimeout(r, 1000));
  ok((await api("/api/total")).d.totalCentavos === 115050, "webhook duplicado é contado uma única vez");

  // devolução
  cobs.get(tx2).pix[0].devolucoes = [{ status: "DEVOLVIDO", valor: "200.00" }];
  r = await api("/api/admin/conciliar", { method: "POST", headers: { Authorization: "Bearer adm" } });
  // tx2 já está CONCLUIDA localmente; força reprocesso via webhook
  await fetch(`http://127.0.0.1:${API_PORT}/api/webhook/efi?hmac=segredo-hmac&ignorar=`, { method: "POST", body: JSON.stringify({ pix: [{ txid: tx2 }] }) });
  await new Promise((r) => setTimeout(r, 800));
  ok((await api("/api/total")).d.totalCentavos === 95050, "devolução é descontada do total");

  // conciliação via cron: cobrança paga sem ninguém consultando
  const r3 = await api("/api/pix", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ valor: 50 }) });
  pagar(r3.d.txid, "E0000000020261119cron0001", "50.00");
  await fetch(`http://127.0.0.1:${API_PORT}/__scheduled?cron=*/5+*+*+*+*`);
  await new Promise((r) => setTimeout(r, 1500));
  ok((await api("/api/total")).d.totalCentavos === 100050, "cron de conciliação registra pagamento sem visitante na página");

  // ---- mural de agradecimentos (consentimento)
  const criar = (b) => api("/api/pix", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) });
  const mPub = await criar({ valor: 20, nome: "Vó Maria", mensagem: "Sejam felizes!", publico: true });
  const mPriv = await criar({ valor: 20, nome: "Tio Zé", mensagem: "Só pro casal", publico: false });
  const mAnon = await criar({ valor: 20, publico: true });
  const mNaoPago = await criar({ valor: 20, nome: "Prima Ana", publico: true });
  [mPub, mPriv, mAnon].forEach((x, k) => pagar(x.d.txid, "E0000MURAL" + k, "20.00"));
  for (const x of [mPub, mPriv, mAnon]) await fetch(`http://127.0.0.1:${API_PORT}/api/webhook/efi?hmac=segredo-hmac&ignorar=`, { method: "POST", body: JSON.stringify({ pix: [{ txid: x.d.txid }] }) });
  await new Promise((r) => setTimeout(r, 1200));
  r = await api("/api/mural");
  const nomes = (r.d.mensagens || []).map((m) => m.nome);
  ok(nomes.includes("Vó Maria"), "mural mostra quem autorizou e pagou");
  ok(!nomes.includes("Tio Zé"), "mural NÃO mostra quem não autorizou");
  ok(!nomes.includes("Prima Ana"), "mural NÃO mostra cobrança não paga");
  ok(nomes.length === 1 && !JSON.stringify(r.d).includes("valor"), "anônimo não aparece e mural não expõe valores");
  r = await api("/api/admin/ocultar", { method: "POST", headers: { Authorization: "Bearer adm", "content-type": "application/json" }, body: JSON.stringify({ txid: mPub.d.txid }) });
  ok(r.d.ok && (await api("/api/mural")).d.mensagens.length === 0, "admin consegue ocultar mensagem do mural");

  // ---- mensagens sem Pix (caixinha da festa)
  const totalAntesMsg = (await api("/api/total")).d.totalCentavos;
  r = await api("/api/mensagem", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ nome: "Primo Léo", mensagem: "Coloquei 50 reais na caixinha!", publico: true }) });
  ok(r.s === 200, "deixa mensagem sem Pix");
  await api("/api/mensagem", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ nome: "Vizinha", mensagem: "Só para vocês", publico: false }) });
  ok((await api("/api/total")).d.totalCentavos === totalAntesMsg, "mensagem sem Pix NÃO faz o carrinho andar");
  r = await api("/api/mural");
  ok(r.d.mensagens.some((m) => m.nome === "Primo Léo") && !r.d.mensagens.some((m) => m.nome === "Vizinha"), "mural mostra mensagem pública sem Pix e esconde a privada");
  r = await api("/api/admin/mensagem", { method: "POST", headers: { Authorization: "Bearer adm", "content-type": "application/json" }, body: JSON.stringify({ nome: "Tia Rosa", mensagem: "Envelope da festa", publico: true, valor: 0 }) });
  ok(r.s === 200 && r.d.total.centavos === totalAntesMsg, "casal lança envelope pelo painel sem mexer no total");
  r = await api("/api/admin/pagamentos", { headers: { Authorization: "Bearer adm" } });
  const idMsg = r.d.mensagens.find((m) => m.nome === "Primo Léo").id;
  await api("/api/admin/mensagem/ocultar", { method: "POST", headers: { Authorization: "Bearer adm", "content-type": "application/json" }, body: JSON.stringify({ id: idMsg }) });
  ok(!(await api("/api/mural")).d.mensagens.some((m) => m.nome === "Primo Léo") && r.d.mensagens.length === 3, "casal esconde mensagem sem Pix; painel lista todas");

  // ---- filtro de mensagens negativas (sem IA no teste local: só a lista de palavras)
  const AH = { Authorization: "Bearer adm", "content-type": "application/json" };
  await api("/api/mensagem", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ nome: "Anônimo", mensagem: "Esse noivo é um 0tário", publico: true }) });
  r = await api("/api/mural");
  ok(!r.d.mensagens.some((m) => m.nome === "Anônimo"), "mensagem com ofensa fica retida (não vai ao mural)");
  r = await api("/api/admin/pagamentos", { headers: AH });
  const retida = r.d.mensagens.find((m) => m.nome === "Anônimo");
  ok(retida && retida.moderacao === "pendente" && /otario/.test(retida.motivo), "painel mostra a mensagem retida e o motivo");
  await api("/api/admin/moderar", { method: "POST", headers: AH, body: JSON.stringify({ tabela: "lua", id: retida.id, status: "ok" }) });
  ok((await api("/api/mural")).d.mensagens.some((m) => m.nome === "Anônimo"), "casal aprova e a mensagem aparece");
  const pxNeg = await criar({ valor: 5, nome: "Fulano", mensagem: "Dou 6 meses pra esse casamento", publico: true });
  pagar(pxNeg.d.txid, "E0000NEG01", "5.00");
  await fetch(`http://127.0.0.1:${API_PORT}/api/webhook/efi?hmac=segredo-hmac&ignorar=`, { method: "POST", body: JSON.stringify({ pix: [{ txid: pxNeg.d.txid }] }) });
  await new Promise((r) => setTimeout(r, 1500));
  ok(!(await api("/api/mural")).d.mensagens.some((m) => m.nome === "Fulano"), "Pix com mensagem negativa: dinheiro conta, mensagem fica retida");
  r = await api("/api/admin/pagamentos", { headers: AH });
  ok(r.d.pagamentos.some((p) => p.txid === pxNeg.d.txid && p.moderacao === "pendente"), "painel marca o Pix com mensagem retida");

  r = await api("/api/admin/pagamentos");
  ok(r.s === 401, "rota admin exige token");
  r = await api("/api/admin/pagamentos", { headers: { Authorization: "Bearer adm" } });
  ok(r.s === 200 && r.d.pagamentos.length === 7 && r.d.pagamentos.some((p) => p.nome === "Tia bAna/b") && r.d.pagamentos.some((p) => p.nome === "Tio Zé" && p.publico === 0), "histórico completo para o admin (inclui mensagens privadas) e texto saneado");

  r = await api("/api/admin/ajuste", { method: "POST", headers: { Authorization: "Bearer adm", "content-type": "application/json" }, body: JSON.stringify({ valor: 300, descricao: "Presente em dinheiro na festa" }) });
  ok(r.s === 200 && r.d.total.centavos === 136550, "ajuste manual soma no total");
  ok(tokenCalls === 1, `token OAuth reutilizado (chamadas: ${tokenCalls})`);

  // ================= CASAMENTO =================
  const A = { Authorization: "Bearer adm", "content-type": "application/json" };
  const post = (p, b, h = { "content-type": "application/json" }) => api(p, { method: "POST", headers: h, body: JSON.stringify(b) });
  r = await post("/api/admin/casamento/convite", { familia: "Família Silva", tipo: "padrao" }, { "content-type": "application/json" });
  ok(r.s === 401, "criar convite exige senha do casal");
  r = await post("/api/admin/casamento/convite", { familia: "Família Silva", tipo: "padrao", papel: "convidado", mensagem: "ignorada" }, A);
  const cod = r.d.codigo;
  ok(r.s === 200 && /^[A-HJ-NP-Z2-9]{8}$/.test(cod), "casal gera convite com código");
  r = await api(`/api/convite/${cod}`);
  ok(r.s === 200 && r.d.teto === 4 && r.d.status === "pendente" && r.d.mensagem === null && r.d.prazo === "2027-04-05", "convite padrão: 4 lugares, prazo 05/04, sem mensagem personalizada para convidado comum");
  ok(!("emails" in r.d.evento) && !("envio_endereco" in r.d.evento) && r.d.evento.horario === "", "página do convite não expõe e-mails; horário vazio para teste");
  r = await api(`/api/convite/ZZZZZZZZ`);
  ok(r.s === 404, "código inexistente dá 404");
  r = await api("/api/admin/casamento/resumo", { headers: A });
  ok(r.d.lotacao.ocupado === 11 && r.d.lotacao.pendentes === 4 && r.d.lotacao.staff === 7, "lotação: staff 7 + 4 reservados do pendente = 11");

  const resp = (b) => post(`/api/convite/${cod}/responder`, b);
  r = await resp({ acao: "confirmar", pessoas: ["A", "B", "C", "D", "E"] });
  ok(r.s === 409 && /fale com os noivos/.test(r.d.mensagem), "5ª pessoa: pede cordialmente para falar com os noivos");
  r = await resp({ acao: "confirmar", pessoas: ["Ana Silva", "João Silva"], criancas: 1 });
  ok(r.s === 200 && r.d.teto === 2, "confirma 2 pessoas + 1 criança de colo");
  r = await api("/api/admin/casamento/resumo", { headers: A });
  ok(r.d.lotacao.confirmados === 2 && r.d.lotacao.criancas === 1 && r.d.lotacao.ocupado === 9, "assentos liberados ao confirmar menos; criança de colo não ocupa assento");
  r = await resp({ acao: "confirmar", pessoas: ["Ana Silva", "João Silva", "Pedro"] });
  ok(r.s === 409, "depois de confirmar 2, incluir a 3ª exige pedido ao casal");
  r = await resp({ acao: "confirmar", pessoas: ["Ana Silva", "Maria Silva"] });
  ok(r.s === 200, "substituir pessoa é permitido");
  r = await post(`/api/convite/${cod}/pedido`, { quantidade: 4, motivo: "Filhos vão" });
  ok(r.s === 200 && (await api(`/api/convite/${cod}`)).d.pedido_pendente === 4, "família pede 4 lugares");
  r = await api("/api/admin/casamento/resumo", { headers: A });
  const ped = r.d.pedidos[0];
  r = await post("/api/admin/casamento/pedido", { id: ped.id, aprovar: true }, A);
  ok(r.s === 200 && (await api(`/api/convite/${cod}`)).d.teto === 4, "casal aprova o pedido");
  r = await resp({ acao: "confirmar", pessoas: ["Ana Silva", "Maria Silva", "Pedro", "Lia"] });
  ok(r.s === 200, "família completa os 4 após aprovação");
  r = await resp({ acao: "recusar" });
  r = await api(`/api/convite/${cod}`);
  ok(r.d.status === "recusado" && r.d.teto === 0, "cancelar presença libera todos os assentos");

  r = await post("/api/admin/casamento/evento", { lotacao: 12, horario: "10h", emails: "a@b.com" }, A);
  r = await post("/api/admin/casamento/convite", { familia: "Família Grande", tipo: "grande" }, A);
  ok(r.s === 409 && r.d.livres === 5, "bloqueia convite que ultrapassa a lotação (staff 7 + 7 > 12)");
  r = await post("/api/admin/casamento/convite", { familia: "Família Grande", tipo: "grande", forcar: true, papel: "padrinhos", mensagem: "Queridos padrinhos" }, A);
  const codG = r.d.codigo;
  r = await api(`/api/convite/${codG}`);
  ok(r.d.teto === 7 && r.d.mensagem === "Queridos padrinhos" && r.d.evento.horario === "10h", "forçar emite mesmo assim; padrinhos têm mensagem personalizada; horário editável");
  await post("/api/admin/casamento/evento", { lotacao: 100, horario: "" }, A);

  // ---- presentes
  r = await post("/api/admin/casamento/item", { nome: "Jogo de toalhas", cor: "Verde", valor: "200", cotas: 1, link: "https://produto.mercadolivre.com.br/x" }, A);
  const itC = r.d.id;
  r = await post("/api/admin/casamento/item", { nome: "Geladeira", voltagem: "220V", valor: "1000", cotas: 10 }, A);
  const itK = r.d.id;
  r = await api(`/api/presentes?c=XXXXXXXX`);
  ok(r.s === 404, "lista de presentes exige link de convite");
  r = await api(`/api/presentes?c=${cod}`);
  ok(r.s === 200 && r.d.itens.length === 2 && r.d.itens.find((i) => i.id === itK).valor_cota === 10000, "lista mostra itens e valor da cota (R$ 100)");
  r = await post("/api/presentes/reservar", { c: cod, item_id: itK });
  ok(r.s === 400, "item por cotas não pode ser reservado (só Pix)");
  r = await post("/api/presentes/reservar", { c: cod, item_id: itC, entrega: "envio", mensagem: "Com carinho" });
  ok(r.s === 200 && /88201-570/.test(r.d.envio_endereco), "reserva item comum e mostra endereço ao escolher envio");
  r = await post("/api/presentes/reservar", { c: codG, item_id: itC });
  ok(r.s === 409, "item já reservado não pode ser escolhido de novo");
  r = await post("/api/presentes/pix", { c: codG, item_id: itC });
  ok(r.s === 409, "nem pago por Pix");
  r = await api(`/api/presentes?c=${codG}`);
  ok(r.d.itens.find((i) => i.id === itC).cotas_livres === 0 && !JSON.stringify(r.d).includes("Família Silva"), "outros veem só 'já escolhido', sem saber quem");
  r = await post("/api/presentes/pix", { c: codG, item_id: itK, cotas: 3, nome: "Tio Beto", mensagem: "Para a geladeira!" });
  const txP = r.d.txid;
  ok(r.s === 200 && cobs.get(txP).valor.original === "300.00", "Pix de 3 cotas = R$ 300");
  r = await post("/api/presentes/pix", { c: cod, item_id: itK, cotas: 8 });
  ok(r.s === 409, "cotas pendentes ficam seguras (8 > 7 livres)");
  const totalAntes = (await api("/api/total")).d.totalCentavos;
  pagar(txP, "E0000PRESENTE01", "300.00");
  r = await api(`/api/pix/${txP}`);
  ok(r.d.pago === true, "Pix do presente confirmado pela API");
  ok((await api("/api/total")).d.totalCentavos === totalAntes, "dinheiro do presente NÃO entra na estrada");
  ok(!(await api("/api/mural")).d.mensagens.some((m) => m.nome === "Tio Beto"), "presente não aparece no mural da estrada");
  r = await api("/api/admin/casamento/presentes", { headers: A });
  ok(r.d.total_pix_centavos === 30000 && r.d.escolhas.some((e) => e.status === "pago" && e.familia === "Família Grande" && e.mensagem === "Para a geladeira!"), "painel mostra quem deu o quê, mensagem e total separado");
  r = await api("/api/admin/pagamentos", { headers: A });
  ok(!r.d.pagamentos.some((p) => p.txid === txP), "painel da estrada não lista Pix de presente");
  r = await post("/api/presentes/cancelar", { c: codG, id: 1 });
  ok(r.s === 400, "família não cancela reserva de outra");
  r = await post("/api/presentes/cancelar", { c: cod, id: 1 });
  ok(r.s === 200 && (await api(`/api/presentes?c=${codG}`)).d.itens.find((i) => i.id === itC).cotas_livres === 1, "cancelar reserva devolve item à lista");

  // ---- recados (mural)
  r = await post("/api/recados", { c: "XXXXXXXX", mensagem: "oi" });
  ok(r.s === 404, "mural de recados exige link de convite");
  r = await post("/api/recados", { c: cod, nome: "Tia Ana", mensagem: "Que Deus abençoe <b>vocês</b>!" });
  ok(r.s === 200, "família que não vai deixa recado público");
  r = await post("/api/recados", { c: codG, nome: "Tio Beto", mensagem: "Só para os noivos", publico: false });
  r = await api(`/api/recados?c=${codG}`);
  ok(r.d.recados.length === 3 && r.d.recados[0].nome === "Tia Ana" && !r.d.recados[0].mensagem.includes("<") && r.d.privados === 1 && !r.d.recados.some((x) => x.mensagem === "Só para os noivos"), "mural mostra só recados públicos e saneados");
  ok(r.d.recados.some((x) => x.mensagem === "Para a geladeira!" && x.nome === "Tio Beto") && !JSON.stringify(r.d).includes("Geladeira"), "mensagem do presente vai ao mural sem revelar o presente");
  ok(r.d.recados.some((x) => x.mensagem === "Com carinho"), "mensagem de reserva também vai ao mural");
  r = await api("/api/admin/casamento/mensagens", { headers: A });
  ok(r.d.recados.length === 4 && r.d.presentes.some((x) => x.mensagem === "Para a geladeira!"), "painel junta recados e mensagens dos presentes");
  await post("/api/admin/casamento/recado/ocultar", { id: r.d.recados.find((x) => x.nome === "Tia Ana").id }, A);
  ok((await api(`/api/recados?c=${cod}`)).d.recados.length === 2, "casal pode esconder recado do mural");

  // filtro no mural de recados
  await post("/api/recados", { c: cod, nome: "Primo", mensagem: "Pedir dinheiro é muita cara de pau" });
  r = await api(`/api/recados?c=${cod}`);
  ok(!r.d.recados.some((x) => x.nome === "Primo"), "recado negativo fica retido no mural do convite");
  r = await api("/api/admin/casamento/mensagens", { headers: A });
  const recRetido = r.d.recados.find((x) => x.nome === "Primo");
  ok(recRetido && recRetido.moderacao === "pendente", "painel do casamento mostra recado retido");
  await post("/api/admin/moderar", { tabela: "recado", id: recRetido.id, status: "ok" }, A);
  ok((await api(`/api/recados?c=${cod}`)).d.recados.some((x) => x.nome === "Primo"), "casal aprova recado retido");

  // ---- fotos
  const jpg = new Uint8Array([255, 216, 255, 224, 0, 16, 74, 70, 73, 70, 0, 1, 255, 217]);
  const foto = (h = {}) => fetch(`http://127.0.0.1:${API_PORT}/api/fotos`, { method: "POST", headers: { "content-type": "image/jpeg", "x-consentimento": "1", "x-nome": encodeURIComponent("Prima Júlia"), ...h }, body: jpg }).then(async (x) => ({ s: x.status, d: await x.json() }));
  r = await foto();
  ok(r.s === 403, "envio de fotos fechado antes do dia");
  await post("/api/admin/casamento/evento", { fotos_teste: true }, A);
  r = await foto({ "x-consentimento": "0" });
  ok(r.s === 400, "foto sem consentimento LGPD é recusada");
  r = await foto();
  const fid = r.d.id;
  ok(r.s === 200 && fid, "convidado envia foto (modo teste)");
  ok((await api("/api/fotos/mural")).d.fotos.length === 0, "foto não aparece antes da moderação");
  r = await fetch(`http://127.0.0.1:${API_PORT}/api/fotos/arquivo/${fid}`);
  ok(r.status === 401, "arquivo de foto pendente não é público");
  r = await post("/api/admin/casamento/moderacao", {}, A);
  const senhaMod = r.d.senha;
  const M = { Authorization: "Bearer " + senhaMod, "content-type": "application/json" };
  r = await api("/api/moderacao/fotos", { headers: { Authorization: "Bearer errada" } });
  ok(r.s === 401, "moderação exige senha");
  r = await api("/api/moderacao/fotos", { headers: M });
  ok(r.s === 200 && r.d.fotos.length === 1 && r.d.fotos[0].nome === "Prima Júlia", "moderador vê fotos pendentes");
  r = await api("/api/admin/casamento/resumo", { headers: M });
  ok(r.s === 401, "senha do moderador não abre o painel do casal");
  r = await post("/api/moderacao/decidir", { id: fid, status: "aprovada" }, M);
  ok(r.d.ok && (await api("/api/fotos/mural")).d.fotos.length === 1, "foto aprovada vai para o mural");
  r = await fetch(`http://127.0.0.1:${API_PORT}/api/fotos/arquivo/${fid}`);
  ok(r.status === 200 && (await r.arrayBuffer()).byteLength === jpg.length, "foto aprovada é servida publicamente");
  r = await api("/api/admin/eventos", { headers: A });
  const errosEmail = r.d.filter((e) => e.tipo === "erro_email");
  ok(errosEmail.length === 0, "avisos por e-mail montados sem erro" + (errosEmail[0] ? ": " + errosEmail[0].detalhe : ""));
} finally {
  try { process.kill(-dev.pid, "SIGTERM"); } catch { dev.kill("SIGTERM"); }
  rmSync("wrangler.test.toml", { force: true }); rmSync(".dev.vars", { force: true });
  mock.close();
}
if (falhas) { console.log(log.slice(-3000)); process.exit(1); }
console.log("\nTodos os testes passaram.");
process.exit(0);
