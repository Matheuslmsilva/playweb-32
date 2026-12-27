/*
 * PLAYWEB 32: player web de PlayStation 1.
 * Copyright (C) 2026. Distribuído sob a GNU GPL-3.0, sem garantia.
 * Baseado no EmulatorJS (GPL-3.0) com o core PCSX-ReARMed (GPL-2.0).
 */
"use strict";

/* =====================================================================
 * CONFIGURAÇÃO: ajuste aqui
 * ===================================================================== */
const CONFIG = {
  // Pasta `data/` do EmulatorJS 4.2.3, relativa ao index.html (termine com "/").
  pastaData: "data/",
  core: "psx", // o EmulatorJS resolve para pcsx_rearmed

  filtroPadrao: "assets/overlays/crt-ps1-overlay.png",
  openBios: "bios/openbios.bin", // código aberto (MIT), pode ser publicada

  aberturaMs: 4200,
  // Com BIOS local aparece a abertura dela, então a nossa é pulada. true = mostra as duas.
  aberturaComBiosLocal: false,

  // Core multithread: exige cabeçalhos COOP/COEP, que o GitHub Pages não envia.
  // O PS1 não precisa. Se ligar e o navegador bloquear, volta sozinho para uma thread.
  threads: false,

  idioma: "pt-BR",
  volume: 1,                 // 0 a 1
  ocultarBarraMs: 2800,      // em tela cheia
  salvarMemoryCardMs: 15000,

  sala: {
    biblioteca: "lib/peerjs.min.js",
    // {} usa o servidor público e gratuito do PeerJS (só apresenta um navegador ao outro).
    // Servidor próprio: { host: "seu.servidor", port: 443, path: "/", secure: true }
    servidor: {},
  },

  // O pcsx_rearmed desta versão só renderiza em 1x: não há upscaling para desligar.
  opcoesCore: {},
  opcoesRetroArch: {
    video_smooth: "false",        // sem filtro bilinear
    video_shader_enable: "false", // sem shaders internos
    video_force_aspect: "false",  // a imagem preenche o canvas; a proporção 4:3 vem do CSS
  },
};

// Índices do RetroPad: 0 Cruz, 1 Quadrado, 2 Select, 3 Start, 4-7 direcional,
// 8 Círculo, 9 Triângulo, 10 L1, 11 R1, 12 L2, 13 R2, 14 L3, 15 R3, 16-23 analógicos.
// value = teclado; value2 = controle (BUTTON_1 é o botão de baixo, BUTTON_2 o da direita).
const BOTOES_CONTROLE = {
  0: "BUTTON_1", 1: "BUTTON_3", 2: "SELECT", 3: "START",
  4: "DPAD_UP", 5: "DPAD_DOWN", 6: "DPAD_LEFT", 7: "DPAD_RIGHT",
  8: "BUTTON_2", 9: "BUTTON_4",
  10: "LEFT_TOP_SHOULDER", 11: "RIGHT_TOP_SHOULDER",
  12: "LEFT_BOTTOM_SHOULDER", 13: "RIGHT_BOTTOM_SHOULDER",
  14: "LEFT_STICK", 15: "RIGHT_STICK",
  16: "LEFT_STICK_X:+1", 17: "LEFT_STICK_X:-1", 18: "LEFT_STICK_Y:+1", 19: "LEFT_STICK_Y:-1",
  20: "RIGHT_STICK_X:+1", 21: "RIGHT_STICK_X:-1", 22: "RIGHT_STICK_Y:+1", 23: "RIGHT_STICK_Y:-1",
};
const TECLAS_JOGADOR_1 = {
  0: "x", 1: "z", 2: "shift", 3: "enter",
  4: "up arrow", 5: "down arrow", 6: "left arrow", 7: "right arrow",
  8: "c", 9: "s", 10: "q", 11: "e", 12: "1", 13: "3",
  16: "h", 17: "f", 18: "g", 19: "t", 20: "l", 21: "j", 22: "k", 23: "i",
};
// Botão físico (layout padrão da Gamepad API) -> RetroPad. Usado pelo convidado da sala.
const PAD_PADRAO = { 0: 0, 1: 8, 2: 1, 3: 9, 4: 10, 5: 11, 6: 12, 7: 13, 8: 2, 9: 3, 10: 14, 11: 15, 12: 4, 13: 5, 14: 6, 15: 7 };
const TECLAS_CONVIDADO = {
  x: 0, z: 1, shift: 2, enter: 3, arrowup: 4, arrowdown: 5, arrowleft: 6, arrowright: 7, c: 8, s: 9, q: 10, e: 11,
  1: 12, 3: 13, h: 16, f: 17, g: 18, t: 19, l: 20, j: 21, k: 22, i: 23,
};

/* =====================================================================
 * UTILIDADES
 * ===================================================================== */
const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...filhos) => { const e = Object.assign(document.createElement(tag), props); e.append(...filhos); return e; };
const extensao = (nome) => nome.split(".").pop().toLowerCase();
const semExtensao = (nome) => nome.replace(/\.[^.]+$/, "");
const TAMANHO_BIOS = 512 * 1024;
const EH_TV = /\bAFT|Silk|SMART-TV|GoogleTV|Android TV/i.test(navigator.userAgent);
const lerLocal = (chave, padrao) => { try { return { ...padrao, ...JSON.parse(localStorage.getItem(chave) || "{}") }; } catch { return { ...padrao }; } };
const guardar = (chave, valor) => { try { localStorage.setItem(chave, JSON.stringify(valor)); } catch { /* modo privado */ } };

/* O EmulatorJS corta nomes com # e ? e o RetroArch usa o nome do arquivo para
 * nomear o Memory Card. Trocamos os caracteres problemáticos por "_". */
const nomeSeguro = (nome) => nome.replace(/[#<$+%>!`&*'|{}/\\?"=@:^\r\n]/g, "_").trim();
const escapar = (t) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/* html: só textos fixos deste arquivo; nomes de arquivos passam por escapar() */
function aviso(html, erro = false) {
  $("avisos").append(el("p", { innerHTML: html, className: erro ? "erro" : "" }));
}
let relogioRecado;
function recado(texto, ms = 2800) {
  $("recado").textContent = texto;
  $("recado").classList.add("visivel");
  clearTimeout(relogioRecado);
  relogioRecado = setTimeout(() => $("recado").classList.remove("visivel"), ms);
}

/* Estados: vazio, pronto (disco escolhido), abrindo, jogando, remoto (convidado de uma sala) */
let estado = "vazio";
function mudarEstado(novo) {
  estado = novo;
  document.body.dataset.estado = novo;
  $("bandeja").hidden = !(novo === "vazio" || novo === "pronto");
  $("b-reiniciar").disabled = novo !== "jogando";
  aplicarFiltro();
  aplicarToque();
  atualizarLigar();
}

/* =====================================================================
 * INDEXEDDB: BIOS local, filtro personalizado e save states
 * (o Memory Card é gravado pelo sistema de arquivos do emulador, também em IndexedDB)
 * ===================================================================== */
const banco = {
  _db: null,
  abrir() {
    return this._db ??= new Promise((ok, falha) => {
      const req = indexedDB.open("ps1-web-player", 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore("arquivos");
        req.result.createObjectStore("estados");
      };
      req.onsuccess = () => ok(req.result);
      req.onerror = () => falha(req.error);
    });
  },
  async _op(loja, modo, fn) {
    const db = await this.abrir();
    return new Promise((ok, falha) => {
      const tx = db.transaction(loja, modo);
      const req = fn(tx.objectStore(loja));
      tx.oncomplete = () => ok(req.result);
      tx.onerror = tx.onabort = () => falha(tx.error);
    });
  },
  ler(loja, chave) { return this._op(loja, "readonly", (s) => s.get(chave)); },
  gravar(loja, chave, valor) { return this._op(loja, "readwrite", (s) => s.put(valor, chave)); },
  apagar(loja, chave) { return this._op(loja, "readwrite", (s) => s.delete(chave)); },
};

/* =====================================================================
 * PREFERÊNCIAS E PERFIS (localStorage)
 * ===================================================================== */
const CHAVE_PREFS = "ps1-web-player:prefs";
const prefs = lerLocal(CHAVE_PREFS, { filtroLigado: true, opacidade: 25, mistura: "multiply", mudo: false, slot: "1", bios: "hle", toque: null });
prefs.opacidade = Math.min(60, prefs.opacidade);
const salvarPrefs = () => guardar(CHAVE_PREFS, prefs);

const CORES = ["#5fd0e6", "#ffb057", "#8fd694", "#f28fb1", "#b8a4ff", "#e9edf6"];
const perfis = lerLocal("playweb32:perfis", { atual: "p1", lista: [{ id: "p1", nome: "Jogador 1", cor: 0 }] });
const perfil = () => perfis.lista.find((p) => p.id === perfis.atual) || perfis.lista[0];
const salvarPerfis = () => guardar("playweb32:perfis", perfis);
/* O primeiro perfil usa a pasta original, para não perder Memory Cards já gravados. */
const pastaSaves = () => (perfil().id === "p1" ? "/data/saves" : `/data/saves/perfis/${perfil().id}`);

function pintarAvatar(e, p) { e.style.background = CORES[p.cor] || CORES[0]; e.textContent = (p.nome.trim()[0] || "?").toUpperCase(); }
function mostrarPerfil() {
  pintarAvatar($("avatar-topo"), perfil());
  $("nome-topo").textContent = perfil().nome;
  $("btn-perfil").setAttribute("aria-label", `Perfil: ${perfil().nome}`);
  mostrarConquistas();
}
function montarPerfis() {
  $("lista-perfis").replaceChildren(...perfis.lista.map((p) => {
    const av = el("span", { className: "avatar" });
    pintarAvatar(av, p);
    const b = el("button", { type: "button", onclick: () => trocarPerfil(p.id) }, av, p.nome || "Sem nome");
    b.setAttribute("aria-pressed", String(p.id === perfil().id));
    b.setAttribute("role", "radio");
    b.setAttribute("aria-checked", String(p.id === perfil().id));
    return b;
  }));
  if (document.activeElement !== $("p-nome")) $("p-nome").value = perfil().nome;
  $("p-cores").replaceChildren(...CORES.map((c, i) => {
    const b = el("button", { type: "button", onclick: () => { perfil().cor = i; salvarPerfis(); mostrarPerfil(); montarPerfis(); $("p-cores").children[i].focus(); } });
    b.style.background = c;
    b.setAttribute("role", "radio");
    b.setAttribute("aria-label", `Cor ${i + 1}`);
    b.setAttribute("aria-checked", String(perfil().cor === i));
    return b;
  }));
  $("aviso-perfil").hidden = estado !== "jogando";
  $("p-novo").disabled = perfis.lista.length >= 6;
}
async function trocarPerfil(id) {
  if (id === perfil().id) return;
  const emJogo = estado === "jogando" || estado === "abrindo";
  if (emJogo) await sincronizar(); // grava no cartão do perfil que está saindo
  perfis.atual = id;
  salvarPerfis();
  if (emJogo) return recarregar();
  mostrarPerfil();
  montarPerfis();
}
function novoPerfil() {
  const p = { id: "p" + Date.now().toString(36), nome: `Jogador ${perfis.lista.length + 1}`, cor: perfis.lista.length % CORES.length };
  perfis.lista.push(p);
  salvarPerfis();
  trocarPerfil(p.id).then(() => $("p-nome").select());
}

/* =====================================================================
 * CONQUISTAS (por perfil)
 * ===================================================================== */
const CONQUISTAS = [
  ["boot", "Primeiro Boot", "Ligue o console com um jogo"],
  ["card", "Bloco Ocupado", "Faça o primeiro save no Memory Card"],
  ["state", "Volta no Tempo", "Carregue um save state"],
  ["sessao", "Mais Uma Fase", "Jogue 30 minutos seguidos"],
  ["tubo", "Modo Tubo", "Jogue 10 minutos com o filtro CRT ligado"],
  ["estante", "Estante Cheia", "Ligue 5 jogos diferentes"],
  ["dupla", "Sofá Dividido", "Jogue com dois controles conectados"],
  ["sala", "Partida em Sala", "Jogue com alguém pela internet"],
];
const chaveProgresso = () => `playweb32:progresso:${perfil().id}`;
const lerProgresso = () => lerLocal(chaveProgresso(), { feitas: {}, jogos: [] });

let filaTrofeus = Promise.resolve();
function conquistar(id) {
  const p = lerProgresso();
  if (p.feitas[id]) return;
  p.feitas = { ...p.feitas, [id]: Date.now() };
  guardar(chaveProgresso(), p);
  mostrarConquistas();
  const [, nome, desc] = CONQUISTAS.find((c) => c[0] === id);
  const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
  filaTrofeus = filaTrofeus.then(async () => {
    $("trofeu-nome").textContent = nome;
    $("trofeu-desc").textContent = desc;
    $("trofeu").classList.add("visivel");
    await espera(4200);
    $("trofeu").classList.remove("visivel");
    await espera(400);
  });
}
function mostrarConquistas() {
  const { feitas } = lerProgresso();
  const n = CONQUISTAS.filter((c) => feitas[c[0]]).length;
  $("contador").textContent = `${n}/${CONQUISTAS.length}`;
  $("btn-conquistas").setAttribute("aria-label", `Conquistas: ${n} de ${CONQUISTAS.length}`);
  $("lista-conquistas").replaceChildren(...CONQUISTAS.map(([id, nome, desc]) => {
    const li = el("li", { className: feitas[id] ? "feita" : "" });
    li.innerHTML = '<svg class="ic"><use href="#i-taca"/></svg>';
    li.append(el("b", { textContent: nome }), feitas[id] ? el("time", { textContent: new Date(feitas[id]).toLocaleDateString("pt-BR") }) : el("span"),
      el("small", { textContent: desc }));
    return li;
  }));
}
/* Uma vez por segundo durante o jogo. */
let segundosSessao = 0, segundosTubo = 0;
function contarTempo() {
  if (estado !== "jogando" || emu.paused || document.hidden) return;
  if (++segundosSessao >= 1800) conquistar("sessao");
  if (prefs.filtroLigado && prefs.opacidade > 0 && ++segundosTubo >= 600) conquistar("tubo");
  if (segundosSessao % 60 === 30 && padsConectados().length >= 2) conquistar("dupla");
}

/* =====================================================================
 * VERIFICAÇÃO DO AMBIENTE
 * ===================================================================== */
let ambienteOk = true;
let usarThreads = false;

async function verificarAmbiente() {
  const bloquear = (html) => { ambienteOk = false; aviso(html, true); atualizarLigar(); };
  if (location.protocol === "file:") {
    return bloquear("Você abriu o arquivo direto do disco (<code>file://</code>) e o navegador bloqueia o emulador nesse modo. " +
      "Abra um terminal nesta pasta, rode <code>python -m http.server 8080 --bind 127.0.0.1</code> e acesse <code>http://localhost:8080</code>.");
  }
  if (typeof WebAssembly !== "object") return bloquear("Este navegador não tem suporte a WebAssembly. Use uma versão atual do Chrome, Edge, Firefox ou Safari.");
  if (CONFIG.threads) usarThreads = typeof SharedArrayBuffer === "function" && window.crossOriginIsolated;

  const existe = async (caminho) => { try { return (await fetch(CONFIG.pastaData + caminho, { method: "HEAD" })).ok; } catch { return false; } };
  const webgl2 = !!document.createElement("canvas").getContext("webgl2");
  const core = `cores/pcsx_rearmed${usarThreads ? "-thread" : ""}${webgl2 ? "" : "-legacy"}-wasm.data`;
  const [temLoader, temCore] = await Promise.all([existe("loader.js"), existe(core)]);
  if (!temLoader) {
    bloquear(`Não encontrei o EmulatorJS em <code>${escapar(CONFIG.pastaData)}</code>. Coloque a pasta <code>data/</code> ao lado do index.html.`);
  } else if (!temCore) {
    bloquear(`Falta o core do PS1: <code>${escapar(CONFIG.pastaData + core)}</code>.`);
  }
}

/* =====================================================================
 * BIOS: HLE (padrão), OpenBIOS ou arquivo local
 * ===================================================================== */
let biosLocal = null; // { nome, dados }
let biosEmUso = null; // modo com que o jogo atual foi ligado

const modoBios = () => (prefs.bios === "local" && !biosLocal ? "hle" : prefs.bios);

function mostrarBios() {
  const m = modoBios();
  $("txt-bios").textContent = { hle: "BIOS HLE Ativa", openbios: "OpenBIOS Ativa", local: "BIOS Local Carregada" }[m];
  $("btn-bios").dataset.bios = m;
  document.querySelectorAll("#dlg-bios [data-bios]").forEach((b) => {
    b.setAttribute("aria-checked", String(b.dataset.bios === m));
    if (b.dataset.bios === "local") b.disabled = !biosLocal;
  });
  $("desc-local").textContent = biosLocal ? `${biosLocal.nome}, guardada neste navegador.` : "Escolha o arquivo do seu console (512 KB). Ele não sai do seu aparelho.";
  $("bios-apagar").hidden = !biosLocal;
}
function escolherBios(modo) { prefs.bios = modo; salvarPrefs(); mostrarBios(); }

async function receberBios(arquivo) {
  const errado = arquivo.size !== TAMANHO_BIOS;
  $("erro-bios").hidden = !errado;
  if (errado) { $("erro-bios").textContent = `${arquivo.name} não parece uma BIOS de PS1: o arquivo deve ter exatamente 512 KB.`; return; }
  biosLocal = { nome: arquivo.name, dados: await arquivo.arrayBuffer() };
  escolherBios("local");
  banco.gravar("arquivos", "bios", biosLocal).catch(() => recado("O navegador não deixou guardar a BIOS; ela vale só nesta sessão"));
}
/* Devolve { modo, caminho, dados }. Se a OpenBIOS não carregar, cai para o HLE. */
async function resolverBios() {
  const m = modoBios();
  if (m === "local") {
    const n = biosLocal.nome.toLowerCase(); // o core procura a BIOS por nomes conhecidos
    return { modo: m, caminho: "/" + (/^(scph\d+|psxonpsp660)\.bin$/.test(n) ? n : "scph5501.bin"), dados: new Uint8Array(biosLocal.dados) };
  }
  if (m === "openbios") {
    try {
      const r = await fetch(CONFIG.openBios);
      const dados = new Uint8Array(await r.arrayBuffer());
      if (r.ok && dados.length === TAMANHO_BIOS) return { modo: m, caminho: "/scph1001.bin", dados };
    } catch { /* usa o HLE */ }
    recado("Não encontrei a OpenBIOS. Usando HLE.", 4000);
  }
  return { modo: "hle" };
}

/* =====================================================================
 * JOGO: valida e monta os arquivos para o emulador
 * ===================================================================== */
let jogo = null; // { nome, principal: File, extras: { "/caminho": File }, discos: [nomes] }

/* .bin sem .cue: lê o primeiro setor para descobrir o formato e cria um .cue. */
async function criarCue(bin, nomeBin) {
  const c = new Uint8Array(await bin.slice(0, 16).arrayBuffer());
  const bruto = c[0] === 0 && c[11] === 0 && c.subarray(1, 11).every((b) => b === 0xff);
  const modo = bruto ? `MODE${c[15] === 1 ? 1 : 2}/2352` : "MODE1/2048";
  return `FILE "${nomeBin}" BINARY\n  TRACK 01 ${modo}\n    INDEX 01 00:00:00\n`;
}

async function prepararJogo(arquivos) {
  const porExt = (e) => arquivos.filter((f) => extensao(f.name) === e);
  const cues = porExt("cue");
  const bins = porExt("bin");
  const unicos = arquivos.filter((f) => ["chd", "pbp", "iso"].includes(extensao(f.name)));
  if (!cues.length && !bins.length && !unicos.length) {
    throw new Error("Formato não aceito. Use .chd, .pbp, .iso ou .cue junto com os .bin.");
  }

  const discos = []; // cada item: { original, arquivo }
  const extras = {};

  for (const f of unicos) {
    // O core aceita um .chd inválido sem avisar e abre sem disco; conferimos a assinatura aqui.
    if (extensao(f.name) === "chd" && await f.slice(0, 8).text() !== "MComprHD") {
      throw new Error(`${f.name} não é um .chd válido. O arquivo pode estar corrompido.`);
    }
    discos.push({ original: f.name, arquivo: new File([f], nomeSeguro(f.name)) });
  }
  for (const cue of cues) {
    const faltando = [];
    const texto = (await cue.text()).replace(/^(\s*FILE\s+)(?:"([^"]+)"|(\S+))/gim, (_, ini, comAspas, sem) => {
      const pedido = (comAspas || sem).split(/[\\/]/).pop();
      const achado = arquivos.find((f) => f.name.toLowerCase() === pedido.toLowerCase());
      if (!achado) { faltando.push(pedido); return ""; }
      const seguro = nomeSeguro(achado.name);
      extras["/" + seguro] = achado;
      return `${ini}"${seguro}"`;
    });
    if (faltando.length) {
      throw new Error(`O ${cue.name} precisa de: ${faltando.join(", ")}. Selecione o .cue e todos os .bin juntos.`);
    }
    discos.push({ original: cue.name, arquivo: new File([texto], nomeSeguro(cue.name)) });
  }
  if (!cues.length && bins.length) {
    if (bins.length > 1) throw new Error("São vários .bin sem o .cue. Selecione também o arquivo .cue do jogo.");
    const nome = nomeSeguro(bins[0].name);
    extras["/" + nome] = bins[0];
    discos.push({ original: bins[0].name, arquivo: new File([await criarCue(bins[0], nome)], semExtensao(nome) + ".cue") });
  }

  discos.sort((a, b) => a.original.localeCompare(b.original, undefined, { numeric: true }));
  let principal = discos[0].arquivo;
  let nome = semExtensao(discos[0].original);

  if (discos.length > 1) { // vários discos: monta uma lista .m3u para poder trocar durante o jogo
    nome = nome.replace(/\s*[([](?:disc|disk|disco|cd)\s*\d+[^)\]]*[)\]]/i, "").trim() || nome;
    for (const d of discos) extras["/" + d.arquivo.name] = d.arquivo;
    principal = new File([discos.map((d) => "/" + d.arquivo.name).join("\n") + "\n"], nomeSeguro(nome) + ".m3u");
  }
  return { nome, principal, extras, discos: discos.map((d) => semExtensao(d.original)) };
}

async function receberArquivos(lista) {
  const arquivos = [...lista];
  if (!arquivos.length || !["vazio", "pronto"].includes(estado)) return;
  $("bandeja-sub").classList.remove("erro");
  try {
    jogo = await prepararJogo(arquivos);
    $("bandeja-titulo").textContent = jogo.nome;
    $("bandeja-sub").textContent = jogo.discos.length > 1 ? `${jogo.discos.length} discos. Selecionar outro jogo` : "Selecionar outro jogo";
    $("bandeja-dica").hidden = true;
    mudarEstado("pronto");
    $("b-ligar").focus();
  } catch (e) {
    jogo = null;
    $("bandeja-titulo").textContent = "Selecionar Disco";
    $("bandeja-sub").textContent = e.message;
    $("bandeja-sub").classList.add("erro");
    mudarEstado("vazio");
  }
}
function atualizarLigar() {
  const rodando = estado === "jogando";
  $("b-ligar").disabled = !(rodando || (estado === "pronto" && ambienteOk));
  $("txt-ligar").textContent = !rodando ? "Ligar" : emu.paused ? "Continuar" : "Pausar";
  $("ic-ligar").setAttribute("href", rodando && !emu.paused ? "#i-pausa" : "#i-play");
}

/* =====================================================================
 * EMULADOR
 * ===================================================================== */
let emu = null;
let abertura = null;
let coreIniciou = null;
let saindo = false;

function mapeamentoPadrao() {
  const jogador = (teclas) => Object.fromEntries(Object.entries(BOTOES_CONTROLE).map(([i, botao]) => [i, { value: teclas[i] || "", value2: botao }]));
  return { 0: jogador(TECLAS_JOGADOR_1), 1: jogador({}), 2: {}, 3: {} };
}

async function ligar() {
  if (estado !== "pronto" || !ambienteOk) return;
  mudarEstado("abrindo");
  document.title = `${jogo.nome} | PLAYWEB 32`;
  navigator.storage?.persist?.().catch(() => {}); // pede para o navegador não limpar os saves
  segurarVoltar();

  // A abertura começa já, dentro do clique (o som depende disso), e o core carrega por trás.
  if (modoBios() !== "local" || CONFIG.aberturaComBiosLocal) {
    $("abertura").hidden = false;
    abertura = TelaAbertura.tocar($("abertura"), { duracao: CONFIG.aberturaMs, mudo: prefs.mudo });
  }
  aplicarFiltro();
  const fimAbertura = abertura ? abertura.fim : Promise.resolve();
  const inicioCore = new Promise((ok) => { coreIniciou = ok; });
  iniciarCore(await resolverBios());

  await fimAbertura;
  $("carregando").hidden = false;
  await inicioCore;
  $("carregando").hidden = true;
  $("abertura").hidden = true;
  revelar();
}

function iniciarCore(bios) {
  biosEmUso = bios.modo;
  // A BIOS vai como "arquivo externo" porque EJS_biosUrl, no EmulatorJS 4.2.3,
  // não aceita arquivo local (perde o nome, e o core procura a BIOS pelo nome).
  const extras = { ...jogo.extras };
  if (bios.dados) extras[bios.caminho] = bios.dados;

  Object.assign(window, {
    EJS_player: "#jogo",
    EJS_core: CONFIG.core,
    EJS_pathtodata: CONFIG.pastaData,
    EJS_gameUrl: jogo.principal,
    EJS_externalFiles: extras,
    // Nome fixo: faz o mapeamento de controles valer para todos os jogos.
    // O Memory Card usa o nome do arquivo do disco.
    EJS_gameName: "ps1-web-player",
    EJS_threads: usarThreads,
    EJS_language: CONFIG.idioma,
    EJS_volume: 0, // o som do jogo só entra depois da abertura
    EJS_defaultControls: mapeamentoPadrao(),
    EJS_backgroundColor: "#000",
    EJS_ready: aoPreparar,
    EJS_onGameStart: aoIniciar,
  });
  document.body.append(el("script", { src: CONFIG.pastaData + "loader.js", onerror: () => falhar("Não consegui carregar o EmulatorJS. Confira a pasta data/.") }));
}

/* Roda depois que o EmulatorJS carregou e antes de o core iniciar. */
function aoPreparar() {
  emu = window.EJS_emulator;

  // Na primeira execução o EmulatorJS 4.2.3 ignora EJS_defaultOptions. Aqui as opções valem sempre.
  const opcoes = {
    pcsx_rearmed_bios: biosEmUso === "hle" ? "HLE" : "auto",
    pcsx_rearmed_show_bios_bootlogo: biosEmUso === "hle" ? "disabled" : "enabled",
    ...CONFIG.opcoesCore,
  };
  emu.getCoreSettings = () => Object.entries(opcoes).map(([k, v]) => `${k} = "${v}"\n`).join("");

  // Acrescenta nossas opções ao retroarch.cfg, separa os saves por perfil e conecta um
  // DualShock nas portas 1 e 2 (o padrão é o controle digital, sem analógicos).
  const GM = window.EJS_GameManager.prototype;
  const cfgOriginal = GM.getRetroArchCfg;
  GM.getRetroArchCfg = function () {
    const DUALSHOCK = 517; // RETRO_DEVICE_SUBCLASS(ANALOG, 1) no pcsx_rearmed
    this.writeFile("/remaps/PCSX-ReARMed/PCSX-ReARMed.rmp",
      `input_libretro_device_p1 = "${DUALSHOCK}"\ninput_libretro_device_p2 = "${DUALSHOCK}"\n`);
    const nossas = {
      ...CONFIG.opcoesRetroArch,
      input_remapping_directory: "/remaps", input_remap_binds_enable: "true", auto_remaps_enable: "true",
    };
    return cfgOriginal.call(this).replace(/^savefile_directory.*$/m, `savefile_directory = "${pastaSaves()}"`) +
      Object.entries(nossas).map(([k, v]) => `${k} = "${v}"\n`).join("");
  };
  emu.on("saveDatabaseLoaded", (FS) => {
    pastaSaves().split("/").filter(Boolean).reduce((pai, p) => { const d = `${pai}/${p}`; try { FS.mkdir(d); } catch { /* já existe */ } return d; }, "");
  });

  // O menu de discos original falha com mais de um disco nesta versão e impede o jogo de
  // iniciar. O player usa o próprio seletor (Mais > Disco).
  emu.setupDisksMenu = () => {
    emu.disks = {};
    emu.disksMenu = document.createElement("div");
    emu.handleDisksResize = emu.changeDiskOption = () => {};
  };

  // Nomes dos botões do PS1 na janela de mapeamento (o original usa B/Y/A/X).
  // São 30 linhas por jogador; escondemos as de save state temporário e de retroceder.
  const nomes = ["Cruz", "Quadrado", "Select", "Start", "Cima", "Baixo", "Esquerda", "Direita",
    "Círculo", "Triângulo", "L1", "R1", "L2", "R2", "L3", "R3"];
  emu.controlMenu.querySelectorAll(".ejs_control_bar").forEach((linha, i) => {
    const n = i % 30;
    if (nomes[n]) linha.querySelector("label").textContent = nomes[n] + ":";
    if ([24, 25, 26, 29].includes(n)) linha.style.display = "none";
  });

  const erroOriginal = emu.startGameError.bind(emu);
  emu.startGameError = (msg) => { erroOriginal(msg); falhar(`O emulador não iniciou: ${msg}`); };

  // O jogo não recebe o controle enquanto uma janela está aberta (soltar botão sempre passa).
  const ouvintes = emu.gamepad.listeners;
  for (const tipo of ["buttondown", "axischanged"]) {
    const original = ouvintes[tipo];
    ouvintes[tipo] = (e) => { if (estado === "jogando" && !controleNoMenu()) original(e); else if (mapeando()) original(e); };
  }
  const conectou = ouvintes.connected;
  ouvintes.connected = (e) => { conectou(e); aoConectarControle(e); };

  emu.startButtonClicked(document.querySelector("#jogo .ejs_start_button"));
}

function aoIniciar() {
  // Se o core recusa a imagem, o RetroArch abre o menu dele e não há disco montado.
  if (emu.gameManager.getDiskCount() < 0) {
    falhar("O core não reconheceu esta imagem de disco. O arquivo pode estar corrompido ou incompleto.");
    return;
  }
  // Ao fechar a aba, o EmulatorJS 4.2.3 desmonta /data/saves, e a sincronização automática
  // entende isso como "apagar tudo": o Memory Card some do IndexedDB. Tiramos essa rotina;
  // a gravação ao sair é feita por gravarMemoryCard().
  emu.functions.exit = [];
  emu.pause(true); // espera a abertura terminar
  coreIniciou();
}

function revelar() {
  abertura = null;
  mudarEstado("jogando");
  emu.play(true);
  atualizarLigar();
  window.dispatchEvent(new Event("resize"));
  aplicarSom();
  setTimeout(() => { aplicarSom(); prepararFluxo(); }, 800); // as fontes de áudio só existem depois dos primeiros quadros
  new MutationObserver(() => {
    document.body.classList.toggle("mapeando", mapeando());
    window.dispatchEvent(new Event("resize"));
    if (!mapeando()) retomar();
  }).observe(emu.controlMenu, { attributes: true, attributeFilter: ["style"] });
  acordarBarra();
  focarJogo();

  const p = lerProgresso();
  if (!p.jogos.includes(jogo.nome)) { p.jogos.push(jogo.nome); guardar(chaveProgresso(), p); }
  conquistar("boot");
  if (p.jogos.length >= 5) conquistar("estante");

  setInterval(contarTempo, 1000);
  setTimeout(() => { somaCartao = somarCartao(); }, 3000);
  setInterval(gravarMemoryCard, CONFIG.salvarMemoryCardMs);
  document.addEventListener("visibilitychange", () => { if (document.hidden) gravarMemoryCard(); });
  window.addEventListener("pagehide", gravarMemoryCard);
}

function recarregar() { saindo = true; location.reload(); } // o EmulatorJS não se desmonta; recarregar é o caminho seguro
function falhar(texto) { sessionStorage.setItem("ps1-erro", texto); recarregar(); }

/* ---------- Memory Card ---------- */
let somaCartao;
function somarCartao() {
  const d = emu.gameManager.getSaveFile(false);
  return d ? d.reduce((s, b) => (Math.imul(s, 31) + b) | 0, 7) : 0;
}
/* Força o core a escrever o .srm; o sistema de arquivos em /data/saves grava no IndexedDB. */
function gravarMemoryCard() {
  if (estado !== "jogando") return;
  try {
    emu.gameManager.saveSaveFiles();
    const nova = somarCartao();
    if (somaCartao !== undefined && nova !== somaCartao) conquistar("card");
    if (somaCartao !== undefined) somaCartao = nova;
  } catch (e) { console.warn("Memory Card:", e); }
}
function sincronizar() {
  return new Promise((ok) => {
    if (estado !== "jogando") return ok();
    gravarMemoryCard();
    emu.gameManager.FS.syncfs(false, ok);
    setTimeout(ok, 3000);
  });
}

/* ---------- Save states: por perfil, jogo, modo de BIOS e slot ----------
 * O estado contém a memória do sistema, então só volta certo com a mesma BIOS. */
const chaveEstado = () => [perfil().id, jogo.nome, biosEmUso, prefs.slot].join("|");
async function salvarEstado() {
  if (estado !== "jogando") return;
  try {
    await banco.gravar("estados", chaveEstado(), { dados: emu.gameManager.getState(), data: Date.now() });
    recado(`Estado salvo no slot ${prefs.slot}`);
  } catch (e) { console.error(e); recado("Não consegui salvar o estado"); }
}
async function carregarEstado() {
  if (estado !== "jogando") return;
  try {
    let e = await banco.ler("estados", chaveEstado());
    if (!e && perfil().id === "p1" && biosEmUso === "local") e = await banco.ler("estados", `${jogo.nome}|${prefs.slot}`); // versão anterior
    if (!e) return recado(`O slot ${prefs.slot} está vazio neste modo de BIOS`);
    emu.gameManager.loadState(e.dados);
    recado(`Slot ${prefs.slot} carregado (${new Date(e.data).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })})`);
    conquistar("state");
  } catch (e) { console.error(e); recado("Não consegui carregar o estado"); }
}

/* ---------- Som ---------- */
function aplicarSom() {
  if (emu && estado === "jogando") emu.setVolume(prefs.mudo ? 0 : CONFIG.volume);
  $("remoto").muted = prefs.mudo;
  $("m-som").textContent = prefs.mudo ? "Som desligado" : "Som ligado";
  $("m-som").setAttribute("aria-pressed", String(!prefs.mudo));
}

/* ---------- Entrada do jogador deste aparelho ---------- */
function entrada(i, v) {
  if (estado === "remoto") Sala.enviar(i, v);
  else if (estado === "jogando") emu.gameManager.simulateInput(0, i, v);
}
/* Equivale ao botão ANALOG do DualShock: o core usa a combinação L1+R1+Select. */
function alternarAnalogico() {
  const apertar = (v) => [10, 11, 2].forEach((i) => emu.gameManager.simulateInput(0, i, v));
  apertar(1);
  setTimeout(() => apertar(0), 250);
  recado("Modo analógico alternado");
}
const mapeando = () => !!emu?.controlMenu && emu.controlMenu.style.display !== "none";
const focarJogo = () => { if (estado === "jogando" && !janelaAberta()) emu.elements.parent.focus({ preventScroll: true }); };

/* =====================================================================
 * CONTROLES FÍSICOS
 * ===================================================================== */
const padsConectados = () => [...(navigator.getGamepads?.() || [])].filter((p) => p?.connected);
function aoConectarControle(e) {
  const pad = navigator.getGamepads()[e.gamepadIndex];
  recado(pad && pad.mapping !== "standard" ? "Controle conectado, mas fora do padrão: confira em Mais > Mapear controles" : "Controle conectado", 4000);
}
function montarPads() {
  const lista = padsConectados();
  const dono = (p) => { const i = emu?.gamepadSelection?.indexOf(`${p.id}_${p.index}`); return i >= 0 ? `Jogador ${i + 1}` : `Jogador ${lista.indexOf(p) + 1}`; };
  $("lista-pads").replaceChildren(...(lista.length ? lista.map((p) => el("p", { textContent: `${dono(p)}: ${p.id.replace(/\s*\(.*$/, "")}` }))
    : [el("p", { textContent: "Nenhum controle detectado. Conecte e aperte um botão nele." })]));
  if (lista.length === 1) $("lista-pads").append(el("p", { className: "suave", textContent: "Com um controle só, troque para ele virar o jogador 2 e o teclado ficar com o jogador 1." }));
  $("s-trocar").disabled = estado !== "jogando" || !lista.length;
}
function trocarJogadores() {
  const s = emu.gamepadSelection;
  [s[0], s[1]] = [s[1] || "", s[0] || ""];
  emu.updateGamepadLabels();
  montarPads();
}

/* =====================================================================
 * CONTROLE NA TELA (aparece no primeiro toque durante o jogo)
 * ===================================================================== */
function aplicarToque() {
  const ver = prefs.toque === true && (estado === "jogando" || estado === "remoto");
  $("toque").hidden = !ver;
  $("console").classList.toggle("com-toque", ver);
  $("m-toque").classList.toggle("ativa", prefs.toque === true);
}
function ligarToque() {
  $("palco").addEventListener("pointerdown", (e) => {
    if (e.pointerType === "touch" && prefs.toque === null && !EH_TV && (estado === "jogando" || estado === "remoto")) {
      prefs.toque = true; salvarPrefs(); aplicarToque();
    }
  });
  $("toque").querySelectorAll("[data-b]").forEach((b) => {
    const i = Number(b.dataset.b);
    const soltar = () => { b.classList.remove("apertado"); entrada(i, 0); };
    b.addEventListener("pointerdown", (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); b.classList.add("apertado"); entrada(i, 1); });
    b.addEventListener("pointerup", soltar);
    b.addEventListener("pointercancel", soltar);
  });
  const cruz = $("cruz-toque");
  let ativos = new Set();
  const mover = (e) => {
    const r = cruz.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
    const novos = new Set();
    if (Math.hypot(x, y) > 0.1) {
      const setor = (Math.round(Math.atan2(y, x) / (Math.PI / 4)) + 8) % 8; // 0 = direita, sentido horário
      [[7], [7, 5], [5], [5, 6], [6], [6, 4], [4], [4, 7]][setor].forEach((i) => novos.add(i));
    }
    ativos.forEach((i) => { if (!novos.has(i)) entrada(i, 0); });
    novos.forEach((i) => { if (!ativos.has(i)) entrada(i, 1); });
    ativos = novos;
  };
  const soltar = () => { ativos.forEach((i) => entrada(i, 0)); ativos.clear(); };
  cruz.addEventListener("pointerdown", (e) => { e.preventDefault(); cruz.setPointerCapture(e.pointerId); mover(e); });
  cruz.addEventListener("pointermove", (e) => { if (cruz.hasPointerCapture(e.pointerId)) mover(e); });
  cruz.addEventListener("pointerup", soltar);
  cruz.addEventListener("pointercancel", soltar);
  $("toque").addEventListener("contextmenu", (e) => e.preventDefault());
}

/* =====================================================================
 * FILTRO CRT
 * ===================================================================== */
let urlFiltroProprio = null;
function aplicarFiltro() {
  const img = $("filtro");
  const origem = urlFiltroProprio || CONFIG.filtroPadrao;
  if (img.getAttribute("src") !== origem) img.src = origem;
  img.hidden = !prefs.filtroLigado || estado === "vazio" || estado === "pronto";
  img.style.opacity = prefs.opacidade / 100;
  img.style.mixBlendMode = prefs.mistura;
  $("b-filtro").setAttribute("aria-pressed", String(prefs.filtroLigado));
  $("f-opac").value = prefs.opacidade;
  $("f-opac-val").textContent = `${prefs.opacidade}%`;
  $("f-padrao").disabled = !urlFiltroProprio;
}
function mudarFiltro(campo, valor) { prefs[campo] = valor; salvarPrefs(); aplicarFiltro(); }
async function usarFiltroProprio(arquivo) {
  const url = URL.createObjectURL(arquivo);
  try { const t = new Image(); t.src = url; await t.decode(); } catch { URL.revokeObjectURL(url); return recado("Este arquivo não é uma imagem PNG válida"); }
  if (urlFiltroProprio) URL.revokeObjectURL(urlFiltroProprio);
  urlFiltroProprio = url;
  mudarFiltro("filtroLigado", true);
  banco.gravar("arquivos", "filtro", arquivo).catch(() => {});
}

/* =====================================================================
 * SALA ONLINE
 * ===================================================================== */
let imagemRemota = null;
/* Imagem e som do jogo para transmitir ao convidado. */
function prepararFluxo() {
  if (Sala.papel !== "anfitriao" || estado !== "jogando" || !emu.canvas.captureStream) return;
  const s = emu.canvas.captureStream(60);
  const v = s.getVideoTracks()[0];
  if (v) v.contentHint = "motion";
  const al = emu.Module.AL?.currentCtx;
  if (al?.audioCtx) {
    const saida = al.audioCtx.createMediaStreamDestination();
    Object.values(al.sources).forEach((f) => f?.gain?.connect(saida));
    saida.stream.getAudioTracks().forEach((t) => s.addTrack(t));
  }
  Sala.definirFluxo(s);
}
const eventosAnfitriao = {
  entrou() { recado("Jogador 2 entrou na sala", 4000); conquistar("sala"); mostrarSala(); },
  saiu() { recado("Jogador 2 saiu da sala", 4000); mostrarSala(); },
  entrada(i, v) { if (estado === "jogando") emu.gameManager.simulateInput(1, i, v); },
  atraso: mostrarAtraso,
  erro: erroSala,
};
const eventosConvidado = {
  entrou() { mostrarSala(); recado("Conectado. Esperando a imagem do anfitrião…", 6000); },
  imagem(s) {
    if (imagemRemota === s) return; // o evento chega uma vez por trilha
    imagemRemota = s;
    $("remoto").srcObject = s;
    $("remoto").hidden = false;
    aplicarSom();
    $("remoto").play().catch((e) => {
      if (e.name !== "NotAllowedError") return;
      $("remoto").muted = true; // sem som o navegador deixa começar; o próximo toque libera
      $("remoto").play().catch(() => {});
      recado("O navegador bloqueou o som. Toque na tela para ligar.", 5000);
      addEventListener("pointerdown", () => aplicarSom(), { once: true });
    });
    segurarVoltar();
    mudarEstado("remoto");
    conquistar("sala");
    fecharJanelas();
  },
  saiu() { sairDoRemoto(); recado("O anfitrião encerrou a sala", 5000); },
  atraso: mostrarAtraso,
  erro(t) { sairDoRemoto(); erroSala(t); },
};
function sairDoRemoto() {
  $("remoto").srcObject = null;
  $("remoto").hidden = true;
  imagemRemota = null;
  if (estado === "remoto") mudarEstado(jogo ? "pronto" : "vazio");
  mostrarSala();
}
function erroSala(t) { $("sala-erro").textContent = t; $("sala-erro").hidden = false; if (!$("dlg-sala").open) recado(t, 5000); mostrarSala(); }
let atrasoMs = null;
function mostrarAtraso(ms) { atrasoMs = ms; mostrarSala(); }
function mostrarSala() {
  const papel = Sala.papel;
  if (!Sala.conectada) atrasoMs = null;
  $("sala-inicio").hidden = !!papel;
  $("sala-ativa").hidden = !papel;
  $("sala-codigo").textContent = Sala.codigo;
  $("sala-estado").textContent = !Sala.conectada
    ? (papel === "anfitriao" ? "Passe este código para o jogador 2. A sala fica aberta enquanto esta página estiver aberta." : "Conectando…")
    : (papel === "anfitriao" ? "Jogador 2 conectado." : "Você é o jogador 2.") + (estado === "abrindo" || estado === "jogando" || estado === "remoto" ? "" : papel === "anfitriao" ? " Ligue o jogo para começar." : " O anfitrião ainda não ligou o jogo.")
      + (atrasoMs !== null ? ` Tempo de resposta da rede: ${atrasoMs} ms.` : "");
  $("s-sair").textContent = papel === "convidado" ? "Sair da sala" : "Encerrar sala";
  $("txt-sala").textContent = papel ? `Sala ${Sala.codigo}` : "Sala / 2P";
  $("b-sala").classList.toggle("ativa", Sala.conectada);
}
async function criarSala() {
  $("sala-erro").hidden = true;
  $("s-criar").disabled = true;
  try { await Sala.criar(CONFIG.sala, eventosAnfitriao); prepararFluxo(); } catch (e) { erroSala(e.message); }
  $("s-criar").disabled = false;
  mostrarSala();
}
async function entrarSala(e) {
  e.preventDefault();
  $("sala-erro").hidden = true;
  const cod = $("s-codigo").value.trim().toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(cod)) return erroSala("O código tem 6 letras ou números.");
  if (estado === "jogando" || estado === "abrindo") return erroSala("Para entrar em outra sala, antes use Mais > Trocar de jogo.");
  try { const p = Sala.entrar(CONFIG.sala, cod, eventosConvidado); mostrarSala(); await p; } catch (err) { erroSala(err.message); }
  mostrarSala();
}
/* Lê o controle físico do convidado e envia só o que mudou. */
let enviado = {};
function lerPadConvidado() {
  if (estado !== "remoto") { enviado = {}; return; }
  const p = padsConectados()[0];
  if (!p || controleNoMenu()) return;
  const agora = {};
  p.buttons.forEach((b, i) => { if (PAD_PADRAO[i] !== undefined) agora[PAD_PADRAO[i]] = b.pressed ? 1 : 0; });
  [[16, 17], [18, 19], [20, 21], [22, 23]].forEach(([mais, menos], i) => {
    const v = Math.abs(p.axes[i] || 0) < 0.08 ? 0 : Math.round((p.axes[i] * 0x7fff) / 512) * 512;
    agora[mais] = Math.max(0, v); agora[menos] = Math.max(0, -v);
  });
  for (const i in agora) if ((enviado[i] || 0) !== agora[i]) { enviado[i] = agora[i]; Sala.enviar(Number(i), agora[i]); }
}

/* =====================================================================
 * JANELAS, PAUSA E TELA CHEIA
 * ===================================================================== */
const janelaAberta = () => document.querySelector("dialog[open]");
let pausadoPorJanela = false;
function abrir(id) {
  if (abertura?.ativa) return;
  fecharJanelas();
  // Com alguém na sala, o jogo continua para não travar o outro jogador.
  if (estado === "jogando" && !emu.paused && !Sala.conectada) { emu.pause(true); pausadoPorJanela = true; }
  $(id).showModal();
}
function fecharJanelas() { document.querySelectorAll("dialog[open]").forEach((d) => d.close()); }
function retomar() {
  if (janelaAberta() || mapeando()) return;
  if (pausadoPorJanela) {
    pausadoPorJanela = false;
    setTimeout(() => { if (!janelaAberta() && !mapeando() && emu.paused) { emu.play(true); atualizarLigar(); } }, 120);
  }
  focarJogo();
}
function alternarPausa() {
  if (estado !== "jogando") return;
  emu.paused ? emu.play(true) : emu.pause(true);
  atualizarLigar();
  acordarBarra();
  if (!emu.paused) focarJogo();
}

const consoleEl = () => $("console");
const emTelaCheia = () => !!document.fullscreenElement || !!document.webkitFullscreenElement || consoleEl().classList.contains("cheia");
async function telaCheia() {
  const c = consoleEl();
  if (emTelaCheia()) {
    c.classList.remove("cheia");
    if (document.fullscreenElement || document.webkitFullscreenElement) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
  } else {
    // Na TV a versão simulada fica junto: se o sistema sair da tela cheia sozinho, a imagem continua grande.
    if (EH_TV) c.classList.add("cheia");
    try {
      await (c.requestFullscreen || c.webkitRequestFullscreen).call(c);
      if (EH_TV) navigator.keyboard?.lock?.(["Escape"]).catch(() => {});
      if (screen.orientation?.lock && matchMedia("(pointer: coarse)").matches) screen.orientation.lock("landscape").catch(() => {});
    } catch { c.classList.add("cheia"); } // iPhone e cliques vindos do controle
  }
  aoMudarTela();
}
function aoMudarTela() {
  $("txt-cheia").textContent = emTelaCheia() ? "Sair" : "Tela cheia";
  window.dispatchEvent(new Event("resize"));
  acordarBarra();
}

let relogioBarra;
function acordarBarra() {
  consoleEl().classList.remove("ocioso");
  clearTimeout(relogioBarra);
  relogioBarra = setTimeout(() => {
    const livre = (estado === "jogando" && !emu.paused) || estado === "remoto" || estado === "abrindo";
    if (livre && !janelaAberta() && !$("barra").matches(":focus-within")) consoleEl().classList.add("ocioso");
  }, CONFIG.ocultarBarraMs);
}
/* "Voltar" ou Select+Start: pausa e leva o foco aos botões; de novo, volta ao jogo. */
function alternarMenu() {
  if (janelaAberta()) return fecharJanelas();
  if (mapeando()) { emu.controlMenu.style.display = "none"; return; }
  if (abertura?.ativa) return abertura.pular();
  if (estado === "jogando" && !emu.paused) {
    if (!Sala.conectada) emu.pause(true);
    atualizarLigar(); acordarBarra(); $("b-ligar").focus();
  } else if (estado === "jogando") {
    alternarPausa();
  } else if (estado === "remoto") {
    acordarBarra(); $("b-sala").focus();
  }
}

/* Botão Voltar do controle remoto, do Android ou do 8BitDo: não sai da página durante o jogo. */
let guardaAtiva = false;
function segurarVoltar() {
  if (guardaAtiva) return;
  guardaAtiva = true;
  history.pushState({ playweb: 1 }, "");
}
window.addEventListener("popstate", () => {
  if (!guardaAtiva || saindo) return;
  if (["abrindo", "jogando", "remoto"].includes(estado)) {
    history.pushState({ playweb: 1 }, "");
    alternarMenu();
  } else { guardaAtiva = false; history.back(); }
});
window.addEventListener("beforeunload", (e) => {
  if (!saindo && ["jogando", "remoto"].includes(estado)) { e.preventDefault(); e.returnValue = ""; }
});

/* =====================================================================
 * NAVEGAÇÃO POR SETAS E D-PAD
 * ===================================================================== */
/* O controle físico comanda a página, e não o jogo, quando: */
const controleNoMenu = () => !!janelaAberta() || ["vazio", "pronto"].includes(estado) || (estado === "jogando" && emu.paused && !mapeando());

function moverFoco(dx, dy) {
  const raiz = janelaAberta() || (emTelaCheia() ? consoleEl() : document.body);
  const itens = [...raiz.querySelectorAll("button, input:not([type=file]), a[href], summary")]
    .filter((e) => !e.disabled && !e.closest("#toque, #jogo") && e.getClientRects().length);
  const atual = itens.includes(document.activeElement) ? document.activeElement : null;
  if (!atual) return (itens.find((e) => e.id === (estado === "vazio" ? "bandeja" : "b-ligar")) || itens[0])?.focus();
  const r = atual.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  let melhor = null, nota = Infinity;
  for (const e of itens) {
    if (e === atual) continue;
    const q = e.getBoundingClientRect();
    const frente = dx ? (dx > 0 ? q.left - r.right : r.left - q.right) : (dy > 0 ? q.top - r.bottom : r.top - q.bottom);
    if (frente < -6) continue;
    const lado = dx ? Math.max(0, q.top - cy, cy - q.bottom) : Math.max(0, q.left - cx, cx - q.right);
    if (dx && lado > r.height) continue; // para os lados, só na mesma linha
    const n = frente + lado * 2.5;
    if (n < nota) { nota = n; melhor = e; }
  }
  melhor?.focus();
  melhor?.scrollIntoView({ block: "nearest" });
}

let padAntes = {}, repetir = 0, comboDesde = 0;
function lerPadMenu() {
  const agora = {};
  for (const p of padsConectados()) {
    p.buttons.forEach((b, i) => { if (b.pressed) agora[i] = true; });
    if (p.axes[0] < -0.6) agora[14] = true; if (p.axes[0] > 0.6) agora[15] = true;
    if (p.axes[1] < -0.6) agora[12] = true; if (p.axes[1] > 0.6) agora[13] = true;
  }
  // Select + Start por 1 segundo chama os botões durante o jogo
  if (agora[8] && agora[9] && ["jogando", "remoto"].includes(estado) && !controleNoMenu()) {
    comboDesde ||= performance.now();
    if (performance.now() - comboDesde > 1000) { comboDesde = Infinity; alternarMenu(); }
  } else if (!agora[8] && !agora[9]) comboDesde = 0;

  if (controleNoMenu() && !abertura?.ativa) {
    const novo = (i) => agora[i] && !padAntes[i];
    const dir = [[12, 0, -1], [13, 0, 1], [14, -1, 0], [15, 1, 0]].find(([i]) => agora[i]);
    if (dir) {
      const [i, dx, dy] = dir;
      if (!padAntes[i] || performance.now() > repetir) {
        repetir = performance.now() + (padAntes[i] ? 130 : 420);
        const f = document.activeElement;
        if (dx && f?.type === "range") { f.value = Number(f.value) + dx * 5; f.dispatchEvent(new Event("input", { bubbles: true })); }
        else moverFoco(dx, dy);
      }
    }
    if (novo(0)) { const f = document.activeElement; f && f !== document.body ? f.click() : moverFoco(0, 1); }
    if (novo(1)) alternarMenu();
  }
  padAntes = agora;
}

/* Fase de captura: age antes do EmulatorJS, que bloqueia todas as teclas (inclusive F5 e F11). */
const teclaConvidado = (e) => TECLAS_CONVIDADO[e.key.toLowerCase()];
window.addEventListener("keydown", (e) => {
  if (e.key === "GoBack" || e.key === "BrowserBack") { if (!["vazio", "pronto"].includes(estado) || janelaAberta()) { e.preventDefault(); alternarMenu(); } return; }
  if (abertura?.ativa) return;
  const noJogo = estado === "jogando" && $("jogo").contains(document.activeElement);

  if (/^F\d+$/.test(e.key)) {
    if (noJogo) e.stopImmediatePropagation();
    const acao = { F2: salvarEstado, F4: carregarEstado, F8: () => { mudarFiltro("filtroLigado", !prefs.filtroLigado); recado(prefs.filtroLigado ? "Filtro ligado" : "Filtro desligado"); } }[e.key];
    if (acao && !e.repeat && !e.altKey && !e.ctrlKey && (estado === "jogando" || e.key === "F8")) { e.preventDefault(); acao(); }
    return;
  }
  if (noJogo && !mapeando()) {
    emu.Module.AL?.currentCtx?.audioCtx?.resume?.(); // o som pode ter ficado bloqueado se ligou pelo controle
    if (e.key === "Escape" && !document.fullscreenElement) { e.stopImmediatePropagation(); e.preventDefault(); alternarMenu(); }
    return;
  }
  if (mapeando()) return;
  if (estado === "remoto" && !janelaAberta() && !$("barra").contains(document.activeElement)) {
    const i = teclaConvidado(e);
    if (i !== undefined && !e.ctrlKey && !e.metaKey) { e.preventDefault(); if (!e.repeat) Sala.enviar(i, i >= 16 ? 0x7fff : 1); }
    return;
  }
  const seta = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
  const f = document.activeElement;
  if (seta && !(seta[0] && (f?.type === "range" || f?.type === "text"))) { e.preventDefault(); moverFoco(...seta); }
}, true);
window.addEventListener("keyup", (e) => {
  if (estado === "remoto") { const i = teclaConvidado(e); if (i !== undefined) Sala.enviar(i, 0); }
}, true);

/* =====================================================================
 * LIGAÇÃO DOS BOTÕES
 * ===================================================================== */
/* Ações que perdem progresso pedem um segundo clique. */
function comConfirmacao(botao, acao) {
  const rotulo = botao.querySelector("span") || botao;
  const texto = rotulo.textContent;
  let relogio;
  const desfazer = () => { clearTimeout(relogio); rotulo.textContent = texto; botao.classList.remove("confirmar"); };
  botao.addEventListener("click", () => {
    if (botao.classList.contains("confirmar")) { desfazer(); acao(); return; }
    rotulo.textContent = "Confirmar?";
    botao.classList.add("confirmar");
    relogio = setTimeout(desfazer, 3000);
  });
}
/* Grupo de escolha única: opções = [[valor, texto]] */
function grupo(alvo, opcoes, atual, aoEscolher) {
  alvo.replaceChildren(...opcoes.map(([v, t]) => {
    const b = el("button", { type: "button", textContent: t, onclick: () => { aoEscolher(v); grupo(alvo, opcoes, v, aoEscolher); [...alvo.children].find((c) => c.textContent === t).focus(); } });
    b.setAttribute("role", "radio");
    b.setAttribute("aria-checked", String(v === atual));
    return b;
  }));
}
function abrirMais() {
  grupo($("slots"), ["1", "2", "3", "4"].map((s) => [s, `Slot ${s}`]), prefs.slot, (s) => { prefs.slot = s; salvarPrefs(); });
  grupo($("misturas"), ["multiply", "overlay", "screen", "normal"].map((m) => [m, m]), prefs.mistura, (m) => mudarFiltro("mistura", m));
  $("sec-disco").hidden = !(estado === "jogando" && jogo.discos.length > 1);
  if (!$("sec-disco").hidden) {
    grupo($("discos"), jogo.discos.map((_, i) => [i, `Disco ${i + 1}`]), emu.gameManager.getCurrentDisk(), (i) => { emu.gameManager.setCurrentDisk(i); recado(`Disco ${i + 1} inserido`); });
  }
  abrir("dlg-mais");
}

function ligarBotoes() {
  // topo
  $("btn-bios").onclick = () => { $("erro-bios").hidden = true; mostrarBios(); abrir("dlg-bios"); };
  $("btn-perfil").onclick = () => { montarPerfis(); abrir("dlg-perfil"); };
  $("btn-conquistas").onclick = () => { mostrarConquistas(); abrir("dlg-conquistas"); };
  $("b-licencas").onclick = () => abrir("dlg-licencas");

  // barra
  $("b-ligar").onclick = () => (estado === "jogando" ? alternarPausa() : ligar());
  comConfirmacao($("b-reiniciar"), () => { gravarMemoryCard(); emu.play(true); emu.gameManager.restart(); atualizarLigar(); focarJogo(); });
  $("b-cheia").onclick = telaCheia;
  $("b-filtro").onclick = () => mudarFiltro("filtroLigado", !prefs.filtroLigado);
  $("f-opac").oninput = (e) => { prefs.filtroLigado = true; mudarFiltro("opacidade", Number(e.target.value)); };
  $("b-sala").onclick = () => { $("sala-erro").hidden = true; montarPads(); mostrarSala(); abrir("dlg-sala"); };
  $("b-mais").onclick = abrirMais;
  $("barra").addEventListener("click", (e) => { if (e.detail && e.target.closest("#b-cheia, #b-filtro")) focarJogo(); });

  // janelas
  document.querySelectorAll("dialog").forEach((d) => {
    d.addEventListener("close", retomar);
    d.addEventListener("click", (e) => { if (e.target === d) d.close(); }); // clique fora
    d.querySelectorAll("[data-fechar]").forEach((b) => { b.onclick = () => d.close(); });
  });
  document.querySelectorAll("#dlg-bios [role=radio]").forEach((b) => { b.onclick = () => escolherBios(b.dataset.bios); });
  $("bios-arquivo").onclick = () => $("in-bios").click();
  $("bios-apagar").onclick = () => { biosLocal = null; banco.apagar("arquivos", "bios").catch(() => {}); if (prefs.bios === "local") prefs.bios = "hle"; salvarPrefs(); mostrarBios(); };
  $("p-novo").onclick = novoPerfil;
  $("p-nome").oninput = (e) => { perfil().nome = e.target.value; salvarPerfis(); mostrarPerfil(); montarPerfis(); };
  $("s-criar").onclick = criarSala;
  $("s-form").onsubmit = entrarSala;
  $("s-sair").onclick = () => { const c = Sala.papel === "convidado"; Sala.encerrar(); c ? sairDoRemoto() : mostrarSala(); };
  $("s-trocar").onclick = trocarJogadores;
  $("m-salvar").onclick = async () => { await salvarEstado(); fecharJanelas(); };
  $("m-carregar").onclick = async () => { await carregarEstado(); fecharJanelas(); };
  $("m-som").onclick = () => { prefs.mudo = !prefs.mudo; salvarPrefs(); aplicarSom(); };
  $("m-toque").onclick = () => { prefs.toque = prefs.toque !== true; salvarPrefs(); aplicarToque(); };
  $("m-analogico").onclick = () => { fecharJanelas(); setTimeout(alternarAnalogico, 250); };
  $("m-controles").onclick = () => { const p = pausadoPorJanela; emu.controlMenu.style.display = ""; fecharJanelas(); pausadoPorJanela = p; };
  comConfirmacao($("m-ejetar"), async () => { recado("Gravando o Memory Card…"); await sincronizar(); recarregar(); });
  $("f-png").onclick = () => $("in-filtro").click();
  $("f-padrao").onclick = () => { URL.revokeObjectURL(urlFiltroProprio); urlFiltroProprio = null; banco.apagar("arquivos", "filtro").catch(() => {}); aplicarFiltro(); };

  // arquivos
  $("bandeja").onclick = () => $("in-jogo").click();
  for (const [id, fn] of [["in-bios", (l) => receberBios(l[0])], ["in-jogo", receberArquivos], ["in-filtro", (l) => usarFiltroProprio(l[0])]]) {
    $(id).onchange = (e) => { const l = [...e.target.files]; e.target.value = ""; if (l.length) fn(l); };
  }
  // Arrastar e soltar na página toda. A captura impede que o EmulatorJS trate o arquivo como save state.
  let nivel = 0;
  for (const tipo of ["dragenter", "dragover", "dragleave", "drop"]) {
    window.addEventListener(tipo, (e) => {
      if (![...(e.dataTransfer?.types || [])].includes("Files")) return;
      e.preventDefault(); e.stopPropagation();
      if (tipo === "dragenter") nivel++;
      if (tipo === "dragleave") nivel--;
      if (tipo === "drop") { nivel = 0; receberArquivos(e.dataTransfer.files); }
      document.body.classList.toggle("arrastando", nivel > 0);
    }, true);
  }

  for (const ev of ["pointermove", "pointerdown", "focusin"]) consoleEl().addEventListener(ev, acordarBarra);
  $("tela").addEventListener("contextmenu", (e) => { e.preventDefault(); e.stopPropagation(); }, true);
  for (const ev of ["fullscreenchange", "webkitfullscreenchange"]) document.addEventListener(ev, aoMudarTela);
  window.addEventListener("gamepadconnected", () => { if ($("dlg-sala").open) montarPads(); });
  setInterval(() => { lerPadMenu(); lerPadConvidado(); }, 16);
}

(async function () {
  ligarBotoes();
  ligarToque();
  mudarEstado("vazio");
  mostrarPerfil();
  mostrarBios();
  mostrarSala();
  aplicarSom();

  const erro = sessionStorage.getItem("ps1-erro");
  if (erro) { sessionStorage.removeItem("ps1-erro"); aviso(escapar(erro), true); }
  await verificarAmbiente();
  try {
    biosLocal ??= await banco.ler("arquivos", "bios") || null;
    const f = await banco.ler("arquivos", "filtro");
    if (f) urlFiltroProprio = URL.createObjectURL(f);
  } catch {
    aviso("O navegador bloqueou o armazenamento local (modo privado?). Dá para jogar, mas os saves não serão guardados.");
  }
  mostrarBios();
  aplicarFiltro();
})();
