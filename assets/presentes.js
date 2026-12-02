// Lista de presentes (presentes.html?c=CODIGO)
(function () {
  "use strict";
  const C = window.CASA, { $, esc, brl } = C;
  const app = $("#app");
  const codigo = C.codigo();
  let d = null, filtro = "todos", poll = null;

  function cardItem(it) {
    const livre = it.cotas_livres > 0;
    const cotas = it.cotas > 1;
    const det = [it.cor && `Cor: ${it.cor}`, it.voltagem && it.voltagem].filter(Boolean).map((t) => `<span>${esc(t)}</span>`).join("");
    const foto = it.foto ? `<img class="foto" src="${esc(it.foto)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<div class="foto vazia" aria-hidden="true"></div>`;
    let corpo;
    if (!livre) corpo = `<div class="esgotado-selo">Já escolhido ♡</div>`;
    else if (cotas) {
      const usadas = it.cotas - it.cotas_livres;
      corpo = `<div class="barra-cotas" aria-hidden="true"><i style="width:${(usadas / it.cotas) * 100}%"></i></div>
        <small style="color:var(--suave)">${it.cotas_livres} de ${it.cotas} cotas disponíveis</small>
        <div class="botoes"><button class="btn" type="button" data-pix="${it.id}">Presentear cotas via Pix</button></div>`;
    } else {
      corpo = `<div class="botoes">
        <button class="btn" type="button" data-reservar="${it.id}">Vou comprar este presente</button>
        <button class="btn sec" type="button" data-pix="${it.id}">Presentear via Pix · ${brl(it.valor_centavos)}</button></div>`;
    }
    return `<article class="item${livre ? "" : " esgotado"}">${foto}<div class="corpo">
      <h3>${esc(it.nome)}</h3>
      ${det ? `<div class="det">${det}</div>` : ""}
      ${it.descricao ? `<p class="desc">${esc(it.descricao)}</p>` : ""}
      <div class="valor">${cotas ? `${brl(it.valor_cota)} <small>por cota · total ${brl(it.valor_centavos)}</small>` : brl(it.valor_centavos)}</div>
      ${it.link && livre ? `<a class="ver" href="${esc(it.link)}" target="_blank" rel="noopener">Ver o produto que escolhemos ↗</a>` : ""}
      ${corpo}</div></article>`;
  }

  function render() {
    const ws = C.whats(d.whatsapp, `Olá! Aqui é da ${d.familia}. Gostaria de dar um presente da lista pagando com cartão.`);
    const lista = d.itens.filter((i) => filtro === "todos" || (filtro === "disp" ? i.cotas_livres > 0 : filtro === "cotas" ? i.cotas > 1 : i.cotas === 1));
    lista.sort((a, b) => (b.cotas_livres > 0) - (a.cotas_livres > 0));
    const meus = d.meus.length ? `<section class="meus"><h2>Seus presentes</h2>${d.meus.map((m) => `<div class="meu"><div><b>${esc(m.item_nome)}</b>
        <small>${m.modo === "reserva" ? (m.entrega === "envio" ? "Reservado · vai enviar pelo correio/transportadora" : "Reservado · vai levar no dia") : m.status === "pago" ? `Pix recebido${m.cotas > 1 ? ` · ${m.cotas} cotas` : ""} — obrigado! ♡` : "Pix aguardando pagamento"}</small></div>
        ${m.mensagem ? `<small style="font-style:italic">“${esc(m.mensagem)}”</small>` : ""}</div>
        ${m.status === "reservado" ? `<button class="btn link" type="button" data-cancelar="${m.id}">Cancelar</button>` : ""}</div>`).join("")}
        ${d.envio_endereco ? `<p class="aviso ok" style="max-width:none">📦 <b>Endereço para envio:</b><br>${esc(d.envio_endereco)}</p>` : ""}</section>` : "";
    app.innerHTML = `<header class="cab-lista">
        <p class="pre">${esc(d.familia)}</p>
        <h1>Lista de presentes</h1>
        <p>Sua presença é o nosso maior presente. Se quiser nos presentear também, escolha abaixo — e, se não puder ir, deixe sua mensagem: vamos guardar com muito carinho.</p>
      </header>
      <a class="destaque-lua" style="background:linear-gradient(120deg,var(--salvia-esc),#7f9270)" href="mensagens.html?c=${encodeURIComponent(codigo)}"><span class="ic" aria-hidden="true">💌</span><span><b>Não pode presentear agora?</b><span>Uma mensagem também é um presente — deixe a sua no nosso mural.</span></span></a>
      <a class="destaque-lua" href="./"><span class="ic" aria-hidden="true">✈️</span><span><b>Presenteie com a nossa lua de mel</b><span>Contribua com qualquer valor pela Operação Lua de Mel.</span></span></a>
      ${meus}
      <div class="filtros-l" role="toolbar" aria-label="Filtrar presentes">
        ${[["todos", "Todos"], ["disp", "Disponíveis"], ["comum", "Itens"], ["cotas", "Em cotas"]].map(([k, t]) => `<button type="button" data-f="${k}" aria-pressed="${filtro === k}">${t}</button>`).join("")}
      </div>
      ${lista.length ? `<div class="itens">${lista.map(cardItem).join("")}</div>` : `<p class="cartao-info">${d.itens.length ? "Nenhum presente neste filtro." : "Estamos montando a nossa lista com carinho — volte em breve!"}</p>`}
      <p class="cartao-info">Os links mostram exatamente o que escolhemos, mas fique à vontade para comprar onde preferir.<br>
      Quer pagar com cartão? ${ws ? `<a href="${esc(ws)}" target="_blank" rel="noopener">Fale com a gente</a>` : "Fale com a gente"}.</p>
      <div class="acoes"><a class="btn sec peq" href="convite.html?c=${encodeURIComponent(codigo)}">← Voltar ao convite</a></div>`;
  }

  function camposMensagem() {
    return `<label class="campo"><span>Seu nome</span><input id="f-nome" maxlength="80" value="${esc(d.familia)}"></label>
      <label class="campo"><span>Mensagem para os noivos (opcional)</span><textarea id="f-msg" maxlength="600" placeholder="Escreva com carinho — vamos guardar todas!"></textarea></label>
      <label class="check" style="margin:0"><input type="checkbox" id="f-mural" checked><span>Mostrar minha mensagem também no mural de recados (sem dizer qual foi o presente).</span></label>`;
  }

  function reservar(it) {
    const m = C.modal(`<h3>${esc(it.nome)}</h3>
      <p style="color:var(--suave);margin:0 0 6px">Vamos tirar este presente da lista para ninguém repetir. Como vai entregar?</p>
      <form class="campos" id="f">
        <div class="opcoes">
          <label class="opcao"><input type="radio" name="ent" value="dia" checked><span><b>Levo no dia do casamento</b><small>Haverá um lugar para os presentes na recepção.</small></span></label>
          <label class="opcao"><input type="radio" name="ent" value="envio"><span><b>Envio para a casa dos noivos</b><small>O endereço aparece logo após reservar.</small></span></label>
        </div>
        ${camposMensagem()}
        <p class="aviso" id="f-erro" hidden></p>
        <button class="btn" type="submit">Reservar presente</button>
      </form>`);
    $("#f", m).addEventListener("submit", async (e) => {
      e.preventDefault();
      const b = $("button[type=submit]", m); b.disabled = true;
      try {
        const r = await C.post("/api/presentes/reservar", { c: codigo, item_id: it.id, entrega: $("input[name=ent]:checked", m).value, nome: $("#f-nome", m).value, mensagem: $("#f-msg", m).value, mural: $("#f-mural", m).checked });
        $(".caixa", m).innerHTML = `<button class="fechar" type="button" aria-label="Fechar">×</button><h3>Presente reservado ♡</h3>
          <p>Muito obrigado! <b>${esc(it.nome)}</b> agora aparece como “já escolhido” para os outros convidados.</p>
          ${it.link ? `<p><a href="${esc(it.link)}" target="_blank" rel="noopener">Ver o produto que escolhemos ↗</a></p>` : ""}
          ${r.envio_endereco ? `<p class="aviso ok" style="text-align:left">📦 <b>Endereço para envio:</b><br>${esc(r.envio_endereco)}</p><button class="btn sec peq" type="button" id="cp-end">Copiar endereço</button>` : ""}`;
        const cp = $("#cp-end", m); if (cp) cp.onclick = () => C.copiar(r.envio_endereco, cp);
        m.addEventListener("fechado", carregar);
      } catch (err) { const x = $("#f-erro", m); x.hidden = false; x.textContent = err.message; b.disabled = false; }
    });
  }

  function pix(it) {
    const cotas = it.cotas > 1;
    let n = 1;
    const total = () => (cotas ? Math.min(it.valor_centavos, it.valor_cota * n) : it.valor_centavos);
    const m = C.modal(`<h3>${esc(it.nome)}</h3>
      <form class="campos" id="f">
        ${cotas ? `<div class="contador"><span class="txt">Quantas cotas?<small>${brl(it.valor_cota)} cada · ${it.cotas_livres} disponíveis</small></span>
          <span class="passo"><button type="button" data-q="-1" aria-label="Menos">−</button><b id="q">1</b><button type="button" data-q="1" aria-label="Mais">+</button></span></div>
          <button class="mais" type="button" id="todas">Quero dar o presente inteiro (${it.cotas_livres} cotas)</button>` : ""}
        <p style="text-align:center;margin:4px 0"><span style="color:var(--suave)">Total:</span> <b id="tot" style="font:600 26px var(--f-titulo);color:var(--vinho)">${brl(total())}</b></p>
        ${camposMensagem()}
        <p class="aviso" id="f-erro" hidden></p>
        <button class="btn" type="submit">Gerar Pix</button>
      </form>`);
    const atual = () => { $("#q", m) && ($("#q", m).textContent = n); $("#tot", m).textContent = brl(total()); };
    m.addEventListener("click", (e) => {
      const q = e.target.closest("[data-q]");
      if (q) { n = Math.max(1, Math.min(it.cotas_livres, n + +q.dataset.q)); atual(); }
      if (e.target.closest("#todas")) { n = it.cotas_livres; atual(); }
    });
    m.addEventListener("fechado", () => { clearInterval(poll); carregar(); });
    $("#f", m).addEventListener("submit", async (e) => {
      e.preventDefault();
      const b = $("button[type=submit]", m); b.disabled = true; b.textContent = "Gerando…";
      try {
        const r = await C.post("/api/presentes/pix", { c: codigo, item_id: it.id, cotas: n, nome: $("#f-nome", m).value, mensagem: $("#f-msg", m).value, mural: $("#f-mural", m).checked });
        $(".caixa", m).innerHTML = `<button class="fechar" type="button" aria-label="Fechar">×</button><h3>Pix de ${brl(Math.round(r.valor * 100))}</h3>
          <p style="color:var(--suave);margin:0">Abra o app do seu banco e escaneie o QR Code, ou copie o código.</p>
          ${r.imagemQrcode ? `<img class="qr" src="${esc(r.imagemQrcode)}" alt="QR Code Pix">` : ""}
          <div class="copia"><input readonly value="${esc(r.copiaECola)}" aria-label="Pix copia e cola"><button class="btn peq" type="button" id="cp">Copiar</button></div>
          <p style="font-size:13px;color:var(--suave)">${cotas ? "As cotas ficam reservadas para você por 30 minutos." : "O presente fica reservado para você por 30 minutos."}</p>
          <p class="status-pix" id="st">Aguardando pagamento…</p>`;
        $("#cp", m).onclick = () => C.copiar(r.copiaECola, $("#cp", m));
        clearInterval(poll);
        poll = setInterval(async () => {
          try {
            const s = await C.api(`/api/pix/${r.txid}`);
            if (s.pago) {
              clearInterval(poll);
              $(".caixa", m).innerHTML = `<button class="fechar" type="button" aria-label="Fechar">×</button><div class="selo" style="font-size:44px">💚</div><h3>Recebemos seu presente!</h3><p>Muito obrigado pelo carinho. Sua mensagem chegou para os noivos.</p>`;
            } else if (Date.parse(s.expiraEm) < Date.now()) { clearInterval(poll); $("#st", m).textContent = "Este Pix expirou. Feche e gere outro, se quiser."; }
          } catch (_) {}
        }, 5000);
      } catch (err) { const x = $("#f-erro", m); x.hidden = false; x.textContent = err.message; b.disabled = false; b.textContent = "Gerar Pix"; }
    });
  }

  app.addEventListener("click", async (e) => {
    const f = e.target.closest("[data-f]");
    if (f) { filtro = f.dataset.f; render(); return; }
    const r = e.target.closest("[data-reservar]");
    if (r) return reservar(d.itens.find((i) => i.id === +r.dataset.reservar));
    const p = e.target.closest("[data-pix]");
    if (p) return pix(d.itens.find((i) => i.id === +p.dataset.pix));
    const c = e.target.closest("[data-cancelar]");
    if (c && await C.confirmar({ titulo: "Cancelar esta reserva?", texto: "O presente volta para a lista e outra pessoa poderá escolhê-lo.", sim: "Cancelar reserva", nao: "Manter", perigo: true })) {
      try { await C.post("/api/presentes/cancelar", { c: codigo, id: +c.dataset.cancelar }); await carregar(); } catch (err) { alert(err.message); }
    }
  });

  async function carregar() {
    d = await C.api(`/api/presentes?c=${encodeURIComponent(codigo)}`);
    render();
  }

  if (!/^[A-Z0-9]{8}$/.test(codigo)) {
    app.innerHTML = `<div class="erro-total"><h1>Lista de presentes</h1><p>Abra a lista pelo link do seu convite.</p><a class="btn" href="./">Ir para a Operação Lua de Mel</a></div>`;
  } else {
    carregar().catch((e) => {
      app.innerHTML = `<div class="erro-total"><h1>${e.status === 404 ? "Convite não encontrado" : "Não conseguimos abrir a lista"}</h1><p>${e.status === 404 ? "Abra a lista pelo link do seu convite." : "Verifique sua conexão e tente de novo."}</p><button class="btn" onclick="location.reload()">Tentar de novo</button></div>`;
    });
  }
})();
