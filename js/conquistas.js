/* Conquistas do PLAYWEB 32: são do player (não dos jogos) e ficam neste aparelho. */
(function () {
  "use strict";
  var DEFS = [
    { id: "boot", t: "Primeiro Boot", d: "Abra o seu primeiro jogo" },
    { id: "card", t: "Bloco Ocupado", d: "Salve no Memory Card pela primeira vez" },
    { id: "state", t: "Ponto de Controle", d: "Salve o progresso pelo menu" },
    { id: "sessao", t: "Mais Uma Fase", d: "Jogue 30 minutos seguidos" },
    { id: "h5", t: "Maratona", d: "Jogue 5 horas no total" },
    { id: "tubo", t: "Modo Tubo", d: "Jogue 10 minutos com o filtro de TV de tubo" },
    { id: "jogos10", t: "Estante Cheia", d: "Jogue 10 jogos diferentes" },
    { id: "noite", t: "Coruja", d: "Jogue entre meia-noite e 5 da manhã" },
    { id: "pad", t: "Joystick de Verdade", d: "Jogue com um joystick USB ou Bluetooth" },
    { id: "celular", t: "Controle de Bolso", d: "Jogue usando o celular como controle" },
    { id: "dupla", t: "Sofá Dividido", d: "Jogue com o jogador 2" },
    { id: "online", t: "Partida em Sala", d: "Jogue com um amigo pela internet" },
    { id: "send", t: "Carteiro", d: "Mande um jogo do celular para a TV" }
  ];
  function load(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  var got = load("playweb.ach", {}), st = load("playweb.stats", { sec: 0, crt: 0, games: {} }), session = 0, last = 0, dirty = 0;
  function byId(id) { return DEFS.filter(function (d) { return d.id === id; })[0]; }
  var C = {
    defs: DEFS, onUnlock: null,
    isUnlocked: function (id) { return !!got[id]; },
    count: function () { return DEFS.filter(function (d) { return got[d.id]; }).length; },
    unlock: function (id) {
      if (got[id] || !byId(id)) return;
      got[id] = Date.now(); save("playweb.ach", got);
      if (C.onUnlock) C.onUnlock(byId(id));
    },
    gameStarted: function (key) {
      session = 0; last = Date.now();
      C.unlock("boot");
      st.games[key] = 1;
      if (Object.keys(st.games).length >= 10) C.unlock("jogos10");
      C.flush();
    },
    input: function () { last = Date.now(); },
    // 2x por segundo durante o jogo; para de contar depois de 5 min sem apertar nada
    tick: function (sec, x) {
      if (Date.now() - last > 300000) return;
      session += sec; st.sec += sec; if (x.crt) st.crt += sec;
      if (session >= 1800) C.unlock("sessao");
      if (st.sec >= 18000) C.unlock("h5");
      if (st.crt >= 600) C.unlock("tubo");
      if (new Date().getHours() < 5 && session > 60) C.unlock("noite");
      if (x.pads) C.unlock("pad"); if (x.phones) C.unlock("celular"); if (x.coop) C.unlock("dupla");
      if (++dirty >= 40) C.flush();
    },
    flush: function () { dirty = 0; save("playweb.stats", st); }
  };
  window.Conquistas = C;
})();
