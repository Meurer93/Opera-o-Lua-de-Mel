// Utilidades compartilhadas pelas páginas do casamento (convite, presentes, fotos, moderação).
(function () {
  "use strict";
  const local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const qApi = new URLSearchParams(location.search).get("api");
  const API = ((local && qApi) || (window.LUA_CONFIG || {}).apiBase || "").replace(/\/+$/, "");
  const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  const SEMANA = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];

  const C = {
    API,
    $: (s, r = document) => r.querySelector(s),
    $$: (s, r = document) => [...r.querySelectorAll(s)],
    esc: (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])),
    brl: (c) => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }),
    codigo: () => (new URLSearchParams(location.search).get("c") || "").trim().toUpperCase(),
    partesData(iso) {
      const [a, m, d] = String(iso).split("-").map(Number);
      const dt = new Date(Date.UTC(a, m - 1, d, 12));
      return { dia: d, mes: MESES[m - 1], ano: a, semana: SEMANA[dt.getUTCDay()] };
    },
    dataExtenso(iso) { const p = C.partesData(iso); return `${p.dia} de ${p.mes} de ${p.ano}`; },
    async api(path, init = {}) {
      const r = await fetch(API + path, { cache: "no-store", ...init, headers: { "content-type": "application/json", ...(init.headers || {}) } });
      let d = null;
      try { d = await r.json(); } catch (_) {}
      if (!r.ok) throw Object.assign(new Error((d && d.mensagem) || "Não foi possível falar com o servidor. Tente novamente."), { status: r.status, dados: d });
      return d;
    },
    post(path, body) { return C.api(path, { method: "POST", body: JSON.stringify(body) }); },
    whats(numero, texto) {
      const n = String(numero || "").replace(/\D/g, "");
      return n ? `https://wa.me/${n}?text=${encodeURIComponent(texto || "")}` : null;
    },
    modal(html) {
      const m = document.createElement("div");
      m.className = "modal";
      m.setAttribute("role", "dialog");
      m.setAttribute("aria-modal", "true");
      m.innerHTML = `<div class="caixa"><button class="fechar" type="button" aria-label="Fechar">×</button>${html}</div>`;
      const fechar = () => { m.remove(); document.removeEventListener("keydown", esc); m.dispatchEvent(new Event("fechado")); };
      const esc = (e) => { if (e.key === "Escape") fechar(); };
      m.addEventListener("click", (e) => { if (e.target === m || e.target.closest(".fechar")) fechar(); });
      document.addEventListener("keydown", esc);
      document.body.appendChild(m);
      m.fechar = fechar;
      const f = m.querySelector("input,textarea,button:not(.fechar)");
      if (f) setTimeout(() => f.focus(), 50);
      return m;
    },
    /** Confirmação elegante (substitui o confirm() nativo do navegador). */
    confirmar({ titulo, texto, sim = "Confirmar", nao = "Voltar", perigo = false }) {
      return new Promise((resolve) => {
        let resp = false;
        const m = C.modal(`<h3>${C.esc(titulo)}</h3>${texto ? `<p style="color:var(--suave);margin:0 0 18px">${C.esc(texto)}</p>` : ""}
          <div class="acoes" style="flex-direction:column;align-items:stretch;margin-top:6px">
            <button class="btn${perigo ? "" : " verde"}" type="button" data-r="1">${C.esc(sim)}</button>
            <button class="btn sec" type="button" data-r="0">${C.esc(nao)}</button></div>`);
        m.addEventListener("click", (e) => { const b = e.target.closest("[data-r]"); if (b) { resp = b.dataset.r === "1"; m.fechar(); } });
        setTimeout(() => m.querySelector("[data-r=\"0\"]").focus(), 60);
        m.addEventListener("fechado", () => resolve(resp));
      });
    },
    async copiar(texto, botao) {
      try { await navigator.clipboard.writeText(texto); }
      catch (_) { const t = document.createElement("textarea"); t.value = texto; document.body.appendChild(t); t.select(); document.execCommand("copy"); t.remove(); }
      if (botao) { const o = botao.textContent; botao.textContent = "Copiado ✓"; setTimeout(() => (botao.textContent = o), 1800); }
    },
  };
  window.CASA = C;
})();
