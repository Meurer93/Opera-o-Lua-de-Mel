// Mural de recados (mensagens.html?c=CODIGO) — para todos: quem vai, quem não vai, quem presenteou ou não.
(function () {
  "use strict";
  const C = window.CASA, { $, esc } = C;
  const app = $("#app");
  const codigo = C.codigo();
  let d = null, enviado = false;

  function render() {
    app.innerHTML = `<header class="cab-lista"><p class="pre">${esc(d.familia)}</p><h1>Mural de recados</h1>
      <p>Vai estar com a gente, não vai poder ir, já presenteou ou não — toda mensagem é um presente. Vamos guardar cada uma com carinho.</p></header>
      <section class="bloco" id="form-bloco">
        ${enviado ? `<div class="selo" style="font-size:40px">💌</div><h2>Mensagem enviada!</h2><p class="sub">Obrigado pelo carinho. ♡</p><button class="btn sec peq" type="button" id="outra">Escrever outra</button>`
        : `<h2>Deixe sua mensagem</h2>
        <form class="campos" id="f">
          <label class="campo"><span>Seu nome</span><input id="nome" maxlength="80" value="${esc(d.familia)}" required></label>
          <label class="campo"><span>Mensagem</span><textarea id="msg" maxlength="1000" required placeholder="Escreva com o coração…"></textarea></label>
          <label class="check" style="margin:0"><input type="checkbox" id="pub" checked><span>Pode aparecer no mural para os outros convidados. Desmarque para que só os noivos leiam.</span></label>
          <p class="aviso" id="erro" hidden></p>
          <button class="btn" type="submit">Enviar mensagem</button>
        </form>`}
      </section>
      <section class="meus"><h2>Mensagens</h2>
        <div class="recados">${d.recados.length ? d.recados.map((r) => `<figure class="recado"><blockquote>${esc(r.mensagem)}</blockquote><figcaption>— ${esc(r.nome)}</figcaption></figure>`).join("")
          : `<p class="cartao-info">Seja o primeiro a deixar uma mensagem! ♡</p>`}</div>
        ${d.privados ? `<p class="cartao-info">Você também enviou ${d.privados} ${d.privados === 1 ? "mensagem" : "mensagens"} só para os noivos.</p>` : ""}
      </section>
      <div class="acoes"><a class="btn sec peq" href="convite.html?c=${encodeURIComponent(codigo)}">← Convite</a><a class="btn sec peq" href="presentes.html?c=${encodeURIComponent(codigo)}">🎁 Lista de presentes</a></div>`;
    const f = $("#f");
    if (f) f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const b = $("button[type=submit]", f); b.disabled = true; b.textContent = "Enviando…";
      try {
        await C.post("/api/recados", { c: codigo, nome: $("#nome").value, mensagem: $("#msg").value, publico: $("#pub").checked });
        enviado = true; await carregar();
      } catch (err) { const x = $("#erro"); x.hidden = false; x.textContent = err.message; b.disabled = false; b.textContent = "Enviar mensagem"; }
    });
    const o = $("#outra"); if (o) o.onclick = () => { enviado = false; render(); };
  }

  async function carregar() { d = await C.api(`/api/recados?c=${encodeURIComponent(codigo)}`); render(); }

  if (!/^[A-Z0-9]{8}$/.test(codigo)) app.innerHTML = `<div class="erro-total"><h1>Mural de recados</h1><p>Abra o mural pelo link do seu convite.</p></div>`;
  else carregar().catch((e) => { app.innerHTML = `<div class="erro-total"><h1>${e.status === 404 ? "Convite não encontrado" : "Não conseguimos abrir o mural"}</h1><button class="btn" onclick="location.reload()">Tentar de novo</button></div>`; });
})();
