// Convite + confirmação de presença (convite.html?c=CODIGO)
(function () {
  "use strict";
  const C = window.CASA, { $, esc } = C;
  const app = $("#app");
  const codigo = C.codigo();
  let d = null;          // dados do convite
  let editando = false;  // formulário aberto
  let pessoas = [];
  let criancas = 0;
  let verConvite = false; // na tela de "não vou", o convite fica recolhido

  const ramos = `<img class="ramo se" src="assets/ui/ramo-salvia.svg" alt=""><img class="ramo id" src="assets/ui/ramo-salvia.svg" alt="">`;

  function nomesNoivos(n) {
    const [a, b] = String(n).split(/\s+(?:e|&)\s+/);
    return b ? `${esc(a)} <span class="e">&amp;</span> ${esc(b)}` : esc(n);
  }
  function iniciais(n) {
    const [a, b] = String(n).split(/\s+(?:e|&)\s+/);
    return b ? `${esc(a[0])}<span style="font-size:.6em;padding:0 2px">&amp;</span>${esc(b[0])}` : "♡";
  }
  const mapa = (ev) => ev.mapa || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(ev.local_nome + ", " + ev.local_endereco)}`;
  const contato = (texto) => C.whats(d.evento.whatsapp, texto);

  function cartao() {
    const ev = d.evento, p = C.partesData(ev.data);
    const pessoal = d.papel !== "convidado" && d.mensagem
      ? `<div class="divisor">❦</div><p class="pessoal">${esc(d.mensagem)}</p>` : "";
    return `<article class="convite">${ramos}
      <div class="mono" aria-hidden="true">${iniciais(ev.noivos)}</div>
      <p class="bencao">${esc(ev.convite_texto)}</p>
      <h1 class="noivos">${nomesNoivos(ev.noivos)}</h1>
      <p class="chamada">${esc(ev.convite_chamada)}</p>
      <p class="familia"><small>Com carinho, para</small>${esc(d.familia)}</p>
      <div class="data" aria-label="${esc(C.dataExtenso(ev.data))}">
        <span class="lado">${esc(p.semana.replace("-feira", ""))}</span><span class="dia">${p.dia}</span><span class="lado">${esc(p.mes)}</span>
      </div>
      <p class="ano">${p.ano}</p>
      ${ev.horario ? `<p class="hora">às ${esc(ev.horario)}</p>` : ""}
      <p class="endereco" style="margin:0">${esc(ev.cerimonia || "cerimônia")} na</p>
      <p class="local">${esc(ev.local_nome)}</p>
      <p class="endereco">${esc(ev.local_endereco)}</p>
      ${ev.recepcao ? `<p class="recepcao">${esc(ev.recepcao)}</p>` : ""}
      <img class="capela" src="assets/ui/capela.svg" alt="">
      <div class="acoes"><a class="btn sec peq" href="${esc(mapa(ev))}" target="_blank" rel="noopener">📍 Como chegar</a></div>
      ${pessoal}
    </article>`;
  }

  function linksFinais() {
    return `<div class="links-finais">
      <a class="btn verde" href="presentes.html?c=${encodeURIComponent(codigo)}">🎁 Lista de presentes</a>
      <a class="btn sec" href="mensagens.html?c=${encodeURIComponent(codigo)}">💌 Mural de recados</a>
      <a class="btn sec" href="./">✈️ Operação Lua de Mel</a>
    </div>`;
  }

  function instrucoes() {
    const ev = d.evento;
    const itens = [
      ["👗", "Traje", ev.traje],
      d.papel === "padrinhos" ? ["💐", "Padrinhos e madrinhas", ev.padrinhos] : null,
      ["⛪", "Acesso", ev.acesso],
      ["🦟", "Repelente", ev.repelente],
    ].filter((x) => x && x[2]);
    return `<div class="instrucoes">${itens.map(([ic, t, txt]) => `<div class="instrucao"><span class="ic" aria-hidden="true">${ic}</span><div><h3>${esc(t)}</h3><p>${esc(txt)}</p></div></div>`).join("")}</div>`;
  }

  function botaoContato(rotulo, texto) {
    const url = contato(texto);
    return url ? `<a class="btn sec peq" href="${esc(url)}" target="_blank" rel="noopener">💬 ${esc(rotulo)}</a>` : "";
  }

  function blocoForm() {
    const prazo = d.status === "pendente" ? `<span class="prazo">Confirme até ${esc(C.dataExtenso(d.prazo))}</span>` : "";
    const linhas = pessoas.map((n, i) => `<div class="linha-pessoa"><span class="n">${i + 1}</span>
      <input data-i="${i}" value="${esc(n)}" placeholder="Nome e sobrenome" autocomplete="off" maxlength="80" aria-label="Pessoa ${i + 1}">
      ${pessoas.length > 1 ? `<button class="rem" type="button" data-rem="${i}" aria-label="Remover pessoa ${i + 1}">×</button>` : "<span></span>"}</div>`).join("");
    return `<section class="bloco" id="rsvp">
      <h2>${d.status === "confirmado" ? "Alterar confirmação" : "Confirme sua presença"}</h2>
      <p class="sub">${d.teto > 1 ? `Este convite comporta até <b>${d.teto} pessoas</b>.` : "Este convite é para <b>1 pessoa</b>."} Escreva o nome de cada uma.</p>
      ${prazo}
      <form id="form-rsvp" class="campos" novalidate>
        ${linhas}
        <button class="mais" type="button" id="btn-mais">+ Adicionar pessoa</button>
        <div id="aviso-limite"></div>
        <div class="contador"><span class="txt">Crianças de colo<small>não ocupam assento</small></span>
          <span class="passo"><button type="button" data-cri="-1" aria-label="Menos">−</button><b id="n-cri">${criancas}</b><button type="button" data-cri="1" aria-label="Mais">+</button></span></div>
        <p class="aviso" id="erro-rsvp" hidden></p>
        <div class="acoes" style="margin-top:6px">
          <button class="btn" type="submit" id="btn-confirmar">${d.status === "confirmado" ? "Salvar alterações" : "Confirmar presença"}</button>
        </div>
        <div class="acoes" style="margin-top:0">
          ${d.status === "confirmado" ? `<button class="btn link" type="button" id="btn-voltar">Voltar sem alterar</button>` : ""}
          <button class="btn link" type="button" id="btn-recusar">${d.status === "confirmado" ? "Cancelar minha presença" : "Infelizmente não poderei ir"}</button>
        </div>
      </form>
    </section>`;
  }

  function blocoConfirmado() {
    return `<section class="bloco confirmado">
      <div class="selo" aria-hidden="true">✓</div>
      <h2>Sua presença está confirmada!</h2>
      <p class="sub">Que alegria ter vocês com a gente. ♡</p>
      <ul class="nomes">${d.pessoas.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>
      ${d.criancas ? `<p class="sub" style="margin:4px 0 0">+ ${d.criancas} ${d.criancas === 1 ? "criança" : "crianças"} de colo</p>` : ""}
      ${d.pedido_pendente ? `<p class="aviso ok">Seu pedido para ${d.pedido_pendente} lugares foi enviado aos noivos. Assim que aprovarem, é só voltar aqui e incluir os nomes.</p>` : ""}
      ${d.pode_confirmar ? `<div class="acoes"><button class="btn sec peq" type="button" id="btn-editar">Alterar nomes</button><button class="btn sec peq" type="button" id="btn-pedido">Incluir mais pessoas</button></div>` : ""}
      ${instrucoes()}
      ${linksFinais()}
    </section>`;
  }

  function blocoRecusado() {
    const ev = d.evento;
    const zap = contato(`Olá, ${ev.noivos}! Aqui é da ${d.familia}. Mudamos de ideia e gostaríamos de ir ao casamento.`);
    const podeVoltar = d.teto > 0 && d.pode_confirmar;
    return `<section class="bloco agradecimento">
      <div class="mono" aria-hidden="true">${iniciais(ev.noivos)}</div>
      <h2>Sentiremos sua falta</h2>
      <p class="sub">Obrigado por nos avisar com carinho, ${esc(d.familia)}.<br>Vocês estarão no nosso coração no dia ${esc(C.dataExtenso(ev.data))}.</p>
      <p class="pessoal" style="margin-bottom:18px">Se quiserem, deixem uma mensagem no nosso mural — e, se puderem, um presente. Vamos guardar cada palavra e gravar um vídeo de agradecimento.</p>
      ${d.pedido_pendente ? `<p class="aviso ok">Seu pedido para voltar foi enviado aos noivos. Assim que aprovarem, é só abrir este link de novo.</p>` : ""}
      <div class="links-finais">
        <a class="btn" href="mensagens.html?c=${encodeURIComponent(codigo)}">💌 Deixar uma mensagem</a>
        <a class="btn verde" href="presentes.html?c=${encodeURIComponent(codigo)}">🎁 Lista de presentes</a>
        <a class="btn sec" href="./">✈️ Operação Lua de Mel</a>
      </div>
      <div class="divisor">❦</div>
      <h3 class="titulo-peq">Mudou de ideia?</h3>
      <p class="sub" style="margin-bottom:10px">${podeVoltar ? "Os noivos liberaram seu convite de novo — é só confirmar." : "Como os lugares na igreja são contados, fale com os noivos para reabrir o seu convite."}</p>
      <div class="acoes" style="margin-top:0">
        ${podeVoltar ? `<button class="btn peq" type="button" id="btn-editar">Confirmar presença</button>`
          : `${d.pedido_pendente ? "" : `<button class="btn sec peq" type="button" id="btn-pedido">Pedir para voltar</button>`}${zap ? `<a class="btn sec peq" href="${esc(zap)}" target="_blank" rel="noopener">💬 Falar com os noivos</a>` : ""}`}
      </div>
      <div class="acoes"><button class="btn link" type="button" id="btn-ver-convite">${verConvite ? "Ocultar data e local" : "Ver data e local do casamento"}</button></div>
    </section>`;
  }

  function blocoPrazo() {
    return `<section class="bloco">
      <h2>Prazo de confirmação encerrado</h2>
      <p class="sub">O prazo para confirmar este convite terminou em ${esc(C.dataExtenso(d.prazo))}. Se ainda quiser estar com a gente, fale com os noivos.</p>
      <div class="acoes">${botaoContato("Falar com os noivos", `Olá! Aqui é da ${d.familia}. O prazo do convite passou, mas gostaríamos de confirmar presença.`)}</div>
      ${linksFinais()}
    </section>`;
  }

  function render() {
    let bloco;
    if (editando) bloco = blocoForm();
    else if (d.status === "confirmado") bloco = blocoConfirmado();
    else if (d.status === "recusado") bloco = blocoRecusado();
    else if (!d.pode_confirmar) bloco = blocoPrazo();
    else bloco = blocoForm();
    const recusado = !editando && d.status === "recusado";
    const cart = recusado ? (verConvite ? cartao() : "") : cartao();
    app.innerHTML = (recusado ? bloco + cart : cart + bloco) + `<p class="rodape">Com amor, ${esc(d.evento.noivos)} · <a href="./">operacaoluademel.com</a></p>`;
    ligar();
  }

  function avisoLimite() {
    const el = $("#aviso-limite");
    const url = contato(`Olá! Aqui é da ${d.familia}. Gostaríamos de incluir mais uma pessoa no convite.`);
    el.innerHTML = `<p class="aviso">Seu convite comporta até <b>${d.teto} ${d.teto === 1 ? "pessoa" : "pessoas"}</b>. Para incluir mais alguém, pedimos com carinho que fale com os noivos — assim conseguimos organizar os lugares na igreja.
      <span class="acoes" style="justify-content:flex-start;margin-top:8px"><button class="btn sec peq" type="button" id="btn-pedido2">Pedir mais lugares</button>${url ? `<a class="btn sec peq" href="${esc(url)}" target="_blank" rel="noopener">💬 WhatsApp</a>` : ""}</span></p>`;
    $("#btn-pedido2").onclick = abrirPedido;
  }

  function ligar() {
    const form = $("#form-rsvp");
    if (form) {
      form.addEventListener("input", (e) => { if (e.target.dataset.i !== undefined) pessoas[+e.target.dataset.i] = e.target.value; });
      $("#btn-mais").onclick = () => {
        if (pessoas.length >= d.teto) return avisoLimite();
        pessoas.push(""); render();
        const ins = C.$$("[data-i]"); ins[ins.length - 1].focus();
      };
      form.addEventListener("click", (e) => {
        const r = e.target.closest("[data-rem]");
        if (r) { pessoas.splice(+r.dataset.rem, 1); render(); return; }
        const k = e.target.closest("[data-cri]");
        if (k) { criancas = Math.max(0, Math.min(10, criancas + +k.dataset.cri)); $("#n-cri").textContent = criancas; }
      });
      form.addEventListener("submit", confirmar);
      $("#btn-recusar").onclick = recusar;
      const v = $("#btn-voltar"); if (v) v.onclick = () => { editando = false; render(); };
    }
    const ed = $("#btn-editar");
    if (ed) ed.onclick = () => { editando = true; pessoas = d.pessoas.length ? [...d.pessoas] : [""]; criancas = d.criancas; render(); };
    const pd = $("#btn-pedido"); if (pd) pd.onclick = abrirPedido;
    const vc = $("#btn-ver-convite");
    if (vc) vc.onclick = () => { verConvite = !verConvite; render(); if (verConvite) $(".convite").scrollIntoView({ behavior: "smooth" }); };
  }

  async function confirmar(ev) {
    ev.preventDefault();
    const erro = $("#erro-rsvp");
    erro.hidden = true;
    const nomes = pessoas.map((n) => n.trim()).filter(Boolean);
    if (!nomes.length) { erro.hidden = false; erro.textContent = "Escreva o nome de pelo menos uma pessoa."; return; }
    const b = $("#btn-confirmar"); b.disabled = true; b.textContent = "Enviando…";
    try {
      await C.post(`/api/convite/${codigo}/responder`, { acao: "confirmar", pessoas: nomes, criancas });
      editando = false;
      await carregar();
      scrollTo({ top: $(".bloco").offsetTop - 10, behavior: "smooth" });
    } catch (e) {
      erro.hidden = false; erro.textContent = e.message;
      b.disabled = false; b.textContent = d.status === "confirmado" ? "Salvar alterações" : "Confirmar presença";
      if (e.dados && e.dados.erro === "acima_do_limite") avisoLimite();
    }
  }

  async function recusar() {
    const conf = d.status === "confirmado";
    const ok = await C.confirmar(conf
      ? { titulo: "Cancelar presença?", texto: "A presença de todos deste convite será cancelada e os lugares liberados. Para voltar depois, será preciso falar com os noivos.", sim: "Sim, cancelar presença", nao: "Manter minha presença", perigo: true }
      : { titulo: "Não poderá comparecer?", texto: "Vamos avisar os noivos. Você ainda poderá ver o convite, deixar um presente e falar com eles se mudar de ideia.", sim: "Confirmar que não irei", nao: "Voltar", perigo: true });
    if (!ok) return;
    try {
      await C.post(`/api/convite/${codigo}/responder`, { acao: "recusar" });
      editando = false; verConvite = false;
      await carregar();
      scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) { alert(e.message); }
  }

  function abrirPedido() {
    const min = d.teto + 1;
    const m = C.modal(`<h3>Pedir mais lugares</h3>
      <p class="sub" style="color:var(--suave)">A igreja tem lugares contados, por isso cada inclusão passa pelos noivos. Vamos responder o quanto antes!</p>
      <form class="campos" id="form-pedido">
        <label class="campo"><span>Total de pessoas desejado</span><input id="pd-q" type="number" inputmode="numeric" min="${min}" max="15" value="${Math.max(min, d.limite_tipo > d.teto ? d.limite_tipo : min)}" required></label>
        <label class="campo"><span>Quem são? (opcional)</span><textarea id="pd-m" maxlength="300" placeholder="Ex.: nossos dois filhos, Pedro e Lia"></textarea></label>
        <p class="aviso" id="pd-erro" hidden></p>
        <button class="btn" type="submit">Enviar pedido</button>
      </form>`);
    $("#form-pedido", m).addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        await C.post(`/api/convite/${codigo}/pedido`, { quantidade: +$("#pd-q", m).value, motivo: $("#pd-m", m).value });
        m.fechar(); editando = false; await carregar();
      } catch (err) { const x = $("#pd-erro", m); x.hidden = false; x.textContent = err.message; }
    });
  }

  async function carregar() {
    d = await C.api(`/api/convite/${encodeURIComponent(codigo)}`);
    if (!editando) { pessoas = d.pessoas.length ? [...d.pessoas] : [""]; criancas = d.criancas || 0; }
    document.title = `Convite · ${d.familia} · ${d.evento.noivos}`;
    render();
  }

  if (!/^[A-Z0-9]{8}$/.test(codigo)) {
    app.innerHTML = `<div class="erro-total"><h1>Convite não encontrado</h1><p>Abra o link exatamente como recebeu dos noivos.</p></div>`;
  } else {
    carregar().catch((e) => {
      app.innerHTML = `<div class="erro-total"><h1>${e.status === 404 ? "Convite não encontrado" : "Não conseguimos abrir o convite"}</h1><p>${e.status === 404 ? "Confira se o link está completo, exatamente como você recebeu." : "Verifique sua conexão e tente de novo."}</p><button class="btn" onclick="location.reload()">Tentar de novo</button></div>`;
    });
  }
})();
