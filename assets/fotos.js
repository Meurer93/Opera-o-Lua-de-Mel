// Seja nosso fotógrafo (fotos.html) — envio de fotos com moderação e mural das aprovadas.
(function () {
  "use strict";
  const C = window.CASA, { $, esc } = C;
  const app = $("#app");
  const codigo = C.codigo();
  const MAX_LADO = 2400;
  let nome = "";
  try { nome = localStorage.getItem("fotos-nome") || ""; } catch (_) {}

  async function comprimir(file) {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
      const k = Math.min(1, MAX_LADO / Math.max(bmp.width, bmp.height));
      const cv = document.createElement("canvas");
      cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
      cv.getContext("2d").drawImage(bmp, 0, 0, cv.width, cv.height);
      const blob = await new Promise((r) => cv.toBlob(r, "image/jpeg", 0.85));
      if (blob && blob.size < file.size) return blob;
    } catch (_) { /* formato que o navegador não decodifica (ex.: HEIC fora do Safari): envia o original */ }
    return file;
  }

  async function enviar(files) {
    const lista = $("#envios");
    const consent = $("#consent").checked;
    nome = $("#nome").value.trim();
    try { localStorage.setItem("fotos-nome", nome); } catch (_) {}
    if (!consent) { alert("Para enviar, marque a autorização de uso das fotos."); return; }
    for (const f of files) {
      const li = document.createElement("li");
      li.innerHTML = `<span>${esc(f.name || "foto")}</span><b>enviando…</b>`;
      lista.prepend(li);
      try {
        const blob = await comprimir(f);
        const tipo = blob.type || f.type || "image/jpeg";
        const r = await fetch(C.API + "/api/fotos", {
          method: "POST", body: blob,
          headers: { "content-type": tipo, "x-consentimento": "1", "x-nome": encodeURIComponent(nome), ...(codigo ? { "x-codigo": codigo } : {}) },
        });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.mensagem || "falhou");
        li.querySelector("b").textContent = "enviada ✓";
      } catch (e) { li.querySelector("b").textContent = "erro — " + e.message; li.style.color = "var(--vinho)"; }
    }
  }

  async function mural() {
    try {
      const d = await C.api("/api/fotos/mural");
      $("#galeria").innerHTML = d.fotos.length ? d.fotos.map((f) => `<figure><a href="${C.API}/api/fotos/arquivo/${f.id}" target="_blank" rel="noopener"><img src="${C.API}/api/fotos/arquivo/${f.id}" alt="Foto${f.nome ? " de " + esc(f.nome) : ""}" loading="lazy"></a>${f.nome ? `<figcaption>${esc(f.nome)}</figcaption>` : ""}</figure>`).join("")
        : `<p class="cartao-info" style="grid-column:1/-1">As fotos aprovadas aparecem aqui.</p>`;
    } catch (_) {}
  }

  async function iniciar() {
    let st;
    try { st = await C.api("/api/fotos/status"); }
    catch (_) { app.innerHTML = `<div class="erro-total"><h1>Não conseguimos carregar</h1><button class="btn" onclick="location.reload()">Tentar de novo</button></div>`; return; }
    const cab = `<header class="cab-lista"><p class="pre">André & Érika</p><h1>Seja nosso fotógrafo</h1>
      <p>Vocês veem ângulos que a gente não vê. Envie as fotos que tirou no casamento — elas passam por uma aprovação e entram no nosso mural.</p></header>`;
    if (!st.aberto || !st.disponivel) {
      app.innerHTML = cab + `<section class="bloco"><h2>${st.disponivel ? "Abre no dia do casamento" : "Em preparação"}</h2>
        <p class="sub">O envio de fotos fica aberto de ${esc(C.dataExtenso(st.inicio))} a ${esc(C.dataExtenso(st.fim))}.</p></section>
        <section class="meus"><h2>Mural</h2><div class="galeria" id="galeria"></div></section>`;
      return mural();
    }
    app.innerHTML = cab + `<section class="bloco">
      <h2>Enviar fotos</h2>
      <div class="campos">
        <label class="campo"><span>Seu nome (aparece na foto)</span><input id="nome" maxlength="60" value="${esc(nome)}" placeholder="Ex.: Tia Ana"></label>
      </div>
      <label class="check"><input type="checkbox" id="consent"><span>Autorizo André e Érika a publicar estas fotos no mural do site e a guardá-las como lembrança. Posso pedir a remoção a qualquer momento.</span></label>
      <label class="arquivo">📷 Escolher fotos<br><small style="font-weight:500">pode selecionar várias</small><input id="arq" type="file" accept="image/*" multiple></label>
      <ul class="envio-lista" id="envios"></ul>
    </section>
    <section class="meus"><h2>Mural</h2><div class="galeria" id="galeria"></div></section>`;
    $("#arq").addEventListener("change", async (e) => { const fs = [...e.target.files]; e.target.value = ""; await enviar(fs); });
    mural();
    setInterval(mural, 60000);
  }
  iniciar();
})();
