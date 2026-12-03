// Painel do casal — abas do casamento (convites, lotação, presentes, fotos, evento).
(function () {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const API = ((window.LUA_CONFIG || {}).apiBase || "").replace(/\/+$/, "");
  const SITE = location.origin;
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const brl = (c) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  const dataBR = (iso) => { const [a, m, d] = String(iso).split("-").map(Number); return a ? `${d} de ${MESES[m - 1]}` : iso; };
  const PAPEL = { convidado: "Convidado", padrinhos: "Padrinhos", pais: "Pais" };

  let res = null, pres = null, filtroConv = "todos", busca = "";
  const lerAviso = () => { try { return localStorage.getItem("aviso-txt"); } catch (_) { return null; } };

  const token = () => { try { return sessionStorage.getItem("lua-painel-token"); } catch (_) { return null; } };
  async function api(path, body) {
    const r = await fetch(API + path, {
      method: body ? "POST" : "GET", cache: "no-store",
      headers: { Authorization: "Bearer " + token(), "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(d.mensagem || `Erro ${r.status}`), { status: r.status, dados: d });
    return d;
  }
  /** POST que pergunta antes de ultrapassar a lotação. */
  async function postLotacao(path, body) {
    try { return await api(path, body); }
    catch (e) {
      if (e.dados && e.dados.erro === "lotacao" && confirm(`⚠️ ${e.message}\n\nIsso ULTRAPASSA a lotação de assentos. Fazer mesmo assim?`)) return api(path, { ...body, forcar: true });
      throw e;
    }
  }
  async function copiar(t, b) {
    try { await navigator.clipboard.writeText(t); } catch (_) { const x = document.createElement("textarea"); x.value = t; document.body.appendChild(x); x.select(); document.execCommand("copy"); x.remove(); }
    if (b) { const o = b.textContent; b.textContent = "Copiado ✓"; setTimeout(() => (b.textContent = o), 1600); }
  }
  function baixarCSV(nome, linhas) {
    const txt = "﻿" + linhas.map((l) => l.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(";")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([txt], { type: "text/csv;charset=utf-8" }));
    a.download = nome; document.body.appendChild(a); a.click(); a.remove();
  }
  const linkConvite = (c) => `${SITE}/convite.html?c=${c}`;
  function textoConvite(c) {
    const ev = res.evento;
    return `Olá, ${c.familia}! 💍\n\nCom muita alegria, ${ev.noivos} convidam vocês para o nosso casamento, no dia ${dataBR(ev.data)}.\n\nAbram o convite e confirmem a presença até ${dataBR(c.prazo)}:\n${linkConvite(c.codigo)}`;
  }

  // ------------------------------------------------------------ abas
  $("#abas").addEventListener("click", (e) => {
    const b = e.target.closest("[data-aba]"); if (!b) return;
    $$("#abas [data-aba]").forEach((x) => x.setAttribute("aria-selected", String(x === b)));
    const aba = b.dataset.aba;
    $("#aba-lua").hidden = aba !== "lua";
    $$(".aba-c").forEach((x) => (x.hidden = x.id !== "aba-" + aba));
    ({ convites: carregarConvites, presentes: carregarPresentes, mensagens: carregarMensagens, fotos: carregarFotos, evento: carregarEvento }[aba] || (() => {}))();
  });
  const falha = (el, e) => { el.innerHTML = `<div class="vazio-p">${esc(e.message)} <button class="btn btn-peq btn-claro" type="button" onclick="location.reload()">Recarregar</button></div>`; };

  // ------------------------------------------------------------ convites
  async function carregarConvites() {
    const el = $("#aba-convites");
    try { res = await api("/api/admin/casamento/resumo"); renderConvites(); } catch (e) { falha(el, e); }
  }

  function seloStatus(c) {
    if (c.status === "confirmado") return `<span class="selo-c conf">Confirmado · ${c.pessoas.length}${c.criancas ? ` + ${c.criancas} colo` : ""}</span>`;
    if (c.status === "recusado") return `<span class="selo-c rec">Não vai</span>`;
    if (res.hoje > c.prazo) return `<span class="selo-c exp">Prazo vencido</span>`;
    return `<span class="selo-c pend">Pendente · reserva ${c.teto}</span>`;
  }

  function renderConvites() {
    const l = res.lotacao, el = $("#aba-convites");
    const lista = res.convites.filter((c) => {
      const st = c.status === "pendente" && res.hoje > c.prazo ? "expirado" : c.status;
      return (filtroConv === "todos" || filtroConv === st) && (!busca || c.familia.toLowerCase().includes(busca.toLowerCase()));
    });
    el.innerHTML = `
      <div class="resumo">
        <div class="card-num"><span class="rotulo">Assentos livres</span><b class="livres${l.livres < 5 ? " alerta" : ""}">${l.livres}</b></div>
        <div class="card-num"><span class="rotulo">Ocupados</span><b>${l.ocupado}/${l.lotacao}</b></div>
        <div class="card-num"><span class="rotulo">Confirmados</span><b>${l.pessoas}</b><small>${l.criancas ? `+ ${l.criancas} de colo` : "&nbsp;"}</small></div>
        <div class="card-num"><span class="rotulo">Reservados (pendentes)</span><b>${l.pendentes}</b><small>${l.familias.pendentes} ${l.familias.pendentes === 1 ? "família" : "famílias"}</small></div>
      </div>
      <p style="font-size:13.5px;color:var(--suave);margin:-6px 0 10px">Staff nos bancos: <b>${l.staff}</b> (mude na aba Evento) · ${l.familias.confirmadas} famílias confirmadas · ${l.familias.recusadas} não vão · ${l.familias.expiradas} com prazo vencido · prazo para convites novos: <b>${esc(dataBR(res.prazo_novos))}</b></p>

      ${res.pedidos.length ? `<section class="cartao-painel"><h2>Pedidos de mais lugares</h2>
        ${res.pedidos.map((p) => `<div class="conv"><div class="topo-c"><span class="fam">${esc(p.familia)}</span><b>${p.teto} → ${p.quantidade} lugares</b></div>
          ${p.motivo ? `<div class="meta-c">“${esc(p.motivo)}”</div>` : ""}
          <div class="acoes-c"><button class="btn btn-peq btn-vinho" type="button" data-ped="${p.id}" data-ok="1">Aprovar (+${p.quantidade - p.teto})</button><button class="btn btn-peq btn-claro" type="button" data-ped="${p.id}" data-ok="0">Recusar</button></div></div>`).join("")}
      </section>` : ""}

      <section class="cartao-painel">
        <h2>Novo convite</h2>
        <form id="f-conv" class="grade-form duas">
          <label class="campo inteira"><span>Nome no convite</span><input id="c-fam" maxlength="100" placeholder="Ex.: Família Silva, ou Tia Ana e Tio João" required></label>
          <label class="campo"><span>Tamanho</span><select id="c-tipo"><option value="padrao">Padrão — até 4 pessoas</option><option value="grande">Família grande — até 7</option></select></label>
          <label class="campo"><span>Tipo de convidado</span><select id="c-papel"><option value="convidado">Convidado (mensagem padrão)</option><option value="padrinhos">Padrinhos / madrinhas</option><option value="pais">Pais</option></select></label>
          <label class="campo inteira" id="c-msg-l" hidden><span>Mensagem personalizada (opcional)</span><textarea id="c-msg" maxlength="800" placeholder="Ex.: Vocês fazem parte da nossa história e seria uma honra tê-los ao nosso lado no altar."></textarea></label>
          <div class="inteira"><button class="btn btn-vinho" type="submit">Gerar convite</button></div>
        </form>
        <div id="gerado"></div>
      </section>

      <section class="cartao-painel">
        <h2>Convites (${res.convites.length})</h2>
        <div class="barra-acoes">
          <div class="filtros" id="f-filtro">${[["todos", "Todos"], ["pendente", "Pendentes"], ["confirmado", "Confirmados"], ["recusado", "Não vão"], ["expirado", "Prazo vencido"]].map(([k, t]) => `<button type="button" data-f="${k}" aria-pressed="${filtroConv === k}">${t}</button>`).join("")}</div>
          <div class="acoes-dir"><input id="busca" class="campo" style="padding:9px 12px;border:1px solid #b8956288;border-radius:99px;min-width:160px" placeholder="Buscar família" value="${esc(busca)}"><button class="btn btn-oliva btn-peq" type="button" id="csv-conv">⬇ Lista de convidados</button></div>
        </div>
        <div class="lista-contrib">${lista.length ? lista.map((c) => `<article class="conv">
          <div class="topo-c"><span class="fam">${esc(c.familia)}</span>${seloStatus(c)}</div>
          <div class="meta-c">${PAPEL[c.papel]} · convite ${c.tipo === "grande" ? "grande (7)" : "padrão (4)"} · lugares liberados: ${c.teto} · prazo ${esc(dataBR(c.prazo))} · código ${esc(c.codigo)}</div>
          ${c.pessoas.length ? `<div class="meta-c">👥 ${c.pessoas.map(esc).join(", ")}</div>` : ""}
          <div class="acoes-c">
            <button class="btn btn-peq btn-oliva" type="button" data-zap="${c.codigo}">Copiar mensagem p/ WhatsApp</button>
            <button class="btn btn-peq btn-claro" type="button" data-link="${c.codigo}">Copiar link</button>
            <a class="btn btn-peq btn-claro" href="${esc(linkConvite(c.codigo))}" target="_blank" rel="noopener">Abrir</a>
            <button class="btn btn-peq btn-claro" type="button" data-lug="${c.codigo}">Lugares</button>
            ${c.papel !== "convidado" ? `<button class="btn btn-peq btn-claro" type="button" data-msg="${c.codigo}">Mensagem</button>` : ""}
            ${c.status === "recusado" ? `<button class="btn btn-peq btn-claro" type="button" data-reabrir="${c.codigo}">Reabrir</button>` : ""}
            <button class="btn btn-peq btn-claro" type="button" data-upd="${c.codigo}">Copiar aviso de atualização</button>
            <button class="btn btn-peq btn-claro" type="button" data-arq="${c.codigo}">Excluir</button>
          </div></article>`).join("") : `<div class="vazio-p">Nenhum convite neste filtro.</div>`}</div>
      </section>

      <section class="cartao-painel">
        <h2>Aviso de atualização</h2>
        <p>Se algo mudar depois do envio (ex.: horário), escreva o aviso aqui e use “Copiar aviso de atualização” em cada família — o link do convite vai junto.</p>
        <label class="campo"><span>Texto do aviso</span><textarea id="aviso-txt" maxlength="600">${esc(lerAviso() || "Atualização do nosso casamento: o horário da cerimônia foi confirmado. Confira os detalhes no seu convite:")}</textarea></label>
      </section>`;
  }

  document.addEventListener("change", (e) => {
    if (e.target.id === "c-papel") $("#c-msg-l").hidden = e.target.value === "convidado";
  });
  document.addEventListener("input", (e) => {
    if (e.target.id === "busca") { busca = e.target.value; const pos = e.target.selectionStart; renderConvites(); const b = $("#busca"); b.focus(); b.setSelectionRange(pos, pos); }
    if (e.target.id === "aviso-txt") { try { localStorage.setItem("aviso-txt", e.target.value); } catch (_) {} }
  });

  $("#aba-convites").addEventListener("submit", async (e) => {
    if (e.target.id !== "f-conv") return;
    e.preventDefault();
    const body = { familia: $("#c-fam").value, tipo: $("#c-tipo").value, papel: $("#c-papel").value, mensagem: $("#c-msg").value };
    try {
      const r = await postLotacao("/api/admin/casamento/convite", body);
      await carregarConvites();
      const c = res.convites.find((x) => x.codigo === r.codigo);
      $("#gerado").innerHTML = `<div class="link-gerado"><b>Convite de ${esc(c.familia)} gerado ✓</b><span>${esc(linkConvite(c.codigo))}</span>
        <div class="acoes-c"><button class="btn btn-peq btn-oliva" type="button" data-zap="${c.codigo}">Copiar mensagem p/ WhatsApp</button>
        <a class="btn btn-peq btn-claro" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(textoConvite(c))}">Abrir no WhatsApp</a></div></div>`;
    } catch (err) { alert(err.message); }
  });

  $("#aba-convites").addEventListener("click", async (e) => {
    const t = e.target.closest("button"); if (!t) return;
    const conv = (cod) => res.convites.find((c) => c.codigo === cod);
    try {
      if (t.dataset.f) { filtroConv = t.dataset.f; return renderConvites(); }
      if (t.id === "csv-conv") {
        const linhas = [["família", "status", "pessoa", "crianças de colo", "tipo de convidado", "código"]];
        for (const c of res.convites) {
          if (c.status !== "confirmado") { linhas.push([c.familia, c.status, "", "", PAPEL[c.papel], c.codigo]); continue; }
          c.pessoas.forEach((p, i) => linhas.push([c.familia, "confirmado", p, i === 0 ? c.criancas : "", PAPEL[c.papel], c.codigo]));
        }
        return baixarCSV("convidados-casamento.csv", linhas);
      }
      if (t.dataset.zap) return copiar(textoConvite(conv(t.dataset.zap)), t);
      if (t.dataset.link) return copiar(linkConvite(t.dataset.link), t);
      if (t.dataset.upd) { const c = conv(t.dataset.upd); return copiar(`Olá, ${c.familia}! ${$("#aviso-txt").value.trim()}\n${linkConvite(c.codigo)}`, t); }
      if (t.dataset.ped) {
        await postLotacao("/api/admin/casamento/pedido", { id: +t.dataset.ped, aprovar: t.dataset.ok === "1" });
        return carregarConvites();
      }
      if (t.dataset.lug) {
        const c = conv(t.dataset.lug);
        const v = prompt(`Quantos lugares liberar para ${c.familia}?\n(confirmados hoje: ${c.pessoas.length}; liberados: ${c.teto})`, c.teto);
        if (v === null) return;
        await postLotacao("/api/admin/casamento/convite/editar", { codigo: c.codigo, teto: +v });
        return carregarConvites();
      }
      if (t.dataset.msg) {
        const c = conv(t.dataset.msg);
        const v = prompt(`Mensagem personalizada para ${c.familia}:`, c.mensagem || "");
        if (v === null) return;
        await api("/api/admin/casamento/convite/editar", { codigo: c.codigo, mensagem: v });
        return carregarConvites();
      }
      if (t.dataset.reabrir) {
        const c = conv(t.dataset.reabrir);
        const v = prompt(`Reabrir o convite de ${c.familia}. Quantos lugares?`, c.limite_tipo);
        if (v === null) return;
        await postLotacao("/api/admin/casamento/convite/editar", { codigo: c.codigo, reabrir: true, teto: +v });
        return carregarConvites();
      }
      if (t.dataset.arq) {
        const c = conv(t.dataset.arq);
        if (!confirm(`Excluir o convite de ${c.familia}? O link deixa de funcionar e os lugares são liberados.`)) return;
        await api("/api/admin/casamento/convite/editar", { codigo: c.codigo, arquivado: true });
        return carregarConvites();
      }
    } catch (err) { alert(err.message); }
  });

  // ------------------------------------------------------------ presentes
  async function carregarPresentes() {
    const el = $("#aba-presentes");
    try { pres = await api("/api/admin/casamento/presentes"); renderPresentes(); } catch (e) { falha(el, e); }
  }

  function formItem(it = {}) {
    return `<form id="f-item" class="grade-form duas" data-id="${it.id || ""}">
      <label class="campo inteira"><span>Nome do presente</span><input name="nome" maxlength="120" required value="${esc(it.nome)}"></label>
      <label class="campo"><span>Valor total (R$)</span><input name="valor" inputmode="decimal" required value="${it.valor_centavos ? (it.valor_centavos / 100).toFixed(2).replace(".", ",") : ""}"></label>
      <label class="campo"><span>Cotas (1 = item comum)</span><input name="cotas" type="number" min="1" max="200" value="${it.cotas || 1}"></label>
      <label class="campo"><span>Cor preferida</span><input name="cor" maxlength="80" value="${esc(it.cor)}"></label>
      <label class="campo"><span>Voltagem</span><select name="voltagem"><option value="">— não se aplica —</option>${["220V", "110V", "Bivolt"].map((v) => `<option${it.voltagem === v ? " selected" : ""}>${v}</option>`).join("")}</select></label>
      <label class="campo inteira"><span>Link (Mercado Livre)</span><input name="link" type="url" placeholder="https://" value="${esc(it.link)}"></label>
      <label class="campo inteira"><span>Link da foto (opcional)</span><input name="foto" type="url" placeholder="https:// (clique com o botão direito na foto do produto → copiar endereço da imagem)" value="${esc(it.foto)}"></label>
      <label class="campo inteira"><span>Observação (opcional)</span><input name="descricao" maxlength="400" value="${esc(it.descricao)}"></label>
      <label class="campo"><span>Ordem na lista</span><input name="ordem" type="number" value="${it.ordem || 0}"></label>
      <label class="campo"><span>Mostrar na lista?</span><select name="ativo"><option value="1">Sim</option><option value="0"${it.ativo === 0 ? " selected" : ""}>Não (oculto)</option></select></label>
      <div class="inteira acoes-dir"><button class="btn btn-vinho" type="submit">${it.id ? "Salvar alterações" : "Adicionar à lista"}</button>${it.id ? `<button class="btn btn-claro" type="button" id="item-novo">Cancelar edição</button>` : ""}</div>
    </form>`;
  }

  function renderPresentes(edit) {
    const el = $("#aba-presentes");
    const reservados = pres.escolhas.filter((x) => x.modo === "reserva").length;
    el.innerHTML = `
      <div class="resumo">
        <div class="card-num"><span class="rotulo">Recebido em Pix (lista)</span><b>${brl(pres.total_pix_centavos)}</b><small>não entra na estrada</small></div>
        <div class="card-num"><span class="rotulo">Pix recebidos</span><b>${pres.pix_pagos}</b></div>
        <div class="card-num"><span class="rotulo">Reservas (vão comprar)</span><b>${reservados}</b></div>
        <div class="card-num"><span class="rotulo">Itens na lista</span><b>${pres.itens.filter((i) => i.ativo).length}</b></div>
      </div>
      <section class="cartao-painel"><h2>${edit ? "Editar presente" : "Adicionar presente"}</h2>
        <p>Item caro? Coloque mais de 1 cota: ele passa a ser só por Pix, e cada convidado escolhe quantas cotas quer (ou todas).</p>
        ${formItem(edit)}</section>
      <section class="cartao-painel"><h2>Itens</h2>
        ${pres.itens.length ? `<table class="tabela-mini"><thead><tr><th>Presente</th><th>Valor</th><th>Escolhido</th><th></th></tr></thead><tbody>
        ${pres.itens.map((i) => `<tr${i.ativo ? "" : ' style="opacity:.5"'}><td><b>${esc(i.nome)}</b>${i.cor ? `<br><small>${esc(i.cor)}</small>` : ""}${i.voltagem ? ` <small>· ${esc(i.voltagem)}</small>` : ""}</td>
          <td>${brl(i.valor_centavos)}${i.cotas > 1 ? `<br><small>${i.cotas} × ${brl(i.valor_cota)}</small>` : ""}</td>
          <td>${i.cotas > 1 ? `${i.ocupadas}/${i.cotas} cotas` : i.ocupadas ? "✓" : "—"}</td>
          <td><button class="btn btn-peq btn-claro" type="button" data-edit="${i.id}">Editar</button></td></tr>`).join("")}</tbody></table>` : `<div class="vazio-p">Nenhum presente cadastrado ainda.</div>`}
      </section>
      <section class="cartao-painel"><h2>Quem deu o quê</h2>
        <div class="acoes-dir" style="margin-bottom:8px"><button class="btn btn-oliva btn-peq" type="button" id="csv-pres">⬇ Baixar planilha</button></div>
        <div class="lista-contrib">${pres.escolhas.length ? pres.escolhas.map((x) => `<article class="conv">
          <div class="topo-c"><span class="fam">${esc(x.item_nome)}</span><b>${x.modo === "pix" ? brl(x.valor_centavos) : "Reserva"}</b></div>
          <div class="meta-c">${esc(x.familia || "—")}${x.nome && x.nome !== x.familia ? ` (${esc(x.nome)})` : ""} · ${x.modo === "pix" ? (x.status === "pago" || x.pagos ? `<span class="ok-txt">Pix pago</span>` : "Pix aguardando") + (x.cotas > 1 ? ` · ${x.cotas} cotas` : "") : x.entrega === "envio" ? "vai enviar para a casa" : "vai levar no dia"}</div>
          ${x.mensagem ? `<p class="msg">${esc(x.mensagem)}</p>` : ""}
          ${x.status === "reservado" ? `<div class="acoes-c"><button class="btn btn-peq btn-claro" type="button" data-canc="${x.id}">Cancelar reserva</button></div>` : ""}</article>`).join("") : `<div class="vazio-p">Ninguém escolheu presente ainda.</div>`}</div>
      </section>`;
  }

  $("#aba-presentes").addEventListener("submit", async (e) => {
    if (e.target.id !== "f-item") return;
    e.preventDefault();
    const f = new FormData(e.target);
    const body = Object.fromEntries(f.entries());
    body.ativo = body.ativo === "1";
    body.valor = String(body.valor).replace(/\./g, "").replace(",", ".");
    if (e.target.dataset.id) body.id = +e.target.dataset.id;
    try { await api("/api/admin/casamento/item", body); await carregarPresentes(); } catch (err) { alert(err.message); }
  });
  $("#aba-presentes").addEventListener("click", async (e) => {
    const t = e.target.closest("button"); if (!t) return;
    if (t.dataset.edit) { renderPresentes(pres.itens.find((i) => i.id === +t.dataset.edit)); $("#f-item").scrollIntoView({ behavior: "smooth" }); return; }
    if (t.id === "item-novo") return renderPresentes();
    if (t.dataset.canc && confirm("Cancelar esta reserva? O item volta para a lista.")) {
      try { await api("/api/admin/casamento/presente/cancelar", { id: +t.dataset.canc }); await carregarPresentes(); } catch (err) { alert(err.message); }
    }
    if (t.id === "csv-pres") {
      const l = [["presente", "família", "nome", "modo", "cotas", "valor", "entrega/status", "mensagem"]];
      for (const x of pres.escolhas) l.push([x.item_nome, x.familia, x.nome, x.modo, x.cotas, (x.valor_centavos / 100).toFixed(2).replace(".", ","), x.modo === "pix" ? x.status : x.entrega, x.mensagem]);
      baixarCSV("presentes-casamento.csv", l);
    }
  });

  // ------------------------------------------------------------ mensagens
  let msgs = null;
  async function carregarMensagens() {
    const el = $("#aba-mensagens");
    try { msgs = await api("/api/admin/casamento/mensagens"); renderMensagens(); } catch (e) { falha(el, e); }
  }
  function renderMensagens() {
    const dt = (iso) => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
    const r = msgs.recados, p = msgs.presentes;
    $("#aba-mensagens").innerHTML = `
      <div class="resumo">
        <div class="card-num"><span class="rotulo">Recados no mural</span><b>${r.filter((x) => x.publico && !x.oculto && x.moderacao === "ok").length}</b>${r.some((x) => x.moderacao === "pendente") ? `<small class="ruim-txt">${r.filter((x) => x.moderacao === "pendente").length} aguardando aprovação</small>` : ""}</div>
        <div class="card-num"><span class="rotulo">Só para vocês</span><b>${r.filter((x) => !x.publico).length}</b></div>
        <div class="card-num"><span class="rotulo">Com presentes</span><b>${p.length}</b></div>
        <div class="card-num"><span class="rotulo">Total</span><b>${r.length + p.length}</b></div>
      </div>
      <div class="acoes-dir" style="margin-bottom:10px"><button class="btn btn-oliva btn-peq" type="button" id="csv-msg">⬇ Baixar todas (para o vídeo)</button></div>
      <section class="cartao-painel"><h2>Mural de recados</h2>
        <p>Recados com “mural” aparecem para os convidados (só quem tem link de convite). Vocês podem esconder qualquer um.</p>
        <div class="lista-contrib">${r.length ? r.map((x) => `<article class="contrib">
          <div class="topo-c"><span class="nome">${esc(x.nome)}</span>${!x.publico ? `<span class="selo-c priv">Só para vocês</span>` : x.moderacao === "pendente" ? `<span class="selo-c pend-mod">⚠ Aguardando aprovação${x.motivo ? ` · ${esc(x.motivo)}` : ""}</span>` : x.moderacao === "recusada" ? `<span class="selo-c oculto">Recusada</span>` : x.oculto ? `<span class="selo-c oculto">Escondido</span>` : `<span class="selo-c pub">No mural</span>`}</div>
          <div class="meta-c">${esc(x.familia || "")} · ${dt(x.criado_em)}</div>
          <p class="msg">${esc(x.mensagem)}</p>
          ${x.publico && x.moderacao === "pendente" ? `<div class="rodape-c"><span></span><span class="acoes-c"><button class="btn btn-peq btn-vinho" type="button" data-modrec="${x.id}" data-st="ok">Aprovar</button><button class="btn btn-peq btn-claro" type="button" data-modrec="${x.id}" data-st="recusada">Recusar</button></span></div>` : x.publico && x.moderacao !== "recusada" ? `<div class="rodape-c"><span></span><button class="btn btn-peq btn-claro" type="button" data-rec="${x.id}" data-oc="${x.oculto ? "0" : "1"}">${x.oculto ? "Mostrar no mural" : "Esconder do mural"}</button></div>` : ""}
        </article>`).join("") : `<div class="vazio-p">Nenhum recado ainda.</div>`}</div></section>
      <section class="cartao-painel"><h2>Mensagens junto com presentes</h2><p>Privadas — nunca aparecem no mural.</p>
        <div class="lista-contrib">${p.length ? p.map((x) => `<article class="contrib"><div class="topo-c"><span class="nome">${esc(x.nome || x.familia)}</span><span class="selo-c priv">${esc(x.item_nome)}</span></div>
          <div class="meta-c">${esc(x.familia || "")} · ${dt(x.criado_em)}</div><p class="msg">${esc(x.mensagem)}</p></article>`).join("") : `<div class="vazio-p">Nenhuma ainda.</div>`}</div></section>`;
  }
  $("#aba-mensagens").addEventListener("click", async (e) => {
    const t = e.target.closest("button"); if (!t) return;
    if (t.dataset.modrec) {
      try { await api("/api/admin/moderar", { tabela: "recado", id: +t.dataset.modrec, status: t.dataset.st }); await carregarMensagens(); } catch (err) { alert(err.message); }
      return;
    }
    if (t.dataset.rec) {
      try { await api("/api/admin/casamento/recado/ocultar", { id: +t.dataset.rec, oculto: t.dataset.oc === "1" }); await carregarMensagens(); } catch (err) { alert(err.message); }
    }
    if (t.id === "csv-msg") {
      const l = [["tipo", "nome", "família", "mensagem", "data", "presente"]];
      for (const x of msgs.recados) l.push([x.publico ? "mural" : "privada", x.nome, x.familia, x.mensagem, x.criado_em, ""]);
      for (const x of msgs.presentes) l.push(["presente", x.nome, x.familia, x.mensagem, x.criado_em, x.item_nome]);
      baixarCSV("mensagens-casamento.csv", l);
    }
  });

  // ------------------------------------------------------------ fotos
  async function carregarFotos() {
    const el = $("#aba-fotos");
    try {
      res = await api("/api/admin/casamento/resumo");
      let cont = {};
      if (res.fotos_r2) { try { cont = (await api("/api/moderacao/fotos?status=todas")).contagem || {}; } catch (_) {} }
      const ev = res.evento;
      el.innerHTML = `<section class="cartao-painel"><h2>Seja nosso fotógrafo</h2>
        <p>Página dos convidados: <a href="${SITE}/fotos.html" target="_blank" rel="noopener">${SITE}/fotos.html</a> — abre de ${esc(dataBR(ev.fotos_inicio))} a ${esc(dataBR(ev.fotos_fim))}.</p>
        ${res.fotos_r2 ? `<p class="ok-txt">Armazenamento de fotos ativo.</p>` : `<p class="ruim-txt">Armazenamento (Cloudflare R2) ainda não ativado — as fotos não podem ser recebidas.</p>`}
        <div class="resumo"><div class="card-num"><span class="rotulo">Pendentes</span><b>${cont.pendente || 0}</b></div><div class="card-num"><span class="rotulo">Aprovadas</span><b>${cont.aprovada || 0}</b></div><div class="card-num"><span class="rotulo">Rejeitadas</span><b>${cont.rejeitada || 0}</b></div></div>
        <label class="check" style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="fotos-teste" ${ev.fotos_teste ? "checked" : ""}> Abrir o envio agora para teste (desmarque depois de testar)</label>
      </section>
      <section class="cartao-painel"><h2>Equipe de mídia (moderação)</h2>
        <p>A equipe aprova as fotos em <a href="${SITE}/moderacao.html" target="_blank" rel="noopener">${SITE}/moderacao.html</a>. A senha dela só permite aprovar/rejeitar fotos — nada mais. Vocês também podem entrar lá com a senha do painel.</p>
        <p>${res.moderacao ? "Já existe uma senha da equipe. Gerar outra invalida a anterior." : "Nenhuma senha gerada ainda."}</p>
        <button class="btn btn-vinho" type="button" id="gerar-mod">Gerar senha da equipe</button>
        <div id="mod-senha"></div>
      </section>`;
    } catch (e) { falha(el, e); }
  }
  $("#aba-fotos").addEventListener("click", async (e) => {
    if (e.target.id === "gerar-mod") {
      if (res.moderacao && !confirm("Gerar nova senha? A anterior deixa de funcionar.")) return;
      try {
        const r = await api("/api/admin/casamento/moderacao", {});
        $("#mod-senha").innerHTML = `<div class="link-gerado"><b>Senha da equipe (anote — ela não aparece de novo):</b><span style="font:700 22px monospace">${esc(r.senha)}</span>
          <button class="btn btn-peq btn-oliva" type="button" id="cp-mod">Copiar mensagem p/ equipe</button></div>`;
        $("#cp-mod").onclick = (ev) => copiar(`Moderação das fotos do casamento André & Érika\nLink: ${SITE}/moderacao.html\nSenha: ${r.senha}`, ev.target);
        res.moderacao = true;
      } catch (err) { alert(err.message); }
    }
  });
  $("#aba-fotos").addEventListener("change", async (e) => {
    if (e.target.id !== "fotos-teste") return;
    try { await api("/api/admin/casamento/evento", { fotos_teste: e.target.checked }); } catch (err) { alert(err.message); e.target.checked = !e.target.checked; }
  });

  // ------------------------------------------------------------ evento
  const CAMPOS = [
    ["noivos", "Nomes dos noivos"], ["data", "Data (AAAA-MM-DD)"], ["horario", "Horário (ex.: 10h) — vazio enquanto não definido"], ["cerimonia", "Tipo de celebração (ex.: missa e cerimônia)"],
    ["local_nome", "Local"], ["local_endereco", "Endereço"], ["mapa", "Link do pino no Google Maps (opcional)"],
    ["convite_texto", "Abertura do convite", true], ["convite_chamada", "Frase do convite", true], ["recepcao", "Recepção"],
    ["traje", "Traje", true], ["acesso", "Acesso", true], ["repelente", "Repelente / avisos", true], ["padrinhos", "Instruções para padrinhos", true],
    ["whatsapp", "WhatsApp dos noivos (com DDD, só números)"], ["envio_endereco", "Endereço para envio de presentes", true],
    ["prazo_original", "Prazo dos convites (AAAA-MM-DD)"], ["prazo_final", "Prazo de convites emitidos depois (AAAA-MM-DD)"],
    ["staff", "Staff nos bancos (fotógrafos + liturgia)"], ["lotacao", "Lotação de assentos"],
    ["fotos_inicio", "Fotos: abre em (AAAA-MM-DD)"], ["fotos_fim", "Fotos: fecha em (AAAA-MM-DD)"], ["emails", "E-mails que recebem os avisos (separe por vírgula)"],
  ];
  async function carregarEvento() {
    const el = $("#aba-evento");
    try {
      res = await api("/api/admin/casamento/resumo");
      const ev = res.evento;
      el.innerHTML = `<section class="cartao-painel"><h2>Dados do casamento</h2>
        <p>Tudo aqui aparece no convite e nas instruções. As mudanças valem na hora para todos os links já enviados.</p>
        <p>${res.email ? `<span class="ok-txt">Avisos por e-mail ativos.</span>` : `<span class="ruim-txt">Avisos por e-mail ainda não ativados</span> — falta ativar o Email Routing no Cloudflare.`}</p>
        <form id="f-ev" class="grade-form duas">${CAMPOS.map(([k, t, longo]) => `<label class="campo${longo ? " inteira" : ""}"><span>${esc(t)}</span>${longo ? `<textarea name="${k}">${esc(ev[k])}</textarea>` : `<input name="${k}" value="${esc(ev[k])}">`}</label>`).join("")}
        <div class="inteira"><button class="btn btn-vinho" type="submit">Salvar</button> <span id="ev-ok"></span></div></form></section>`;
    } catch (e) { falha(el, e); }
  }
  $("#aba-evento").addEventListener("submit", async (e) => {
    if (e.target.id !== "f-ev") return;
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.target).entries());
    try { await api("/api/admin/casamento/evento", body); $("#ev-ok").textContent = "Salvo ✓"; setTimeout(() => ($("#ev-ok").textContent = ""), 2000); }
    catch (err) { alert(err.message); }
  });
})();
