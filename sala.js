/*
 * PLAYWEB 32: sala online por código. GPL-3.0.
 *
 * O anfitrião roda o jogo e transmite imagem e som por WebRTC. O convidado manda só os
 * botões, que entram como jogador 2. O PeerJS cuida da sinalização (juntar os dois pelo
 * código); depois disso a conexão é direta entre os navegadores.
 */
"use strict";

window.Sala = (function () {
  const PREFIXO = "playweb32-";
  const ALFABETO = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // sem I, L, O, 0 e 1
  const PRAZO = 15000;

  let peer = null, canal = null, chamada = null, fluxo = null, papel = null, codigo = "", relogio = null, prazo = null;
  let ouvir = {};
  const emitir = (nome, ...a) => ouvir[nome]?.(...a);

  function gerarCodigo() {
    const n = crypto.getRandomValues(new Uint32Array(6));
    return [...n].map((v) => ALFABETO[v % ALFABETO.length]).join("");
  }
  function carregarPeerJS(url) {
    if (window.Peer) return Promise.resolve();
    return new Promise((ok, falha) => {
      const s = document.createElement("script");
      s.src = url;
      s.onload = ok;
      s.onerror = () => falha(new Error(`Não encontrei ${url}.`));
      document.head.append(s);
    });
  }
  const MENSAGENS = {
    "peer-unavailable": "Não achei essa sala. Confira o código e se o anfitrião está com a página aberta.",
    "unavailable-id": "Não consegui reservar o código. Tente criar a sala de novo.",
    "browser-incompatible": "Este navegador não tem suporte a WebRTC.",
    network: "Não consegui falar com o servidor de salas. Verifique a internet.",
    "server-error": "O servidor de salas está fora do ar. Tente mais tarde.",
  };

  async function abrirPeer(cfg, id) {
    await carregarPeerJS(cfg.biblioteca);
    return new Promise((ok, falha) => {
      peer = id ? new window.Peer(id, cfg.servidor) : new window.Peer(cfg.servidor);
      const limite = setTimeout(() => falha(new Error(MENSAGENS.network)), PRAZO);
      peer.on("open", () => { clearTimeout(limite); ok(); });
      peer.on("error", (e) => {
        clearTimeout(limite);
        console.warn("Sala:", e.type, e);
        const erro = new Error(MENSAGENS[e.type] || "A conexão com a sala falhou.");
        falha(erro);
        if (e.type === "peer-unavailable" || !peer?.open) { encerrar(); emitir("erro", erro.message); }
      });
      peer.on("disconnected", () => { if (peer && !peer.destroyed) peer.reconnect(); }); // só a sinalização caiu
    });
  }

  /* Confere cada mensagem: ela vem de outra pessoa. */
  function receberEntrada(m) {
    if (!Array.isArray(m) || m.length !== 2) return;
    const [i, v] = m;
    if (!Number.isInteger(i) || i < 0 || i > 23 || !Number.isFinite(v)) return;
    emitir("entrada", i, i >= 16 ? Math.max(0, Math.min(0x7fff, Math.round(v))) : v ? 1 : 0);
  }
  function medirAtraso() {
    clearInterval(relogio);
    relogio = setInterval(() => { if (canal?.open) canal.send({ ping: performance.now() }); }, 2000);
  }
  function tratarPing(m) {
    if (typeof m?.ping === "number") { canal.send({ pong: m.ping }); return true; }
    if (typeof m?.pong === "number") { emitir("atraso", Math.round(performance.now() - m.pong)); return true; }
    return false;
  }
  function soltarBotoes() { for (let i = 0; i < 24; i++) emitir("entrada", i, 0); }

  function transmitir() {
    if (papel !== "anfitriao" || !canal?.open || !fluxo || chamada) return;
    chamada = peer.call(canal.peer, fluxo);
    const pc = chamada.peerConnection;
    pc?.addEventListener("connectionstatechange", async () => {
      if (pc.connectionState !== "connected") return;
      const envio = pc.getSenders().find((s) => s.track?.kind === "video");
      if (!envio) return;
      const p = envio.getParameters();
      if (!p.encodings?.length) return;
      const altura = envio.track.getSettings().height || 480;
      p.encodings[0].maxBitrate = 4_000_000;
      p.encodings[0].maxFramerate = 60;
      p.encodings[0].scaleResolutionDownBy = Math.max(1, altura / 480);
      p.degradationPreference = "maintain-framerate";
      envio.setParameters(p).catch(() => {});
    });
  }

  async function criar(cfg, eventos) {
    encerrar();
    ouvir = eventos;
    papel = "anfitriao";
    codigo = gerarCodigo();
    try { await abrirPeer(cfg, PREFIXO + codigo); } catch (e) { encerrar(); throw e; }
    peer.on("connection", (c) => {
      if (canal) { c.on("open", () => { c.send({ cheia: true }); setTimeout(() => c.close(), 500); }); return; }
      canal = c;
      c.on("open", () => { medirAtraso(); transmitir(); emitir("entrou"); });
      c.on("data", (m) => { if (!tratarPing(m)) receberEntrada(m); });
      c.on("close", () => {
        if (canal !== c) return;
        canal = null;
        chamada?.close(); chamada = null;
        clearInterval(relogio);
        soltarBotoes();
        emitir("saiu");
      });
    });
    return codigo;
  }

  async function entrar(cfg, cod, eventos) {
    encerrar();
    ouvir = eventos;
    papel = "convidado";
    codigo = cod;
    try { await abrirPeer(cfg); } catch (e) { encerrar(); throw e; }
    peer.on("call", (c) => {
      chamada = c;
      c.answer();
      c.on("stream", (s) => {
        c.peerConnection?.getReceivers().forEach((r) => { try { r.jitterBufferTarget = 0; r.playoutDelayHint = 0; } catch { /* opcional */ } });
        emitir("imagem", s);
      });
    });
    canal = peer.connect(PREFIXO + cod, { reliable: true, serialization: "json" });
    prazo = setTimeout(() => {
      if (canal?.open) return;
      encerrar();
      emitir("erro", "Não consegui conectar. A rede de um dos lados pode bloquear conexões diretas.");
    }, PRAZO);
    canal.on("open", () => { clearTimeout(prazo); medirAtraso(); emitir("entrou"); });
    canal.on("data", (m) => {
      if (m?.cheia) { encerrar(); emitir("erro", "Esta sala já tem dois jogadores."); return; }
      tratarPing(m);
    });
    canal.on("close", () => { if (papel) { encerrar(); emitir("saiu"); } });
  }

  function encerrar() {
    clearInterval(relogio);
    clearTimeout(prazo);
    const p = peer;
    if (papel === "anfitriao" && canal) soltarBotoes();
    papel = null; peer = null; canal = null; chamada = null; codigo = "";
    p?.destroy();
  }

  return {
    criar, entrar, encerrar,
    enviar(i, v) { if (canal?.open) canal.send([i, v]); },
    definirFluxo(s) { fluxo = s; transmitir(); },
    get papel() { return papel; },
    get codigo() { return codigo; },
    get conectada() { return !!canal?.open; },
  };
})();
