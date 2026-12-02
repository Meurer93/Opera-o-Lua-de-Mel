// Moderação de fotos (moderacao.html) — equipe de mídia aprova ou rejeita.
(function () {
  "use strict";
  const C = window.CASA, { $, esc } = C;
  const app = $("#app");
  const CHAVE = "mod-senha";
  let senha = null, status = "pendente", urls = [];
  try { senha = sessionStorage.getItem(CHAVE); } catch (_) {}

  const api = (p, init = {}) => C.api(p, { ...init, headers: { Authorization: "Bearer " + senha, ...(init.headers || {}) } });

  function login(msg) {
    app.innerHTML = `<section class="bloco"><h2>Moderação de fotos</h2><p class="sub">Use a senha que os noivos enviaram.</p>
      <form class="campos" id="f"><label class="campo"><span>Senha</span><input id="s" type="password" autocomplete="current-password" required></label>
      ${msg ? `<p class="aviso">${esc(msg)}</p>` : ""}<button class="btn" type="submit">Entrar</button></form></section>`;
    $("#f").addEventListener("submit", (e) => { e.preventDefault(); senha = $("#s").value.trim(); try { sessionStorage.setItem(CHAVE, senha); } catch (_) {} carregar(); });
  }

  async function imagem(id) {
    const r = await fetch(`${C.API}/api/fotos/arquivo/${id}`, { headers: { Authorization: "Bearer " + senha } });
    if (!r.ok) return "";
    const u = URL.createObjectURL(await r.blob()); urls.push(u); return u;
  }

  async function carregar() {
    let d;
    try { d = await api(`/api/moderacao/fotos?status=${status}`); }
    catch (e) { if (e.status === 401) { try { sessionStorage.removeItem(CHAVE); } catch (_) {} return login("Senha incorreta."); } app.innerHTML = `<p class="carregando">${esc(e.message)}</p>`; return; }
    urls.forEach((u) => URL.revokeObjectURL(u)); urls = [];
    const n = d.contagem || {};
    app.innerHTML = `<header class="cab-lista"><p class="pre">Equipe de mídia</p><h1>Moderação</h1><p>Aprove só o que os noivos gostariam de ver no mural.</p></header>
      <div class="filtros-l">${[["pendente", "Pendentes"], ["aprovada", "Aprovadas"], ["rejeitada", "Rejeitadas"]].map(([k, t]) => `<button type="button" data-st="${k}" aria-pressed="${status === k}">${t} (${n[k] || 0})</button>`).join("")}
        <button type="button" id="atualizar">↻</button></div>
      <div class="galeria" id="g">${d.fotos.length ? d.fotos.map((f) => `<div class="mod-card" data-id="${f.id}"><img alt="" data-img="${f.id}"><small>${esc(f.nome || "sem nome")} · ${new Date(f.criado_em).toLocaleString("pt-BR", { timeStyle: "short", dateStyle: "short" })}</small>
        <div class="acoes">${f.status !== "aprovada" ? `<button class="btn verde" type="button" data-d="aprovada">Aprovar</button>` : ""}${f.status !== "rejeitada" ? `<button class="btn sec" type="button" data-d="rejeitada">Rejeitar</button>` : ""}</div></div>`).join("") : `<p class="cartao-info" style="grid-column:1/-1">Nada por aqui.</p>`}</div>`;
    for (const img of C.$$("[data-img]")) imagem(img.dataset.img).then((u) => (img.src = u));
  }

  app.addEventListener("click", async (e) => {
    const s = e.target.closest("[data-st]");
    if (s) { status = s.dataset.st; return carregar(); }
    if (e.target.closest("#atualizar")) return carregar();
    const b = e.target.closest("[data-d]");
    if (b) {
      const card = b.closest("[data-id]");
      b.disabled = true;
      try { await api("/api/moderacao/decidir", { method: "POST", body: JSON.stringify({ id: card.dataset.id, status: b.dataset.d }) }); card.remove(); }
      catch (err) { alert(err.message); b.disabled = false; }
    }
  });

  if (senha) carregar(); else login();
})();
