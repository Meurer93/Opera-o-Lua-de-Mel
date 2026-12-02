# Convite, Confirmação e Lista de Presentes — Especificação

**Casamento de André & Érika · 25 de abril de 2027**
Status: aguardando aprovação do casal antes da construção.

---

## 1. Visão geral

Nova seção dentro de **operacaoluademel.com** (mesmo site, mesmo painel, mesma conta Efí):

| Página | Endereço | Quem acessa |
|---|---|---|
| Convite + confirmação | `/convite?c=CODIGO` | Família com link próprio |
| Lista de presentes | `/presentes?c=CODIGO` | Família com link próprio |
| Seja nosso fotógrafo | `/fotos?c=CODIGO` | Convidados, a partir de 25/04 até 02/05/2027 |
| Moderação de fotos | `/moderacao` | Equipe de mídia (senha própria) |
| Painel do casal | `/painel` (já existe, ganha abas novas) | André e Érika |

A estrada da Operação Lua de Mel **não muda** (20 metas, valores e ordem intactos).

---

## 2. Visual

- Estilo papelaria fina, solene. Cores: **verde-sálvia** + **vinho**, fundo marfim.
- Tipografia serifada clássica para títulos, texto legível no celular.
- Ilustração em aquarela da Capela São João Batista feita a partir de fotos do casal (fotos da internet não serão usadas sem permissão).

---

## 3. Convite

### Texto padrão (texto A)
> Com a bênção de Deus e de nossas famílias,
> **André e Érika**
> têm a honra de convidar para a celebração de seu casamento,
> no dia **25 de abril de 2027, às 10h**, com missa e cerimônia na
> **Capela São João Batista** — Estrada Geral do Sertão, 5.300, Sertão do Trombudo, Itapema/SC,
> seguida de recepção no salão da igreja.

- Nomes dos pais **não** entram.
- **Mensagem personalizada** disponível apenas para **padrinhos/madrinhas e pais**.
- Botão **"Como chegar"** (Google Maps / Waze). Usa o pino exato se o casal enviar; senão, o endereço.
- Data, horário, endereço e textos são **editáveis no painel**.

### Tipos de convite
| Tipo | Assentos máximos |
|---|---|
| Padrão | 4 |
| Família grande | 7 |

### Prazos
- Convites originais: confirmar até **05/04/2027**.
- Convites emitidos depois de 05/04: válidos até **24/04/2027**.
- Cancelar/remover pessoas: a qualquer momento.

---

## 4. Confirmação de presença

- Formulário: **nome de cada pessoa** (1 linha por assento) + campo separado **"Crianças de colo (não ocupam assento)"**.
- Uma única confirmação vale para **cerimônia e recepção** (não existe "só festa").
- Tentativa de passar do limite do convite → mensagem cordial: *"Seu convite comporta até X pessoas. Para incluir mais alguém, fale com os noivos."* + botão WhatsApp.
- **Depois de confirmar**, a família pode:
  - **Cancelar** a presença.
  - **Remover** pessoas.
  - **Substituir** nomes.
  - **Aumentar** a quantidade: só via **pedido ao casal** (aparece no painel para aprovar/recusar), mesmo que o convite original permitisse mais. Ex.: confirmou 2 de 4 → para voltar a 4, pede permissão.
- Família que **não vai** pode recusar e ainda assim presentear e deixar mensagem.

### Página "presença confirmada"
- *"Sua presença está confirmada!"* + nomes confirmados.
- Instruções (editáveis no painel):
  - **Traje:** esporte fino com tecidos leves — abril ainda costuma ser quente por aqui. Se quiser, use um detalhe em **vinho**, a cor da nossa festa. Pedimos apenas que evitem branco e off-white.
  - **Acesso:** a capela fica no alto do morro, com acesso de carro até a porta. Para quem tiver dificuldade de locomoção, o desembarque pode ser feito em frente à igreja.
  - **Repelente:** estamos em área rural — recomendamos levar repelente.
- Links: **Lista de presentes** e **Operação Lua de Mel**.
- Padrinhos/madrinhas veem bloco extra: **madrinhas de verde-sálvia (modelo livre)**, **padrinhos com gravata vinho** (cor do terno: a definir — editável no painel).

---

## 5. Lotação (regra mais importante)

- **Teto: 100 assentos**, ninguém em pé. Crianças de colo não contam.
- **Staff no banco: configurável (4 a 7, padrão 7)** — apenas fotógrafos e liturgia. Padre, coroinhas e cantores não ocupam bancos.
- **Reserva:** até 05/04, convite **pendente reserva o máximo** do convite (4 ou 7). Após 05/04, pendentes não confirmados liberam os assentos.
- Painel mostra: staff · confirmados · pendentes (reservados) · **assentos livres**.
- Gerar convite ou aprovar aumento que ultrapasse 100 → **aviso bloqueante** (casal precisa confirmar conscientemente).

---

## 6. Lista de presentes

### Itens
Campos: **nome, foto, cor preferida, voltagem (220V para eletrônicos), link Mercado Livre (referência), valor**.
O casal cadastra/edita/remove itens pelo painel. O link é para mostrar o item em detalhe — pode comprar em qualquer loja.

### Dois tipos de item (definido pelo casal, item a item)
| Tipo | Como o convidado presenteia |
|---|---|
| **Comum** | (a) **Reserva e compra onde quiser**, ou (b) **paga o valor cheio por Pix** |
| **Caro (com cotas)** | **Só Pix**, por cotas. Pode escolher 1, várias ou **todas** |

- Cota/Pix pendente fica presa por **30 min**; se o Pix não cair, volta a ficar livre.
- Pix confirmado pela API da Efí (mesmo mecanismo da Operação Lua de Mel, txid com prefixo próprio).
- Item reservado/esgotado **some da lista** (ou aparece como "já escolhido"). **Quem deu o quê só aparece no painel.**
- **Cartão de crédito:** não integrado. Texto *"Quer pagar com cartão? Fale conosco"* + WhatsApp.
- Cartão de destaque **"Presenteie com a nossa lua de mel"** → leva para operacaoluademel.com (contribuição soma na estrada, recado vai para o mural de lá).
- **O dinheiro da lista NÃO entra na estrada.** Painel mostra os dois totais separados.

### Entrega (itens comuns reservados)
- **Levar no dia**, ou
- **Enviar para:** André e Érika — Rua Geraldo Rebelo, 1580, Bairro Universitário, Tijucas/SC, CEP 88201-570.
  O endereço aparece **ao escolher "vou enviar"** após reservar.

### Mensagens
- Quem presenteia (indo ou não) pode deixar mensagem. Mensagens ficam **só no painel** (para o vídeo de agradecimento) — não há mural público da lista.

---

## 7. Seja nosso fotógrafo

- Aba liberada em **25/04/2027** e aberta por **7 dias** (até 02/05/2027).
- Convidado envia fotos pelo celular (com compressão automática) + nome opcional + **checkbox de consentimento LGPD** (autoriza exibição no mural).
- Armazenamento: Cloudflare R2 (camada gratuita até 10 GB [Provável]).
- **Moderação obrigatória:** nada vai para o mural sem aprovação. Equipe de mídia recebe **link + senha próprios** (gerados no painel), que só permitem aprovar/rejeitar.
- Mural público de fotos aprovadas; casal pode baixar todas (original) pelo painel.

---

## 8. Painel do casal — novas abas

1. **Convites:** criar família (nome "Família Fulanos"), tipo padrão/grande, mensagem padrão ou personalizada (padrinhos/pais), gerar link + botão "copiar para WhatsApp". Ver status de cada família, nomes confirmados, crianças de colo.
2. **Pedidos:** aprovar/recusar pedidos de aumento.
3. **Lotação:** contador ao vivo.
4. **Lista de presentes:** cadastro de itens, reservas, cotas pagas, mensagens, total separado.
5. **Fotos:** gerar acesso da equipe de mídia, ver/baixar fotos.
6. **Textos do evento:** data, horário, endereço, pino do mapa, traje, instruções, padrinhos.
7. **Mensagem de atualização:** gera texto de WhatsApp por família quando algo muda (ex.: horário).
8. **Exportar CSV:** convidados confirmados (lista para a igreja/recepção) e presentes.

---

## 9. Avisos por e-mail

Destinatários: **andrejosemeurer@gmail.com** e **eriikabianca12@gmail.com**.
Disparo em: confirmação, alteração, cancelamento, pedido de aumento, presente reservado/pago.
Conteúdo: família, quem vem, crianças de colo, lotação atualizada (ou item/valor/mensagem).

**Ação do casal (uma vez):** no painel do Cloudflare → domínio `operacaoluademel.com` → **Email Routing** → ativar → adicionar os dois e-mails como destino → **cada um clica no link de verificação** que chega na caixa de entrada.

---

## 10. Pendências que NÃO travam a construção

- Horário definitivo com o padre (missa e cerimônia juntas ou cerimônia após a missa) — **decidir antes de enviar os convites** (sugestão: até fim de janeiro, envio em fevereiro).
- Cor do terno dos padrinhos.
- Fotos da capela (para a ilustração).
- Pino exato no Google Maps (opcional).
- Itens da lista (cadastrados pelo casal no painel).
- Equipe de mídia (moderação).

---

## 11. Plano de entrega

1. Construção na branch de desenvolvimento, testes automatizados (incluindo lotação e limites) e teste no **preview**.
2. Casal revisa no preview (celular).
3. Publicação em produção só após aprovação.
4. Convites podem começar a ser cadastrados assim que publicado; envio depois do horário fechado.
