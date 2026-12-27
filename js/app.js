/*
 * PLAYWEB 32: lista de jogos + emulador de PlayStation (PCSX-ReARMed via EmulatorJS).
 * Mesma base do SNES TV. GPL-3.0, sem garantia.
 *
 * Fontes de jogos: pen drive da TV (app Tizen), jogos salvos no aparelho, celular (QR Code)
 * e Google Drive. Escrito em JavaScript antigo (ES5) para abrir também em TVs antigas.
 */
(function () {
  "use strict";

  var ROM_EXT = /\.(7z|zip|chd|pbp|iso|cue|bin|img)$/i;
  var MAXP = 2;             // jogadores
  var IS_TIZEN = typeof window.tizen !== "undefined" && !!window.tizen.filesystem;
  var COLS = 5;

  // Teclas do controle remoto Samsung
  var K = {
    LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40, ENTER: 13, BACK: 10009, EXIT: 10182,
    RED: 403, GREEN: 404, YELLOW: 405, BLUE: 406,
    PLAY: 415, PAUSE: 19, PLAYPAUSE: 10252, FF: 417, CH_UP: 427, CH_DOWN: 428,
    ESC: 27, BACKSPACE: 8
  };

  // Índices dos botões no libretro. Os nomes seguem a posição: B = ✕, A = ○, Y = □, X = △
  var BTN = { B: 0, Y: 1, SELECT: 2, START: 3, UP: 4, DOWN: 5, LEFT: 6, RIGHT: 7, A: 8, X: 9, L: 10, R: 11,
    L2: 12, R2: 13, L3: 14, R3: 15, TURBO: 27 };

  // controle remoto: as teclas coloridas seguem a cor dos símbolos (vermelho ○, verde △, amarelo □, azul ✕)
  var TV_KEYS = {};
  TV_KEYS[K.UP] = BTN.UP; TV_KEYS[K.DOWN] = BTN.DOWN; TV_KEYS[K.LEFT] = BTN.LEFT; TV_KEYS[K.RIGHT] = BTN.RIGHT;
  TV_KEYS[K.ENTER] = BTN.B; TV_KEYS[K.BLUE] = BTN.B; TV_KEYS[K.RED] = BTN.A;
  TV_KEYS[K.GREEN] = BTN.X; TV_KEYS[K.YELLOW] = BTN.Y;
  TV_KEYS[49] = BTN.L; TV_KEYS[K.CH_DOWN] = BTN.L;   // 1
  TV_KEYS[51] = BTN.R; TV_KEYS[K.CH_UP] = BTN.R;     // 3
  TV_KEYS[52] = BTN.L2; TV_KEYS[54] = BTN.R2;        // 4 e 6
  TV_KEYS[53] = BTN.START; TV_KEYS[K.PLAYPAUSE] = BTN.START; TV_KEYS[K.PLAY] = BTN.START; TV_KEYS[K.PAUSE] = BTN.START; // 5
  TV_KEYS[48] = BTN.SELECT;                          // 0
  TV_KEYS[K.FF] = BTN.TURBO;

  var PC_KEYS = {};
  PC_KEYS[K.UP] = BTN.UP; PC_KEYS[K.DOWN] = BTN.DOWN; PC_KEYS[K.LEFT] = BTN.LEFT; PC_KEYS[K.RIGHT] = BTN.RIGHT;
  PC_KEYS[90] = BTN.B; PC_KEYS[88] = BTN.A; PC_KEYS[65] = BTN.Y; PC_KEYS[83] = BTN.X;   // Z X A S
  PC_KEYS[81] = BTN.L; PC_KEYS[87] = BTN.R; PC_KEYS[69] = BTN.L2; PC_KEYS[82] = BTN.R2; // Q W E R
  PC_KEYS[13] = BTN.START; PC_KEYS[16] = BTN.SELECT; PC_KEYS[32] = BTN.TURBO;          // Enter Shift Espaço

  var $ = function (id) { return document.getElementById(id); };

  var state = {
    view: "launcher",     // launcher | loading | game | menu | help
    helpFrom: "launcher",
    games: [],
    focus: 0,
    menuFocus: 0,
    current: null,
    turbo: false,
    held: {}              // teclas seguradas → botão
  };

  // ====================================================================
  // Utilidades
  // ====================================================================
  function toast(msg, ms) {
    var t = $("toast");
    t.textContent = msg; t.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.hidden = true; }, ms || 2600);
  }

  var ICONS = {
    drive: '<svg viewBox="0 0 64 44" aria-hidden="true"><path d="M22 4h20l18 31H40z" fill="#f2b705"/><path d="M22 4L4 35l10 7 18-31z" fill="#1fa463"/>' +
      '<path d="M14 42h38l8-7H24z" fill="#4285f4"/></svg>',
    pair: '<svg viewBox="0 0 64 40" aria-hidden="true"><path d="M16 4h32a14 14 0 0 1 0 28c-5 0-8-3-10-6H26c-2 3-5 6-10 6A14 14 0 0 1 16 4z" fill="#ece9f2"/>' +
      '<path d="M15 12v10M10 17h10" stroke="#332e45" stroke-width="3.5" stroke-linecap="round"/>' +
      '<circle cx="46" cy="12.5" r="3.2" fill="#3a63c8"/><circle cx="52" cy="18" r="3.2" fill="#d6383c"/>' +
      '<circle cx="46" cy="23.5" r="3.2" fill="#e8b71f"/><circle cx="40" cy="18" r="3.2" fill="#2f9a4e"/></svg>',
    net: '<svg viewBox="0 0 64 44" aria-hidden="true"><rect x="2" y="6" width="24" height="17" rx="2" fill="#ece9f2"/><rect x="5" y="9" width="18" height="11" fill="#6c5fc7"/>' +
      '<path d="M10 27h8" stroke="#ece9f2" stroke-width="3" stroke-linecap="round"/>' +
      '<rect x="38" y="6" width="24" height="17" rx="2" fill="#ece9f2"/><rect x="41" y="9" width="18" height="11" fill="#3a63c8"/>' +
      '<path d="M46 27h8" stroke="#ece9f2" stroke-width="3" stroke-linecap="round"/>' +
      '<path d="M22 37c6 6 14 6 20 0" stroke="#8fe3a5" stroke-width="3" fill="none" stroke-linecap="round"/>' +
      '<path d="M40 33l3 4-5 1" stroke="#8fe3a5" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    phone: '<svg viewBox="0 0 56 48" aria-hidden="true"><path d="M8 4h32a3 3 0 0 1 3 3v26h-4v8H12v-8H5V7a3 3 0 0 1 3-3z" fill="#cfcbd6"/>' +
      '<path d="M9 7h30" stroke="#a9a4b3" stroke-width="2" stroke-dasharray="2 2"/>' +
      '<rect x="10" y="11" width="28" height="15" rx="2" fill="#6c5fc7"/>' +
      '<circle cx="44" cy="36" r="10" fill="#8fe3a5" stroke="#332e45" stroke-width="2.5"/>' +
      '<path d="M44 31v10M39 36h10" stroke="#1d1a24" stroke-width="3" stroke-linecap="round"/></svg>'
  };
  function setInitial(span, g, initial) {
    if (g.action && ICONS[g.action]) span.innerHTML = ICONS[g.action];
    else span.textContent = initial;
  }

  function labelBg(h, action) {
    if (action) return "repeating-linear-gradient(135deg, #3b3550 0, #3b3550 0.8rem, #332e45 0.8rem, #332e45 1.6rem)";
    return "linear-gradient(160deg, hsl(" + h + ",55%,46%), hsl(" + ((h + 40) % 360) + ",60%,28%))";
  }

  function hashHue(str) {
    var h = 0;
    for (var i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
    return Math.abs(h) % 360;
  }

  function cleanTitle(file) {
    var base = file.replace(/\.[^.]+$/, "").replace(/_/g, " ");
    var tags = [];
    base = base.replace(/\s*[\(\[]([^\)\]]*)[\)\]]/g, function (m, t) { tags.push(t); return ""; });
    base = base.replace(/\s+/g, " ").trim();
    // "Legend of Zelda, The" → "The Legend of Zelda"
    var m = base.match(/^(.*?), (The|A|An|O|Os|As)( - .*)?$/i);
    if (m) base = m[2] + " " + m[1] + (m[3] || "");
    var region = "";
    tags.forEach(function (t) {
      if (/^(U|USA|E|Europe|J|Japan|B|Brazil|World|UE|JU)$/i.test(t)) region = t;
    });
    return { title: base || file, region: region };
  }

  function fmtSize(bytes) {
    if (!bytes) return "";
    if (bytes >= 1048576) return (bytes / 1048576).toFixed(1).replace(".", ",") + " MB";
    return Math.round(bytes / 1024) + " KB";
  }

  var TV_LIKE = IS_TIZEN || /SMART-TV|Tizen|Web0S|NetCast|HbbTV|\bAFT|Silk|GoogleTV|Android TV/i.test(navigator.userAgent);
  var TOUCH = !TV_LIKE && (navigator.maxTouchPoints > 0 || "ontouchstart" in window) && !!(window.matchMedia && matchMedia("(pointer: coarse)").matches);
  // máximo = imagem 320x240 · leve = 640x480 · normal = tela inteira
  // ---- Perfis de tela: Auto / TV Antiga / TV Nova / Fire TV (localStorage "playweb.perfil") ----
  // Todos usam a resolução original do jogo; muda o jeito de ampliar e o que vai por cima.
  var PERFIS = {
    antiga: { nome: "TV Antiga", crt: true, forca: 40, audio: 128, lados: true },
    nova: { nome: "TV Nova", crt: true, forca: 15, audio: 96, lados: true },
    fire: { nome: "Fire TV", crt: false, forca: 15, audio: 160, lados: false }
  };
  var IS_FIRE = /\bAFT[A-Z0-9]*\b|\bSilk\//.test(navigator.userAgent);
  function perfilAuto() {
    if (IS_FIRE) return "fire";
    if (TOUCH) return "antiga";
    var linhas = Math.round(Math.min(screen.width, screen.height) * (window.devicePixelRatio || 1));
    var cr = /Chrome\/(\d+)/.exec(navigator.userAgent), tz = /Tizen (\d+)/.exec(navigator.userAgent);
    if (linhas >= 2160) return "nova";
    // a TV costuma informar 1080 linhas mesmo sendo 4K: decide pela idade do navegador
    return TV_LIKE && ((tz && +tz[1] >= 6) || (cr && +cr[1] >= 90)) ? "nova" : "antiga";
  }
  function perfilEscolhido() { var v = store("playweb.perfil"); return PERFIS[v] ? v : "auto"; }
  function perfilId() { var v = perfilEscolhido(); return v === "auto" ? perfilAuto() : v; }
  function perfil() { return PERFIS[perfilId()]; }
  function perfilTexto() { var v = perfilEscolhido(); return v === "auto" ? "Auto (" + perfil().nome + ")" : perfil().nome; }
  function setPerfil(v) {
    store("playweb.perfil", v);
    // o perfil traz os próprios ajustes: esquece os que foram mudados à mão no anterior
    ["crt", "crtf", "side", "res"].forEach(function (k) { try { localStorage.removeItem("playweb." + k); } catch (e) {} });
    aplicaPerfil();
  }
  function aplicaPerfil() {
    var b = document.body, id = perfilId();
    ["antiga", "nova", "fire"].forEach(function (k) { b.classList.toggle("p-" + k, k === id); });
    var m = id === "fire" ? margem() : 0;
    $("launcher").style.padding = m ? m + "vh " + m + "vw" : "";
    fitPlayer();
  }
  var RES = ["1", "1.5", "2"], MARGENS = [0, 3, 5, 8];
  // nitidez da imagem ampliada: só a TV Nova deixa subir
  function resolucao() { var v = store("playweb.res"); return perfilId() === "nova" && RES.indexOf(v) >= 0 ? +v : 1; }
  function margem() { var v = store("playweb.margem"); return v !== null && MARGENS.indexOf(+v) >= 0 ? +v : 5; }
  function proximo(lista, v) { return lista[(lista.indexOf(v) + 1) % lista.length]; }
  function trocaRes() { store("playweb.res", proximo(RES, String(resolucao()))); fitPlayer(); }
  function trocaMargem() { store("playweb.margem", proximo(MARGENS, margem())); aplicaPerfil(); }

  // O core usa WebAssembly com SIMD e memória em bloco (Chrome 91+, TVs Samsung/LG de 2023 em diante,
  // Fire TV e Android TV atualizados). Sem isso, o aparelho ainda joga recebendo a imagem de outro.
  var RODA = (function () {
    try {
      var W = window.WebAssembly;
      return !!(W && W.validate && window.BigInt64Array &&
        W.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 1, 127, 0, 3, 2, 1, 0, 5, 3, 1, 0, 1, 10, 36, 1, 34, 0, 32, 0, 32, 0, 253, 0, 4, 0, 253, 12, 1, 0, 0, 0, 2, 0, 0, 0, 3, 0, 0, 0, 4, 0, 0, 0, 253, 78, 253, 11, 4, 0, 11])) &&
        W.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 4, 1, 96, 0, 0, 3, 2, 1, 0, 5, 3, 1, 0, 1, 10, 22, 1, 20, 0, 65, 0, 65, 0, 65, 0, 252, 11, 0, 67, 0, 0, 128, 63, 252, 0, 192, 26, 11])));
    } catch (e) { return false; }
  })();
  // aparelho fraco: som e imagem mais simples de calcular
  function perfLight() { return TV_LIKE || TOUCH || perfilId() === "fire"; }
  function showFps() { try { return localStorage.getItem("playweb.fps") === "1"; } catch (e) { return false; } }

  function gameKey(g) { return g.name + "|" + (g.size || 0); }

  function store(key, val) {
    try { if (val === undefined) return localStorage.getItem(key); localStorage.setItem(key, val); } catch (e) {}
    return null;
  }

  // IndexedDB simples para os "estados salvos"
  var DB = null;
  function db() {
    if (DB) return DB;
    DB = new Promise(function (resolve, reject) {
      var req = indexedDB.open("playweb", 1);
      req.onupgradeneeded = function () {
        var d = req.result;
        if (!d.objectStoreNames.contains("states")) d.createObjectStore("states");
        d.createObjectStore("roms");    // lista: { name, size, files: [{ name, size }] }
        d.createObjectStore("blobs");   // arquivos, um por chave
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
    return DB;
  }
  function dbPut(key, val) {
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        var tx = d.transaction("states", "readwrite");
        tx.objectStore("states").put(val, key);
        tx.oncomplete = res; tx.onerror = function () { rej(tx.error); };
      });
    });
  }
  function romsAll() {
    return db().then(function (d) {
      return new Promise(function (res) {
        var out = [], tx = d.transaction("roms"), cur = tx.objectStore("roms").openCursor();
        cur.onsuccess = function () {
          var c = cur.result;
          if (c) { out.push(c.value); c.continue(); } else res(out);
        };
        cur.onerror = function () { res([]); };
      });
    }).catch(function () { return []; });
  }
  // rec = { name, size, files: [{ name, size, blob }], from }
  function romsPut(rec) {
    var meta = { name: rec.name, size: rec.size, from: rec.from || "", added: Date.now(),
      files: rec.files.map(function (f) { return { name: f.name, size: f.size }; }) };
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        var tx = d.transaction(["roms", "blobs"], "readwrite");
        rec.files.forEach(function (f) { tx.objectStore("blobs").put(f.blob, rec.name + "|" + rec.size + "/" + f.name); });
        tx.objectStore("roms").put(meta, rec.name + "|" + rec.size);
        tx.oncomplete = res; tx.onerror = tx.onabort = function () { rej(tx.error || new Error("sem espaço")); };
      });
    }).then(function () {
      try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
    });
  }
  function romsFiles(g) {
    return db().then(function (d) {
      return Promise.all(g.files.map(function (f) {
        return new Promise(function (res, rej) {
          var r = d.transaction("blobs").objectStore("blobs").get(gameKey(g) + "/" + f.name);
          r.onsuccess = function () { if (r.result) res({ name: f.name, size: f.size, blob: r.result }); else rej(new Error("arquivo sumiu do aparelho")); };
          r.onerror = function () { rej(r.error); };
        });
      }));
    });
  }
  function romsDel(g) {
    return db().then(function (d) {
      return new Promise(function (res) {
        var tx = d.transaction(["roms", "blobs"], "readwrite");
        tx.objectStore("roms")["delete"](gameKey(g));
        (g.files || []).forEach(function (f) { tx.objectStore("blobs")["delete"](gameKey(g) + "/" + f.name); });
        tx.oncomplete = res; tx.onerror = res;
      });
    });
  }
  function readAsBuffer(file) {
    return new Promise(function (res, rej) {
      var r = new FileReader();
      r.onload = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
      r.readAsArrayBuffer(file);
    });
  }
  function readAsText(blob) {
    return new Promise(function (res, rej) {
      var r = new FileReader();
      r.onload = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
      r.readAsText(blob);
    });
  }

  // ====================================================================
  // Arquivos de PlayStation: junta .cue com os .bin e os discos do mesmo jogo
  // ====================================================================
  function extOf(n) { return String(n).split(".").pop().toLowerCase(); }
  function baseOf(n) { return String(n).replace(/\.[^.]+$/, ""); }
  var DISC_RE = /\s*[\(\[](?:disc|disk|disco|cd)\s*(\d+)[^\)\]]*[\)\]]/i;
  function safeName(n) { return String(n).replace(/[#<$+%>!`&*'|{}\/\\?"=@:^\r\n]/g, "_"); }
  function cueBins(txt) {
    var out = [], re = /^\s*FILE\s+(?:"([^"]+)"|(\S+))/gim, m;
    while ((m = re.exec(txt))) out.push((m[1] || m[2]).split(/[\\\/]/).pop());
    return out;
  }
  function isBin(n) { return /\.(bin|img)$/i.test(n); }
  function isPack(n) { return /\.(7z|zip)$/i.test(n); }

  // ---------- pacotes .7z e .zip: abre num Worker e devolve os arquivos de dentro ----------
  function unpack(f, onPc) {
    return new Promise(function (res, rej) {
      var w;
      try { w = new Worker("js/extrair.js?v=" + (window.PLAYWEB_V || "")); } catch (e) { rej(new Error("este navegador não abre pacotes")); return; }
      w.onmessage = function (e) {
        var d = e.data;
        if (d.pc !== undefined) { if (onPc) onPc(d.pc); return; }
        w.terminate();
        if (d.err) rej(new Error(d.err)); else res(d.files);
      };
      w.onerror = function () { w.terminate(); rej(new Error("não consegui abrir o pacote")); };
      w.postMessage(f.blob);
    });
  }
  // troca cada pacote pelo que há dentro dele
  function expand(files, errs) {
    return files.reduce(function (p, f) {
      return p.then(function (out) {
        if (!isPack(f.name)) { out.push(f); return out; }
        return unpack(f, function (pc) { if (state.view === "loading") $("loading-text").textContent = "Abrindo " + f.name + "… " + pc + "%"; })
          .then(function (l) { return out.concat(l); }, function (e) { if (!errs) throw e; errs.push(f.name + ": " + e.message); return out; });
      });
    }, Promise.resolve([]));
  }
  // files: [{ name, size, blob }] → { games: [{ name, size, files }], errs: [texto] }
  function groupFiles(list) {
    var errs = [];
    return expand(list, errs).then(function (files) { return groupLoose(files, errs); });
  }
  // "Jogo (Track 2).bin" = "8f3a-Jogo_Track_2.bin": compara só letras e números
  function parecido(files, n, used) {
    var so = function (t) { return String(t).toLowerCase().replace(/[^a-z0-9\u00c0-\uffff]/g, ""); }, k = so(n);
    var l = files.filter(function (x) { var m = so(x.name); return isBin(x.name) && !used[x.name] && k.length > 6 && m.slice(-k.length) === k; });
    return l.length === 1 ? l[0] : null;
  }
  // hold (só em "Abrir arquivos"): guarda aqui as partes de um jogo ainda incompleto
  function groupLoose(files, errs, hold) {
    var used = {}, sets = [];
    var cues = files.filter(function (f) { return extOf(f.name) === "cue"; });
    return cues.reduce(function (p, cue) {
      return p.then(function () { return readAsText(cue.blob); }).then(function (txt) {
        var need = cueBins(txt), miss = [], got = [cue];
        need.forEach(function (n) {
          var f = files.filter(function (x) { return x.name.toLowerCase() === n.toLowerCase(); })[0] || parecido(files, n, used);
          if (f) { used[f.name] = 1; got.push(f.name === n ? f : { name: n, size: f.size, blob: f.blob }); } else miss.push(n);
        });
        if (miss.length && hold) { got.forEach(function (f) { hold.push(f); }); hold.miss = miss; }
        else if (miss.length) errs.push(cue.name + " precisa de: " + miss.join(", ") + ". Selecione o .cue e todos os .bin juntos.");
        else sets.push({ main: cue.name, files: got });
      });
    }, Promise.resolve()).then(function () {
      var soltos = files.filter(function (f) { return isBin(f.name) && !used[f.name]; });
      if (hold && soltos.length && /track[\s_]*\d+/i.test(soltos[0].name) && !(soltos.length === 1 && soltos[0].again)) {
        soltos.forEach(function (f) { hold.push(f); }); hold.cue = 1;
      } else if (soltos.length > 1 && /track[\s_]*\d+/i.test(soltos[0].name)) errs.push("São várias faixas .bin sem o .cue. Selecione também o arquivo .cue.");
      else soltos.forEach(function (f) { sets.push({ main: f.name, files: [f] }); });
      files.forEach(function (f) { if (/^(chd|pbp|iso)$/.test(extOf(f.name))) sets.push({ main: f.name, files: [f] }); });
      // discos do mesmo jogo viram um item só
      var by = {}, order = [];
      sets.forEach(function (st) {
        var m = st.main.match(DISC_RE), k = m ? baseOf(st.main).replace(DISC_RE, "") : st.main;
        st.n = m ? +m[1] : 0;
        if (!by[k]) { by[k] = []; order.push(k); }
        by[k].push(st);
      });
      return { errs: errs, games: order.map(function (k) {
        var l = by[k].sort(function (a, b) { return a.n - b.n; }), fs = [];
        l.forEach(function (st) { fs = fs.concat(st.files); });
        return { name: l.length > 1 ? k + ".m3u" : l[0].main, files: fs, size: fs.reduce(function (t, f) { return t + f.size; }, 0) };
      }) };
    });
  }
  // monta o que o emulador recebe: arquivo principal + os outros na mesma pasta
  function buildDisc(files) {
    function has(f, sig, at) {
      return readAsBuffer(f.blob.slice(0, 16)).then(function (b) {
        var u = new Uint8Array(b), t = "";
        for (var i = 0; i < sig.length; i++) t += String.fromCharCode(u[at + i]);
        return { ok: t === sig, u: u };
      });
    }
    var extras = {}, discs = [];
    var bins = {};
    files.forEach(function (f) { if (isBin(f.name)) bins[f.name.toLowerCase()] = f; });
    var mains = files.filter(function (f) { return !isBin(f.name); });
    if (!mains.length) mains = files.slice(0, 1);
    return mains.reduce(function (p, f) {
      return p.then(function () {
        var e = extOf(f.name), nm = safeName(f.name);
        if (e === "cue") return readAsText(f.blob).then(function (txt) {
          txt = txt.replace(/^(\s*FILE\s+)(?:"([^"]+)"|(\S+))/gim, function (all, ini, a, b) {
            var b0 = bins[(a || b).split(/[\\\/]/).pop().toLowerCase()];
            if (!b0) throw new Error("falta um .bin deste jogo");
            extras["/" + safeName(b0.name)] = b0.blob;
            return ini + '"' + safeName(b0.name) + '"';
          });
          discs.push(new File([txt], nm));
        });
        if (isBin(f.name)) return has(f, "\xff\xff\xff\xff", 1).then(function (r) {
          extras["/" + nm] = f.blob;
          var mode = r.ok ? "MODE" + (r.u[15] === 1 ? 1 : 2) + "/2352" : "MODE1/2048";
          discs.push(new File(['FILE "' + nm + '" BINARY\n  TRACK 01 ' + mode + "\n    INDEX 01 00:00:00\n"], baseOf(nm) + ".cue"));
        });
        if (e === "chd") return has(f, "MComprHD", 0).then(function (r) {
          if (!r.ok) throw new Error("o arquivo .chd está corrompido");
          discs.push(new File([f.blob], nm));
        });
        discs.push(new File([f.blob], nm));
      });
    }, Promise.resolve()).then(function () {
      if (discs.length < 2) {
        var d0 = discs[0];
        if (!d0 || extOf(d0.name) === "cue") return { main: d0, extras: extras, discs: 1 };
        extras["/" + d0.name] = d0;      // .chd, .pbp e .iso também ficam fora da memória
        return { main: new File(["/" + d0.name + "\n"], baseOf(d0.name) + ".m3u"), extras: extras, discs: 1 };
      }
      discs.forEach(function (d) { extras["/" + d.name] = d; });
      var list = discs.map(function (d) { return "/" + d.name; }).join("\n") + "\n";
      return { main: new File([list], baseOf(discs[0].name).replace(DISC_RE, "") + ".m3u"), extras: extras, discs: discs.length };
    });
  }

  // O EmulatorJS copia o CD inteiro para a memória (até 700 MB). Aqui o disco fica no armazenamento
  // do aparelho e o emulador recebe só os pedaços que pede; guardamos no máximo 6 MB por vez.
  var PEDACO = 262144, GUARDA = 24;
  function lePedaco(blob, n) {
    var u = URL.createObjectURL(blob.slice(n * PEDACO, (n + 1) * PEDACO)), x = new XMLHttpRequest();
    try {
      x.open("GET", u, false);
      x.overrideMimeType("text/plain; charset=x-user-defined");
      x.send();
    } finally { URL.revokeObjectURL(u); }
    var t = x.responseText, a = new Uint8Array(t.length);
    for (var i = 0; i < a.length; i++) a[i] = t.charCodeAt(i) & 255;
    return a;
  }
  function podeLerAosPoucos(blob) {
    try { return lePedaco(blob, 0).length === Math.min(PEDACO, blob.size); } catch (e) { return false; }
  }
  function discoAosPoucos(FS, path, blob) {
    var tem = {}, ordem = [], indo = {}, node = FS.createFile("/", path.slice(1), {}, true, false), ops = {}, k;
    function guarda(n, a) {
      if (tem[n]) return;
      tem[n] = a; ordem.push(n);
      if (ordem.length > GUARDA) delete tem[ordem.shift()];
    }
    function adianta(n) {                 // já busca o próximo pedaço, sem travar o jogo
      if (tem[n] || indo[n] || n * PEDACO >= blob.size) return;
      indo[n] = 1;
      readAsBuffer(blob.slice(n * PEDACO, (n + 1) * PEDACO)).then(function (b) { delete indo[n]; guarda(n, new Uint8Array(b)); }, function () { delete indo[n]; });
    }
    for (k in node.stream_ops) ops[k] = node.stream_ops[k];
    ops.read = function (stream, buffer, offset, length, position) {
      var feito = 0;
      length = Math.min(length, blob.size - position);
      while (feito < length) {
        var pos = position + feito, n = Math.floor(pos / PEDACO), a = tem[n];
        if (!a) {
          for (var t = 0; t < 3 && !(a && a.length); t++) { try { a = lePedaco(blob, n); } catch (e) { console.warn("Disco:", e); } }
          if (!a || !a.length) break;
          guarda(n, a);
        }
        var de = pos - n * PEDACO, q = Math.min(length - feito, a.length - de);
        if (q <= 0) break;
        buffer.set(a.subarray(de, de + q), offset + feito);
        feito += q;
        adianta(n + 1);
      }
      return Math.max(0, feito);
    };
    node.stream_ops = ops;
    node.usedBytes = blob.size;
  }

  function dbGet(key) {
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        var r = d.transaction("states").objectStore("states").get(key);
        r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); };
      });
    });
  }

  // ====================================================================
  // Controle remoto: registra teclas extras na TV
  // ====================================================================
  function registerTvKeys() {
    if (!window.tizen || !tizen.tvinputdevice) return;
    var wanted = ["ColorF0Red", "ColorF1Green", "ColorF2Yellow", "ColorF3Blue",
      "MediaPlayPause", "MediaPlay", "MediaPause", "MediaFastForward",
      "ChannelUp", "ChannelDown", "0", "1", "3", "4", "5", "6"];
    var supported = [];
    try { supported = tizen.tvinputdevice.getSupportedKeys().map(function (k) { return k.name; }); } catch (e) {}
    wanted.forEach(function (name) {
      if (supported.length && supported.indexOf(name) < 0) return;
      try { tizen.tvinputdevice.registerKey(name); } catch (e) {}
    });
  }

  // ====================================================================
  // Fonte 1: pen drive (Tizen)
  // ====================================================================
  function tizenStorages() {
    return new Promise(function (resolve) {
      try {
        tizen.filesystem.listStorages(function (list) {
          resolve(list.filter(function (s) {
            return s.type === "EXTERNAL" && (s.state === "MOUNTED" || !s.state);
          }));
        }, function () { resolve([]); });
      } catch (e) { resolve([]); }
    });
  }

  function tizenResolve(path) {
    return new Promise(function (resolve, reject) {
      try { tizen.filesystem.resolve(path, resolve, reject, "r"); } catch (e) { reject(e); }
    });
  }

  function tizenList(dir) {
    return new Promise(function (resolve) {
      try { dir.listFiles(resolve, function () { resolve([]); }); } catch (e) { resolve([]); }
    });
  }

  function scanTizenDir(dir, depth, out, label) {
    return tizenList(dir).then(function (files) {
      var subdirs = [], here = [];
      files.forEach(function (f) {
        if (f.name.charAt(0) === ".") return;
        if (f.isDirectory) {
          if (depth < 4 && !/^(System Volume Information|\$RECYCLE\.BIN|LOST\.DIR)$/i.test(f.name)) subdirs.push(f);
        } else if (ROM_EXT.test(f.name)) {
          here.push({ name: f.name, size: f.fileSize, source: "usb", where: label, tfile: f, path: f.fullPath });
        }
      });
      // na mesma pasta: cada .cue leva os .bin que começam com o mesmo nome
      var cues = here.filter(function (f) { return extOf(f.name) === "cue"; });
      here.forEach(function (f) {
        var e = extOf(f.name);
        if (e === "bin") {
          if (cues.some(function (c) { return f.name.indexOf(baseOf(c.name)) === 0; }) || f.size < 1048576) return;
          f.files = [f];
        } else if (e === "cue") {
          f.files = [f].concat(here.filter(function (b) { return extOf(b.name) === "bin" && b.name.indexOf(baseOf(f.name)) === 0; }));
          f.size = f.files.reduce(function (t, x) { return t + (x === f ? 0 : x.size); }, f.tfile.fileSize);
        } else f.files = [f];
        out.push(f);
      });
      return subdirs.reduce(function (p, d) {
        return p.then(function () { return scanTizenDir(d, depth + 1, out, label); });
      }, Promise.resolve());
    });
  }

  function scanUsb() {
    return tizenStorages().then(function (storages) {
      var out = [];
      return storages.reduce(function (p, s) {
        return p.then(function () {
          return tizenResolve(s.label).then(function (root) {
            return scanTizenDir(root, 0, out, s.label);
          }).catch(function () {});
        });
      }, Promise.resolve()).then(function () { return { games: out, drives: storages.length }; });
    });
  }

  function readTizenFile(g) {
    // API nova (Tizen 5.0+): FileHandle.readData()
    try {
      if (tizen.filesystem.openFile) {
        var fh = tizen.filesystem.openFile(g.path, "r");
        var data = fh.readData();
        fh.close();
        if (data && data.length) return Promise.resolve(data);
      }
    } catch (e) { /* cai para a API antiga */ }
    // API antiga: FileStream.readBytes em blocos
    return new Promise(function (resolve, reject) {
      g.tfile.openStream("r", function (fs) {
        try {
          var total = g.tfile.fileSize, buf = new Uint8Array(total), off = 0, CH = 512 * 1024;
          while (off < total) {
            var bytes = fs.readBytes(Math.min(CH, total - off));
            if (!bytes || !bytes.length) break;
            buf.set(bytes, off); off += bytes.length;
          }
          fs.close();
          resolve(off === total ? buf : buf.subarray(0, off));
        } catch (e) { reject(e); }
      }, reject, "UTF-8");
    });
  }

  // ====================================================================
  // Lista de jogos
  // ====================================================================
  var scanning = false;
  function refresh(silent) {
    if (scanning) return;
    scanning = true;
    $("source-label").textContent = "Procurando jogos…";
    var jobs = [Promise.resolve([]), romsAll()];
    if (IS_TIZEN) jobs.push(scanUsb());
    Promise.all(jobs).then(function (res) {
      var pcGames = res[0];
      var usb = res[2] || { games: [], drives: 0 };
      var local = res[1].map(function (r) {
        return { name: r.name, size: r.size, source: "local", files: r.files };
      });
      var all = usb.games.concat(pcGames, local);
      // jogos do Google Drive que ainda não estão na TV
      if (window.Drive && Drive.linked()) {
        var have = {};
        all.forEach(function (g) { have[gameKey(g)] = 1; });
        Drive.files().forEach(function (f) {
          if (!have[f.name + "|" + f.size]) all.push({ name: f.name, size: f.size, source: "drive", driveId: f.id, parts: f.parts });
        });
        local.forEach(function (g) { if (Drive.files().some(function (f) { return f.name === g.name && f.size === g.size; })) g.fromDrive = true; });
      }
      var seen = {};
      all = all.filter(function (g) { var k = g.source + gameKey(g); if (seen[k]) return false; seen[k] = 1; return true; });
      all.forEach(function (g) { var c = cleanTitle(g.name); g.title = c.title; g.region = c.region; });
      all.sort(function (a, b) { return a.title.localeCompare(b.title, "pt-BR", { sensitivity: "base" }); });

      if (state.view === "launcher" && !RODA && !store("playweb.aviso")) { store("playweb.aviso", "1"); needOther(); }
      var last = store("playweb.last");
      if (last) all.forEach(function (g) { g.last = gameKey(g) === last; });

      state.games = all;
      var auto = null;
      try { auto = localStorage.getItem("playweb.autostart"); localStorage.removeItem("playweb.autostart"); } catch (e) {}
      if (auto) {
        var ag = all.filter(function (g) { return gameKey(g) === auto; })[0];
        if (ag) setTimeout(function () { startGame(ag); }, 50);
      }
      var inv = null;
      try { inv = localStorage.getItem("playweb.autoinvite"); localStorage.removeItem("playweb.autoinvite"); } catch (e) {}
      if (inv) {
        var ig = all.filter(function (g) { return gameKey(g) === inv; })[0];
        if (ig) setTimeout(function () { state.netIdx = all.indexOf(ig); netHost(ig); }, 300);
      }
      var label = [];
      if (IS_TIZEN) label.push(usb.drives ? (usb.drives === 1 ? "Pen drive conectado" : usb.drives + " pen drives") : "Nenhum pen drive");
      if (pcGames.length) label.push("Pasta do PC");
      if (local.length) label.push("Jogos salvos neste aparelho");
      if (window.Drive && Drive.linked()) label.push("Google Drive");
      if (!label.length) label.push(IS_TIZEN ? "Nenhum pen drive" : "Navegador");
      $("source-label").textContent = label.join(" · ");
      $("count").textContent = all.length ? all.length + (all.length === 1 ? " jogo" : " jogos") : "";
      renderGrid();
      if (!silent && IS_TIZEN && usb.drives && !usb.games.length) toast("O pen drive não tem jogos .7z / .zip / .chd / .pbp / .iso / .cue");
    }).then(function () { scanning = false; }, function () { scanning = false; });
  }

  // ====================================================================
  // Menu lateral (seções) + grade de cartuchos
  // ====================================================================
  var SIDE = [
    { k: "all", t: "Jogos instalados", i: "🎮", filter: true },
    { k: "two", t: "2 jogadores", i: "👥", filter: true },
    { k: "drive", t: "Google Drive", i: "☁", filter: true },
    { k: "add", t: "Adicionar jogo", i: "＋", act: "phone" },
    { k: "adddrive", t: "Adicionar do Drive", i: "⇪", act: "drive" },
    { k: "open", t: "Abrir arquivos…", i: "📂", act: "open" },
    { k: "pad", t: "Configurar controle", i: "🕹", act: "wizard" },
    { k: "pair", t: "Celular como controle", i: "📱", act: "pair" },
    { k: "net", t: "Jogar online", i: "🌐", act: "net" },
    { k: "ach", t: "Conquistas", i: "★", act: "ach" },
    { k: "tela", t: "Perfil de tela", i: "📺", act: "tela" },
    { k: "bios", t: "BIOS", i: "⚙", act: "bios" },
    { k: "about", t: "Créditos e licenças", i: "ⓘ", act: "about" }
  ];
  var SIDE_INFO = {
    all: "Os jogos do pen drive e os salvos neste aparelho (inclusive os que vieram do Google Drive).",
    two: "Jogos para duas pessoas ou mais (alguns são alternados: um de cada vez).",
    drive: "Jogos de PlayStation do seu Google Drive. Ao abrir, o jogo é baixado e fica salvo no aparelho.",
    add: "Mande jogos do celular para a TV: leia o QR Code com a câmera e escolha os arquivos .7z, .zip, .chd, .pbp, .iso ou .cue com os .bin.",
    adddrive: "Conecte o seu Google Drive: os jogos de PlayStation de lá aparecem na seção Google Drive.",
    open: "Escolha arquivos .7z, .zip, .chd, .pbp, .iso ou .cue com todos os .bin. Eles ficam salvos para a próxima vez. Vários discos do mesmo jogo: selecione todos juntos.",
    pad: "Joystick com botões trocados? Siga a tela apertando cada botão pedido. Fica salvo para aquele modelo.",
    pair: "Transforme o celular num controle de PlayStation. Até 2 celulares, um para cada jogador.",
    net: "Jogue com um amigo pela internet, com um código. Só quem cria a partida precisa ter o jogo. TV antiga também entra: ela recebe a imagem pronta.",
    ach: "Conquistas do player: primeiro jogo, primeiro save, maratona e outras. Ficam guardadas neste aparelho.",
    tela: "Auto, TV Antiga, TV Nova ou Fire TV. Muda o tamanho, as linhas de TV de tubo e o som para o seu aparelho.",
    bios: "A OpenBIOS já vem pronta. Se um jogo travar ou não aceitar o controle, use a BIOS do seu console.",
    about: "Projetos de código aberto que fazem o PLAYWEB 32 funcionar."
  };
  function sideItems() {
    return SIDE.filter(function (it) { return it.k !== "open" || !IS_TIZEN; });
  }
  state.zone = state.zone || "grid";
  state.section = state.section || "all";
  state.sideIdx = state.sideIdx || 0;

  // quantos jogadores (base do libretro-database); 0 = não sabe
  var PLAYERS = null;
  function loadPlayers() {
    return baixar("players.json", "text").then(function (t) { try { PLAYERS = JSON.parse(t); } catch (e) {} }, function () {});
  }
  function playersOf(g) {
    if (!PLAYERS || !g || g.action) return 0;
    // rápido: pelo nome do arquivo; o nome oficial (busca de capa) só se já foi calculado
    var n = PLAYERS[normTitle(g.title)];
    if (n) return n;
    // jogos instalados são poucos: pode buscar o nome oficial; os do Drive só se já foi calculado
    var cn = g.source === "drive" ? coverCache[gameKey(g)] : coverName(g);
    return cn ? PLAYERS[normTitle(cn)] || 0 : 0;
  }

  function sectionGames(sec) {
    var all = state.games || [];
    if (sec === "drive") return all.filter(function (g) { return g.source === "drive" || g.fromDrive; });
    var inst = all.filter(function (g) { return g.source !== "drive"; });
    if (sec === "two") return all.filter(function (g) { return playersOf(g) >= 2; });
    return inst;
  }
  function sectionCount(sec) { return sectionGames(sec).length; }

  function renderSide() {
    var ul = $("side-list"), list = sideItems();
    if (state.sideIdx >= list.length) state.sideIdx = 0;
    ul.innerHTML = "";
    list.forEach(function (it, i) {
      var li = document.createElement("li");
      li.className = (it.filter ? "sec" : "act") + (it.k === state.section ? " current" : "") + (state.zone === "side" && i === state.sideIdx ? " focused" : "");
      li.innerHTML = "<i></i><span></span><b></b>";
      li.querySelector("i").textContent = it.i;
      li.querySelector("span").textContent = it.t;
      if (it.filter) li.querySelector("b").textContent = state.games ? sectionCount(it.k) : "";
      if (it.k === "drive" && !(window.Drive && Drive.linked())) li.querySelector("b").textContent = "";
      if (i === list.length - 1 || (it.filter && list[i + 1] && !list[i + 1].filter)) li.className += " sep";
      li.addEventListener("click", function () { state.zone = "side"; state.sideIdx = i; sideActivate(); });
      ul.appendChild(li);
    });
  }

  function renderGrid() {
    detKey = null;
    var grid = $("grid");
    grid.innerHTML = "";
    var items = sectionGames(state.section);
    var emptyTxt = {
      all: ["Nenhum jogo instalado", "Use \"Abrir arquivos…\" ou \"Adicionar jogo\" no menu, ou conecte o Google Drive."],
      two: ["Nenhum jogo de 2 jogadores", "Os jogos para jogar em dupla aparecem aqui assim que estiverem na lista."],
      drive: window.Drive && Drive.linked() ? ["Nenhum jogo no Google Drive", "Não achei jogos de PlayStation (.7z, .zip, .chd, .pbp, .iso ou .cue) no seu Drive. Use \"Adicionar do Drive\" → Procurar de novo."] :
        ["Google Drive não conectado", "Escolha \"Adicionar do Drive\" no menu ao lado para entrar com a sua conta."]
    }[state.section] || ["", ""];
    $("empty-title").textContent = emptyTxt[0];
    $("empty-text").textContent = emptyTxt[1];
    $("empty").hidden = items.length > 0;
    grid.hidden = items.length === 0;

    // cartuchos "leves": capa, nome oficial e progresso só para os que estão na tela (ver hydrate)
    var lastIdx = -1, frag = document.createDocumentFragment();
    items.forEach(function (g, i) {
      var el = document.createElement("div");
      el.className = "tile";
      el.setAttribute("role", "option");
      var meta = [g.region, fmtSize(g.size), g.source === "usb" ? "USB" : g.source === "pc" ? "PC" : g.source === "drive" ? "☁ Drive" : g.source === "local" ? (g.fromDrive ? "Drive ✓" : "salvo") : ""].filter(Boolean).join(" · ");
      el.innerHTML =
        '<div class="cart"><div class="shell"><div class="cart-label" style="background:' + labelBg(hashHue(g.title)) + '"><span></span></div></div></div>' +
        '<div class="title"></div><div class="meta"></div>';
      el.querySelector(".cart-label span").textContent = (g.title.match(/[A-Za-z0-9À-ú]/) || ["?"])[0].toUpperCase();
      el.querySelector(".title").textContent = g.title;
      el.querySelector(".meta").textContent = meta;
      if (g.last) {
        var bd = document.createElement("span"); bd.className = "badge"; bd.textContent = "último";
        el.querySelector(".meta").appendChild(bd);
        lastIdx = i;
      }
      el.addEventListener("click", function () { state.zone = "grid"; state.focus = i; setFocus(); activate(); });
      // segurar o dedo (ou botão direito) na capa: excluir
      el.addEventListener("contextmenu", function (e) { e.preventDefault(); state.zone = "grid"; state.focus = i; removeFocused(); });
      frag.appendChild(el);
    });
    grid.appendChild(frag);
    state.items = items;
    if (state.focus >= items.length || state.firstRender !== false) {
      state.focus = lastIdx >= 0 ? lastIdx : 0;
      state.firstRender = false;
    }
    // lista vazia: o foco vai para o menu; quando chegarem jogos, volta para a grade
    if (!items.length && state.zone === "grid") { state.zone = "side"; state.autoSide = true; }
    else if (items.length && state.autoSide) { state.zone = "grid"; state.autoSide = false; }
    state.firstRow = Math.min(state.firstRow || 0, Math.max(0, Math.floor((items.length - 1) / COLS)));
    renderSide();
    var cnt = items.length;
    $("count").textContent = cnt ? cnt + (cnt === 1 ? " jogo" : " jogos") : "";
    setFocus();
  }

  // completa os cartuchos visíveis (e uma linha antes/depois): capa, nome, jogadores, barra de conquistas
  function hydrate() {
    var tiles = $("grid").children, items = state.items || [];
    if (TOUCH) { for (var h = 0; h < tiles.length; h++) hydrateOne(tiles[h], items[h]); return; }
    var first = Math.max(0, (state.firstRow || 0) - 1) * COLS, last = Math.min(items.length, ((state.firstRow || 0) + 4) * COLS);
    for (var i = first; i < last; i++) {
      hydrateOne(tiles[i], items[i]);
    }
  }
  function hydrateOne(el, g) {
    if (!el || el.hydrated) return;
    el.hydrated = true;
    putCover(el.querySelector(".cart-label"), coverUrl(g));
    var cn = coverName(g);
    if (cn) el.querySelector(".title").textContent = cleanTitle(cn).title;
    var pl = playersOf(g);
    if (pl >= 2) {
      var pb = document.createElement("span"); pb.className = "badge pl"; pb.textContent = "👥 " + pl;
      el.querySelector(".meta").appendChild(pb);
    }
  }

  function setFocus() {
    $("greet").classList.toggle("focused", state.focus === -1);
    var tiles = $("grid").children, side = $("side-list").children;
    for (var s2 = 0; s2 < side.length; s2++) side[s2].classList.toggle("focused", state.focus !== -1 && state.zone === "side" && s2 === state.sideIdx);
    $("side").classList.toggle("active", state.zone === "side" && state.focus !== -1);
    // menu mais alto que a tela: acompanha o item escolhido
    var sf = state.zone === "side" && side[state.sideIdx], sm = $("side");
    if (sf && !TOUCH) {
      if (sf.offsetTop + sf.offsetHeight + 10 > sm.scrollTop + sm.clientHeight) sm.scrollTop = sf.offsetTop + sf.offsetHeight + 10 - sm.clientHeight;
      else if (sf.offsetTop < sm.scrollTop + 10) sm.scrollTop = Math.max(0, sf.offsetTop - 10);
    }
    if (state.focus === -1) {
      for (var j = 0; j < tiles.length; j++) tiles[j].classList.remove("focused");
      return;
    }
    var inGrid = state.zone === "grid";
    for (var i = 0; i < tiles.length; i++) tiles[i].classList.toggle("focused", inGrid && i === state.focus);
    if (!inGrid) {
      var it = sideItems()[state.sideIdx];
      if (it) showDetails(it.filter ? { action: "sec:" + it.k, title: it.t, icon: it.i } : { action: it.act, title: it.t, sideKey: it.k, icon: it.i });
    } else showDetails(state.items && state.items[state.focus]);
    var el = tiles[state.focus];
    // rolagem por linhas: o topo da tela sempre começa numa linha inteira
    var shelf = $("shelf"), grid = $("grid");
    if (TOUCH) { grid.style.transform = ""; if (el && inGrid && state.scrollTo) el.scrollIntoView({ block: "nearest" }); }
    else if (el && inGrid) {
      var row = Math.floor(state.focus / COLS);
      var rowTop = function (r) { var t = tiles[r * COLS]; return t ? t.offsetTop : 0; };
      var first = Math.min(state.firstRow || 0, row);
      while (first < row && el.offsetTop + el.offsetHeight - rowTop(first) + 6 > shelf.clientHeight) first++;
      state.firstRow = first;
      grid.style.transform = "translateY(" + (first ? -(rowTop(first) - rowTop(0)) : 0) + "px)";
    } else if (!tiles.length) grid.style.transform = "translateY(0px)";
    hydrate();
  }

  var sideTimer = null;
  function moveFocus(dx, dy) {
    state.autoSide = false;
    var n = state.items ? state.items.length : 0;
    var f = state.focus;
    if (f === -1) { if (dy > 0) { state.focus = Math.min(Math.max(0, state.focus), Math.max(0, n - 1)); if (state.focus < 0) state.focus = 0; setFocus(); } return; }
    if (state.zone === "side") {
      var list = sideItems();
      if (dx > 0) {
        // ▶ numa seção: abre a seção e entra na grade
        var cur = list[state.sideIdx];
        if (cur && cur.filter && cur.k !== state.section) { state.section = cur.k; state.focus = 0; state.firstRow = 0; renderGrid(); n = state.items.length; }
        if (n) { state.zone = "grid"; state.focus = Math.min(Math.max(0, state.focus), n - 1); }
        setFocus(); return;
      }
      if (dy < 0 && state.sideIdx === 0) { state.focus = -1; setFocus(); return; }
      if (dy) {
        state.sideIdx = Math.max(0, Math.min(list.length - 1, state.sideIdx + dy));
        setFocus();
        // a seção só troca com OK ou ▶ (passar por cima não muda a lista)
      }
      return;
    }
    if (!n) { state.zone = "side"; setFocus(); return; }
    // primeira coluna + ◀ → menu lateral
    if (dx < 0 && f % COLS === 0) { state.zone = "side"; setFocus(); return; }
    if (dy < 0 && f < COLS) { state.focus = -1; setFocus(); return; }
    if (dx) f = Math.min(n - 1, Math.max(0, f + dx));
    if (dy) {
      var t = f + dy * COLS;
      if (t >= 0 && t < n) f = t;
      else if (dy > 0 && Math.floor(f / COLS) < Math.floor((n - 1) / COLS)) f = n - 1;
    }
    state.focus = f;
    setFocus();
  }

  function sideActivate() {
    var it = sideItems()[state.sideIdx];
    if (!it) return;
    if (it.filter) {
      clearTimeout(sideTimer);
      if (it.k !== state.section) { state.section = it.k; state.focus = 0; state.firstRow = 0; renderGrid(); }
      if (state.items.length) { state.zone = "grid"; setFocus(); }
      else if (it.k === "drive" && !(window.Drive && Drive.linked())) openDrive();
      return;
    }
    if (it.act === "open") { $("file-input").click(); return; }
    if (it.act === "phone") { openPhone(); return; }
    if (it.act === "pair") { openPair("launcher"); return; }
    if (it.act === "ach") { openAch("launcher"); return; }
    if (it.act === "net") { openNet(); return; }
    if (it.act === "drive") { openDrive(); return; }
    if (it.act === "wizard") { openWizard(); return; }
    if (it.act === "bios") { openBios(); return; }
    if (it.act === "tela") { openTela(); return; }
    if (it.act === "about") { openAbout(); return; }
  }

  function activate() {
    if (state.focus === -1) { openName(); return; }
    if (state.zone === "side") { sideActivate(); return; }
    var g = state.items && state.items[state.focus];
    if (!g) return;
    if (state.netPick) { netHost(g); return; }
    startGame(g);
  }

  $("file-input").addEventListener("change", function (e) {
    var files = Array.prototype.slice.call(e.target.files || []);
    e.target.value = "";
    addFiles(files);
  });
  // .cue escolhido depois: procura o .bin dele entre os jogos já salvos
  function savedBins(files, velhos) {
    return files.filter(function (f) { return extOf(f.name) === "cue"; }).reduce(function (p, cue) {
      return p.then(function () { return readAsText(cue.blob); }).then(function (txt) {
        return cueBins(txt).reduce(function (q, n) {
          return q.then(function () {
            if (files.some(function (f) { return f.name.toLowerCase() === n.toLowerCase(); })) return;
            return romsAll().then(function (l) {
              var g = l.filter(function (x) { return x.files && x.files.length === 1 && x.name.toLowerCase() === n.toLowerCase(); })[0];
              if (g) return romsFiles(g).then(function (fs) { files.push(fs[0]); velhos.push(g); });
            });
          });
        }, Promise.resolve());
      });
    }, Promise.resolve())["catch"](function (e) { console.warn(e); });
  }
  function addFiles(list) {
    var files = list.filter(function (f) { return ROM_EXT.test(f.name); })
      .map(function (f) { return { name: f.name, size: f.size, blob: f }; });
    if (!files.length) { toast("Nenhum jogo .7z / .zip / .chd / .pbp / .iso / .cue nos arquivos escolhidos", 3500); return; }
    if (files.length === 1 && files[0].size === 524288 && extOf(files[0].name) === "bin") { biosFile(files[0].blob); openBios(); return; }
    if (files.some(function (f) { return isPack(f.name); })) { state.view = "loading"; showLoading({ title: cleanTitle(files[0].name).title, name: "" }, "Abrindo o pacote…"); }
    var errs = [], hold = [], velhos = [], loose;
    expand(files, errs).then(function (l) {
      // junta com o que já tinha sido escolhido antes (no celular se escolhe um arquivo por vez)
      loose = l;
      (state.wait || []).forEach(function (w) {
        var same = loose.filter(function (f) { return f.name === w.name; })[0];
        if (same) same.again = true; else loose.push(w);
      });
      return savedBins(loose, velhos);
    }).then(function () { return groupLoose(loose, errs, hold); }).then(function (r) {
      state.wait = hold;
      if (hold.length && !errs.length) {
        errs.push(hold.miss ? "Guardei esta parte. Agora toque em Abrir arquivos e escolha: " + hold.miss.slice(0, 2).join(", ") + (hold.miss.length > 2 ? " e mais " + (hold.miss.length - 2) : "")
          : "Guardei esta parte. Agora toque em Abrir arquivos e escolha o .cue deste jogo.");
      }
      if (state.view === "loading") { state.view = "launcher"; $("loading").hidden = true; }
      if (r.errs.length) toast(r.errs[0], 7000);
      if (!r.games.length) return;
      var one = r.games.length === 1 ? r.games[0] : null;
      state.view = "loading";
      showLoading({ title: one ? cleanTitle(one.name).title : "Jogos", name: "" }, one ? "Salvando o jogo neste aparelho…" : "Salvando " + r.games.length + " jogos…");
      var fails = 0;
      r.games.reduce(function (p, g) {
        return p.then(function () { return romsPut(g); })["catch"](function (err) { console.warn(err); fails++; });
      }, Promise.resolve()).then(function () {
        // o .bin que estava salvo sozinho virou parte do jogo completo: leva o Memory Card e tira o repetido
        if (fails || !velhos.length || !one) return;
        return velhos.reduce(function (p, v) {
          return p.then(function () { return dbGet("card:" + gameKey(v)); })
            .then(function (c) { if (c) return dbPut("card:" + gameKey(one), c); })
            .then(function () { return romsDel(v); });
        }, Promise.resolve())["catch"](function (e) { console.warn(e); });
      }).then(function () {
        $("loading").hidden = true;
        state.view = "launcher";
        if (fails) toast("Sem espaço para guardar" + (one ? ": o jogo abre agora, mas não fica salvo" : " " + fails + " jogo(s)"), 4500);
        if (one) {
          var c = cleanTitle(one.name);
          if (RODA) startGame({ name: one.name, size: one.size, source: "local", mem: one.files, files: one.files, title: c.title, region: c.region });
          else { refresh(true); needOther(); }
        } else { if (!fails) toast(r.games.length + " jogos salvos", 2000); refresh(true); }
      });
    });
  }
  // arrastar arquivos para a página (PC)
  ["dragover", "drop"].forEach(function (t) {
    window.addEventListener(t, function (e) {
      if (!e.dataTransfer) return;
      e.preventDefault(); e.stopPropagation();
      if (t === "drop" && state.view === "launcher" && e.dataTransfer.files.length) addFiles(Array.prototype.slice.call(e.dataTransfer.files));
    }, true);
  });
  // aparelho sem força/recursos para o emulador: explica o caminho
  function needOther() {
    toast("Este navegador não roda PlayStation sozinho. Abra o jogo no PC ou no celular, escolha \"Convidar amigo\" e entre aqui em \"Jogar online\" com o código.", 9000);
  }

  // ---------------- excluir jogo ----------------
  function canDelete(g) { return g && !g.action && (g.source === "local" || (g.source === "usb" && g.tfile)); }
  function removeFocused() {
    if (state.zone === "side" || state.focus < 0) return;
    var g = state.items && state.items[state.focus];
    if (!g || g.action) return;
    if (g.source === "drive") { toast("Este jogo está no seu Google Drive — para tirar da lista, apague ou mova lá", 3500); return; }
    if (!canDelete(g)) return;
    state.delGame = g;
    state.delBtn = 0;
    state.view = "del";
    var cn = coverName(g);
    $("del-title").textContent = cn ? cleanTitle(cn).title : g.title;
    $("del-text").textContent = g.source === "usb" ? "O arquivo será apagado do pen drive." : "O jogo será apagado deste aparelho.";
    $("del").hidden = false;
    paintDel();
  }
  function paintDel() {
    var b = $("del").querySelectorAll(".net-btn");
    for (var i = 0; i < b.length; i++) b[i].classList.toggle("focused", i === state.delBtn);
  }
  function closeDel() { $("del").hidden = true; state.view = "launcher"; padPrev = {}; }
  function dbDel(key) {
    return db().then(function (d) {
      return new Promise(function (res) {
        var tx = d.transaction("states", "readwrite");
        tx.objectStore("states").delete(key);
        tx.oncomplete = res; tx.onerror = res;
      });
    }).catch(function () {});
  }
  function deleteUsbFile(g) {
    return new Promise(function (resolve, reject) {
      try {
        var full = g.tfile.fullPath || g.path, dirPath = full.substring(0, full.lastIndexOf("/"));
        tizen.filesystem.resolve(dirPath, function (dir) {
          try { dir.deleteFile(full, resolve, reject); } catch (e) { reject(e); }
        }, reject, "rw");
      } catch (e) { reject(e); }
    });
  }
  function confirmDel() {
    var act = $("del").querySelectorAll(".net-btn")[state.delBtn].getAttribute("data-act");
    var g = state.delGame;
    closeDel();
    if (act === "cancel" || !g) return;
    var key = gameKey(g);
    var job = g.source === "usb" ? deleteUsbFile(g) : romsDel(g);
    job.then(function () {
      if (act === "all") {
        ["hle", "openbios", "local"].forEach(function (b) {
          for (var n = 1; n <= 4; n++) { dbDel(slotKey("state:" + b + ":" + key, n)); dbDel(slotKey("state:" + b + ":" + key, n) + ":meta"); }
        });
        dbDel("card:" + key);
      }
      try { localStorage.removeItem("playweb.cover." + key); if (store("playweb.last") === key) localStorage.removeItem("playweb.last"); } catch (e) {}
      toast(act === "all" ? "Jogo e saves excluídos" : "Jogo excluído", 2000);
      state.focus = Math.max(0, state.focus - 1);
      refresh(true);
    }, function () {
      toast("Não foi possível apagar o arquivo do pen drive (ele pode estar protegido contra gravação)", 4000);
    });
  }

  // ====================================================================
  // Emulador
  // ====================================================================
  // devolve [{ name, size, blob }]
  function getFiles(g) {
    if (g.mem) return Promise.resolve(g.mem);
    if (g.source === "local") return romsFiles(g);
    if (g.source === "drive") return driveFiles(g);
    return g.files.reduce(function (p, f) {
      return p.then(function (out) {
        return readTizenFile(f).then(function (u8) { out.push({ name: f.name, size: u8.length, blob: new Blob([u8]) }); return out; });
      });
    }, Promise.resolve([])).then(function (l) { return expand(l); });
  }

  function showLoading(g, text) {
    $("loading-initial").textContent = (g.title.match(/[A-Za-z0-9]/) || ["S"])[0].toUpperCase();
    var lab = $("loading-initial").parentNode;
    lab.style.background = labelBg(hashHue(g.title));
    lab.classList.remove("has-cover");
    var old = lab.querySelector("img.cover"); if (old) old.parentNode.removeChild(old);
    if (g.title) putCover(lab, coverUrl(g));
    $("loading-text").textContent = text;
    $("loading").hidden = false;
  }

  var abertura = null, startWait = null, discCount = 1;
  function startGame(g) {
    if (!RODA) { needOther(); return; }
    state.view = "loading";
    state.current = g;
    $("toast").hidden = true;
    showLoading(g, g.source === "usb" ? "Lendo do pen drive…" : g.source === "drive" ? "Baixando do Google Drive…" : "Carregando " + g.title + "…");
    store("playweb.last", gameKey(g));
    var bios;

    Promise.all([getFiles(g).then(buildDisc), biosPrepare(), dbGet("card:" + gameKey(g))["catch"](function () { return null; })]).then(function (r) {
      var disc = r[0], card = r[2];
      bios = r[1];
      state.biosMode = bios.mode;
      discCount = disc.discs;
      if (bios.data) disc.extras[bios.path] = bios.data;
      $("loading").hidden = true;
      $("launcher").hidden = true;
      $("game").hidden = false;
      var light = perfLight(), max = light;
      $("game").classList.add("light");
      nat = [320, 240];
      fitPlayer();

      // abertura própria (com BIOS do console aparece a dela)
      var fim = Promise.resolve();
      if (bios.mode !== "local" && perfilId() !== "fire" && window.TelaAbertura) {
        var cv = $("abertura");
        cv.hidden = false;
        abertura = TelaAbertura.tocar(cv, { duracao: 4200, mudo: false });
        fim = abertura.fim;
      }
      var pronto = new Promise(function (ok) { startWait = ok; });
      fim.then(function () {
        abertura = null;
        if (state.view === "loading") { $("boot-msg").hidden = false; }
        return pronto;
      }).then(function () { $("boot-msg").hidden = true; $("abertura").hidden = true; gameReady(g); });

      window.EJS_player = "#player";
      window.EJS_core = "pcsx_rearmed";
      window.EJS_gameUrl = disc.main;
      var naMemoria = {};
      discos = {};
      Object.keys(disc.extras).forEach(function (k) {
        var f = disc.extras[k];
        if (f.size > 1048576 && podeLerAosPoucos(f)) discos[k] = f; else naMemoria[k] = f;
      });
      window.EJS_externalFiles = naMemoria;
      window.EJS_gameName = "ps1-web-player";
      window.EJS_pathtodata = "data/";
      window.EJS_language = "pt-BR";
      window.EJS_color = "#2f6fd0";
      window.EJS_backgroundColor = "#000000";
      window.EJS_volume = 0;                       // o som do jogo entra depois da abertura
      window.EJS_noAutoFocus = true;
      window.EJS_defaultControls = { 0: {}, 1: {}, 2: {}, 3: {} };   // teclado, controle remoto e joystick são nossos
      window.EJS_Buttons = {
        playPause: false, restart: false, mute: false, settings: false, fullscreen: false,
        saveState: false, loadState: false, screenRecord: false, gamepad: false, cheat: false,
        volume: false, saveSavFiles: false, loadSavFiles: false, quickSave: false, quickLoad: false,
        screenshot: false, cacheManager: false, exitEmulation: false, netplay: false, diskButton: false
      };
      window.EJS_ready = function () { prepareEmu(light, max, card); };
      window.EJS_onGameStart = function () {
        if (gm().getDiskCount() < 0) { fail("Este arquivo não é um disco de PlayStation válido, ou está incompleto."); return; }
        // Ao fechar a aba, o EmulatorJS 4.2.3 desmonta a pasta de saves e a sincronização
        // automática apaga os Memory Cards guardados. Tiramos essa rotina.
        emu().functions.exit = [];
        emu().pause(true);
        startWait();
      };
      var s = document.createElement("script");
      s.src = "data/loader.js";
      s.onerror = function () { fail("Não foi possível carregar o emulador."); };
      document.body.appendChild(s);
      setTimeout(function () { if (state.view === "loading") fail("O jogo demorou demais para iniciar neste aparelho."); }, 90000);
    })["catch"](function (e) {
      console.error(e);
      $("loading").hidden = true; $("game").hidden = true; $("launcher").hidden = false;
      state.view = "launcher";
      if (g.source === "drive") {
        if (e && /expirado/.test(e.message)) { toast("O acesso ao Google Drive acabou (dura 1 hora). Entre de novo.", 4000); openDrive(); }
        else toast("Não consegui baixar do Google Drive: " + ((e && e.message) || e), 4000);
        return;
      }
      toast("Não foi possível abrir o jogo: " + ((e && e.message) || e), 5000);
    });
  }

  // depois que o EmulatorJS carregou, antes de o core iniciar
  var discos = {};
  function prepareEmu(light, max, card) {
    var e = emu(), GM = window.EJS_GameManager.prototype, cfg0 = GM.getRetroArchCfg;
    var opts = {
      pcsx_rearmed_bios: state.biosMode === "hle" ? "HLE" : "auto",
      pcsx_rearmed_show_bios_bootlogo: state.biosMode === "hle" ? "disabled" : "enabled"
    };
    if (light) { opts.pcsx_rearmed_frameskip_type = "auto"; opts.pcsx_rearmed_spu_interpolation = "off"; }
    if (max) { opts.pcsx_rearmed_spu_reverb = "disabled"; opts.pcsx_rearmed_dithering = "disabled"; opts.pcsx_rearmed_icache_emulation = "disabled"; }
    opts.pcsx_rearmed_psxclock = clockInit();
    if (compat()) { opts.pcsx_rearmed_frameskip_type = "disabled"; opts.pcsx_rearmed_icache_emulation = "enabled"; }
    // o EmulatorJS 4.2.3 ignora EJS_defaultOptions na primeira vez; assim as opções valem sempre
    e.getCoreSettings = function () { return Object.keys(opts).map(function (k) { return k + ' = "' + opts[k] + '"\n'; }).join(""); };
    GM.getRetroArchCfg = function () {
      // DualShock nas duas portas (o padrão do EmulatorJS é o controle digital, sem analógicos)
      this.writeFile("/remaps/PCSX-ReARMed/PCSX-ReARMed.rmp", 'input_libretro_device_p1 = "517"\ninput_libretro_device_p2 = "517"\n');
      return cfg0.call(this).replace(/^video_vsync.*$/m, 'video_vsync = "false"').replace(/^audio_latency.*$/m, "audio_latency = " + perfil().audio) +
        'rewind_enable = "false"\nrun_ahead_enabled = "false"\nvideo_shader_enable = "false"\nvideo_force_aspect = "false"\ninput_remapping_directory = "/remaps"\n' +
        'input_remap_binds_enable = "true"\nauto_remaps_enable = "true"\n' +
        (light ? 'audio_resampler = "nearest"\n' : "");
    };
    // o menu de discos original quebra com mais de um disco e impede o jogo de abrir
    e.setupDisksMenu = function () {
      e.disks = {}; e.disksMenu = document.createElement("div");
      e.handleDisksResize = e.changeDiskOption = function () {};
    };
    // Memory Card: cópia nossa (a pasta do EmulatorJS é dividida com outros sites da mesma origem)
    e.on("saveDatabaseLoaded", function (FS) {
      Object.keys(discos).forEach(function (k) { discoAosPoucos(FS, k, discos[k]); });
      var dir = "/data/saves/PCSX-ReARMed", path = dir + "/" + baseOf(e.config.gameUrl.name || "") + ".srm";
      // vale o mais novo: a cópia só entra se o da pasta sumiu ou é mais antigo
      var data = card && (card.data || card), when = (card && card.time) || 0;
      if (!data || !data.byteLength) return;
      try { if (+new Date(FS.stat(path).mtime) >= when) return; } catch (x) { /* sumiu */ }
      try { FS.mkdir(dir); } catch (x) {}
      try { FS.writeFile(path, new Uint8Array(data)); } catch (x) { console.warn(x); }
    });
    var err0 = e.startGameError;
    e.startGameError = function (m) { err0.call(e, m); fail("O emulador não iniciou: " + m); };
    e.gamepad.terminate();                          // os joysticks são lidos por nós
    e.startButtonClicked(document.querySelector("#player .ejs_start_button"));
  }

  function gameReady(g) {
    state.view = "game";
    emu().play(true);
    emu().setVolume(1);
    setTimeout(function () { try { emu().setVolume(1); } catch (e) {} netStream(); }, 800);
    focusEmu();
    window.dispatchEvent(new Event("resize"));
    startFps();
    buildSideHelp(g);
    Conquistas.gameStarted(gameKey(g));
    startAchTimer();
    paintTouch();
    cardSum = undefined;
    setTimeout(function () { cardSum = sumCard(); }, 3000);
    setInterval(function () { if (state.view === "game") saveCard(); }, 15000);
    document.addEventListener("visibilitychange", function () { if (document.hidden) saveCard(); });
    window.addEventListener("pagehide", saveCard);
  }

  // ---------------- Memory Card ----------------
  var cardSum;
  function cardData() { try { return gm().getSaveFile(false); } catch (e) { return null; } }
  function sumCard() {
    var d = cardData(), h = 0;
    if (d) for (var i = 0; i < d.length; i++) h = (h * 31 + d[i]) | 0;
    return d ? h : null;
  }
  function saveCard() {
    if (!gm() || state.view === "loading" || state.remote) return Promise.resolve();
    try { gm().saveSaveFiles(); } catch (e) { return Promise.resolve(); }
    var h = sumCard();
    if (h === null || h === cardSum) return Promise.resolve();
    if (cardSum !== undefined) Conquistas.unlock("card");
    cardSum = h;
    var d = cardData();
    return dbPut("card:" + gameKey(state.current), { time: Date.now(), data: d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) })["catch"](function (e) { console.warn("Memory Card:", e); });
  }

  // ---------------- BIOS: HLE (padrão), OpenBIOS ou arquivo do seu console ----------------
  var BIOS_SIZE = 524288, BIOS_NAMES = { hle: "HLE (embutida)", openbios: "OpenBIOS (código aberto)", local: "BIOS do meu console" };
  function biosMode() { var v = store("playweb.bios"); return BIOS_NAMES[v] ? v : "openbios"; }
  function biosPrepare() {
    if (compat() && biosMode() === "hle") return dbGet("bios").then(function (b) { return !!b; }, function () { return false; })
      .then(function (tem) { return biosAbre(tem ? "local" : "openbios"); });
    return biosAbre(biosMode());
  }
  function biosAbre(m) {
    if (m === "local") return dbGet("bios").then(function (b) {
      if (!b) return { mode: "hle" };
      var n = String(b.name).toLowerCase();
      return { mode: "local", path: "/" + (/^(scph\d+|psxonpsp660)\.bin$/.test(n) ? n : "scph5501.bin"), data: new Uint8Array(b.data) };
    }, function () { return { mode: "hle" }; });
    if (m === "openbios") return baixar("bios/openbios.bin", "arraybuffer").then(function (b) {
      if (b.byteLength !== BIOS_SIZE) throw new Error("tamanho");
      return { mode: "openbios", path: "/scph1001.bin", data: new Uint8Array(b) };
    })["catch"](function () { toast("Não consegui abrir a OpenBIOS. Usando HLE.", 3500); return { mode: "hle" }; });
    return Promise.resolve({ mode: "hle" });
  }
  function biosFile(f) {
    if (f.size !== BIOS_SIZE) { listStatus("Esse arquivo não é uma BIOS de PlayStation (deve ter exatamente 512 KB).", "err"); return; }
    readAsBuffer(f).then(function (b) { return dbPut("bios", { name: f.name || "scph5501.bin", data: b }); }).then(function () {
      store("playweb.bios", "local"); state.biosName = f.name;
      if (state.view === "list") paintListBox(); listStatus("BIOS guardada neste aparelho ✓", "ok");
    }, function () { listStatus("Não consegui guardar a BIOS.", "err"); });
  }
  $("bios-input").addEventListener("change", function (e) { var f = e.target.files[0]; e.target.value = ""; if (f) biosFile(f); });

  // ---------------- telas em lista (BIOS, créditos) ----------------
  function openList(title, text, items, small) {
    state.view = "list"; state.listBox = { title: title, text: text, items: items, sel: 0, small: small };
    $("list-box").hidden = false; listStatus(""); paintListBox();
  }
  function paintListBox() {
    var L = state.listBox, ul = $("list-btns");
    $("list-title").textContent = L.title; $("list-text").textContent = L.text; $("list-small").textContent = L.small || "";
    ul.innerHTML = "";
    L.items().forEach(function (it, i) {
      var li = document.createElement("li");
      li.textContent = it.t; li.className = (i === L.sel ? "focused" : "") + (it.on ? " on" : "");
      li.addEventListener("click", function () { L.sel = i; it.f(); });
      ul.appendChild(li);
    });
  }
  function listStatus(t, k) { var el = $("list-status"); el.textContent = t; el.className = "phone-status " + (k || ""); }
  function listMove(d) { var L = state.listBox, n = L.items().length; L.sel = (L.sel + d + n) % n; paintListBox(); }
  function listOk() { state.listBox.items()[state.listBox.sel].f(); }
  function closeList() { $("list-box").hidden = true; state.view = "launcher"; padPrev = {}; setFocus(); }
  function openBios() {
    dbGet("bios").then(function (b) { return b ? b.name : null; }, function () { return null; }).then(function (nm) {
      state.biosName = nm;
      var pick = function (m) { return function () { store("playweb.bios", m); paintListBox(); listStatus(BIOS_NAMES[m] + " ✓ Vale no próximo jogo que você abrir.", "ok"); }; };
      openList("BIOS", "O padrão funciona sem arquivo nenhum. Troque só se um jogo travar ou não aceitar o controle. O Memory Card é o mesmo nos três modos; os espaços de progresso são separados.", function () {
        var m = biosMode(), out = [{ t: "OpenBIOS: código aberto, padrão", on: m === "openbios", f: pick("openbios") }, { t: "HLE: simulada, só se a OpenBIOS falhar", on: m === "hle", f: pick("hle") }];
        if (state.biosName) out.push({ t: "Do meu console: " + state.biosName, on: m === "local", f: pick("local") });
        out.push({ t: state.biosName ? "Trocar o arquivo da BIOS…" : "Usar a BIOS do meu console…", f: function () { $("bios-input").click(); } });
        if (state.biosName) out.push({ t: "Apagar a BIOS deste aparelho", f: function () { dbDel("bios").then(function () { state.biosName = null; if (biosMode() === "local") store("playweb.bios", "openbios"); state.listBox.sel = 0; paintListBox(); listStatus("Apagada.", "ok"); }); } });
        out.push({ t: "Voltar", f: closeList });
        return out;
      }, "O arquivo da BIOS fica só neste aparelho.");
    });
  }
  function openTela() {
    openList("Perfil de tela", "O jogo sempre roda na resolução original. O perfil muda como a imagem é ampliada, o filtro e o som.", function () {
      var e = perfilEscolhido(), out = [["auto", "Auto: " + PERFIS[perfilAuto()].nome + " neste aparelho"], ["antiga", "TV Antiga: linhas e moldura de tubo"], ["nova", "TV Nova: altura inteira, linhas discretas"], ["fire", "Fire TV: o mais leve, sem efeitos"]].map(function (x) {
        return { t: x[1], on: e === x[0], f: function () { setPerfil(x[0]); paintListBox(); listStatus("Perfil " + perfilTexto() + " ✓", "ok"); } };
      });
      if (perfilId() === "nova") out.push({ t: "Nitidez da imagem: " + String(resolucao()).replace(".", ",") + "x", f: function () { trocaRes(); paintListBox(); } });
      if (perfilId() === "fire") out.push({ t: "Margem da tela: " + margem() + "%", f: function () { trocaMargem(); paintListBox(); } });
      out.push({ t: "Voltar", f: closeList });
      return out;
    }, "Também dá para trocar dentro do jogo, no menu.");
  }
  function openAbout() {
    var link = function (t, u) { return { t: t, f: function () { window.open(u, "_blank"); } }; };
    openList("Créditos e licenças", "PLAYWEB 32 é software livre (GNU GPL-3.0), sem garantia. Nenhum jogo ou BIOS comercial acompanha o projeto. Sem vínculo com fabricantes de consoles.", function () {
      return [link("EmulatorJS · GPL-3.0", "https://github.com/EmulatorJS/EmulatorJS"), link("PCSX-ReARMed · GPL-2.0", "https://github.com/EmulatorJS/pcsx_rearmed"),
        link("RetroArch · GPL-3.0", "https://github.com/EmulatorJS/RetroArch"), link("OpenBIOS (PCSX-Redux) · MIT", "https://github.com/pcsx-redux/nugget"),
        link("PeerJS · MIT", "https://github.com/peers/peerjs"), link("7-Zip (7z-wasm) · LGPL + unRAR", "https://github.com/use-strict/7z-wasm"), { t: "Voltar", f: closeList }];
    }, "Também: qrcode-generator (MIT), SDL GameControllerDB (zlib). Capas e dados: projeto libretro.");
  }

  function fail(msg) {
    $("loading").hidden = true;
    if (abertura) abertura.pular();
    toast(msg, 6000);
    // volta para a lista de forma limpa
    state.view = "loading";
    setTimeout(function () { location.reload(); }, 3500);
  }

  // Modo leve: o emulador desenha numa tela pequena (640x480) e a TV amplia.
  // Isso tira muito trabalho da placa de vídeo da TV.
  function crtOn() { var v = store("playweb.crt"); return v === null ? perfil().crt : v !== "0"; }

  var nat = [320, 240];       // tamanho em que o jogo está desenhando agora
  // acompanha o jogo: muitos mudam para 512x240 ou 640x480 nos menus e nos vídeos
  function segueNativo() {
    var w = 0, h = 0;
    try { w = gm().getVideoDimensions("width"); h = gm().getVideoDimensions("height"); } catch (e) { return; }
    if (!(w >= 200 && w <= 768 && h >= 160 && h <= 600)) return;
    if (w === nat[0] && h === nat[1]) return;
    nat = [w, h];
    fitPlayer();
  }
  var stageKey = "";
  function fitPlayer() {
    var vw = window.innerWidth, vh = window.innerHeight, crt = crtOn(), id = perfilId();
    // área 4:3 centralizada. TV Nova: altura inteira. TV Antiga: folga para a moldura. Fire TV: margem de segurança.
    var port = vh > vw, room = id === "fire" ? 1 - 2 * margem() / 100 : id === "antiga" && crt && !TOUCH ? 0.9 : 1;
    var gw = Math.min(vw * room, vh * room * 4 / 3), gh = gw * 3 / 4;
    var gx = Math.round((vw - gw) / 2), gy = port ? Math.round(Math.min(64, (vh - gh) / 2)) : Math.round((vh - gh) / 2);
    gw = Math.round(gw); gh = Math.round(gh);

    var pl = $("stage");
    pl.style.position = "absolute";
    pl.style.left = gx + "px"; pl.style.top = gy + "px";
    if ($("game").classList.contains("light")) {
      // o emulador desenha no tamanho original e a placa de vídeo só amplia
      var k = online() ? Math.max(resolucao(), 2) : resolucao();
      var W = Math.round(nat[0] * k), H = Math.round(nat[1] * k), sk = W + "x" + H;
      pl.style.width = W + "px"; pl.style.height = H + "px";
      pl.style.transform = "scale(" + gw / W + "," + gh / H + ")";
      if (sk !== stageKey) { stageKey = sk; setTimeout(function () { window.dispatchEvent(new Event("resize")); }, 0); }
    } else {
      pl.style.transform = "";
      pl.style.width = gw + "px"; pl.style.height = gh + "px";
    }

    // Filtro de TV: só CSS, parado por cima do jogo, sem gastar processador
    var el = $("crt"), ln = $("crt-l");
    el.hidden = !crt;
    $("game").classList.toggle("crt-on", crt);
    if (crt) {
      var dpr = window.devicePixelRatio || 1;
      var p = Math.max(2, Math.round(gh * dpr / 240)) / dpr;       // uma linha escura por linha do jogo, em pixels inteiros
      el.style.left = gx + "px"; el.style.top = gy + "px"; el.style.width = gw + "px"; el.style.height = gh + "px";
      if (id === "antiga") {
        var b = Math.round(vh * 0.019);
        el.style.borderRadius = Math.round(gh * 0.045) + "px";
        el.style.boxShadow = "inset 0 0 " + Math.round(gh * 0.05) + "px rgba(0,0,0,0.55), 0 0 0 " + (b - 3) + "px #0d0c10, 0 0 0 " + b + "px #2b2831, 0 0 0 " + (b + 4) + "px #121116";
      } else { el.style.borderRadius = "0"; el.style.boxShadow = "none"; }
      ln.style.opacity = crtForce() / 100;
      ln.style.backgroundImage = crtUrl ? "url(" + crtUrl + ")" :
        "repeating-linear-gradient(to bottom, rgba(0,0,0,0) 0, rgba(0,0,0,0) " + p * 0.55 + "px, #000 " + p * 0.55 + "px, #000 " + p + "px)";
      ln.style.backgroundSize = crtUrl ? "100% 100%" : "auto";
    }
    placeSides(gx, gw, vw);
  }

  // imagem do filtro: as linhas do perfil ou um PNG seu
  var crtUrl = "", FORCES = [15, 25, 40, 60, 80, 100];
  function crtForce() { var v = +store("playweb.crtf"); return FORCES.indexOf(v) >= 0 ? v : perfil().forca; }
  function loadCrtImg() {
    return dbGet("filtro")["catch"](function () { return null; }).then(function (b) {
      state.ownFilter = !!b;
      if (crtUrl) URL.revokeObjectURL(crtUrl);
      crtUrl = b ? URL.createObjectURL(b) : "";
      fitPlayer();
    });
  }
  $("png-input").addEventListener("change", function (e) {
    var f = e.target.files[0]; e.target.value = "";
    if (!f) return;
    if (f.type !== "image/png") { toast("Escolha uma imagem .png", 2500); return; }
    dbPut("filtro", f).then(loadCrtImg).then(function () { toast("Filtro trocado ✓", 2000); openMenu(); });
  });
  window.addEventListener("resize", fitPlayer);

  // Quanto tempo o emulador gasta por quadro: mede cada volta do laço dele
  var busy = 0;
  (function () {
    var raf = window.requestAnimationFrame;
    if (!raf) return;
    window.requestAnimationFrame = function (f) {
      return raf.call(window, function (t) {
        var a = performance.now();
        try { f(t); } finally { busy += performance.now() - a; }
      });
    };
  })();
  // Clock do processador do PS1 (o emulador gasta quase tudo nele). Em aparelho lento desce
  // um degrau por vez até o jogo andar na velocidade certa. "auto" é o original.
  var CLOCKS = ["auto", "50", "44", "40"], clockIdx = 0;   // menos que 34 faz jogos ignorarem o controle
  // Modo compatível (por jogo): ritmo original do processador, sem pular quadros e sem a BIOS HLE.
  // Alguns jogos travam se o CD ou a BIOS respondem num tempo diferente do console.
  function compat() {
    var g = state.current; if (!g) return false;
    var v = store("playweb.compat." + gameKey(g));
    return v === null ? /tekken\W*(3|iii)\b/i.test(g.name) : v === "1";
  }
  function setCompat(on) {
    store("playweb.compat." + gameKey(state.current), on ? "1" : "0");
    store(clockKey(), "0");
    store("playweb.autostart", gameKey(state.current));
    return exitGame(on ? "Reabrindo no modo compatível…" : "Reabrindo no modo rápido…");
  }
  function clockMode() { return store("playweb.clock") || "sozinho"; }
  function clockKey() { return "playweb.clk." + gameKey(state.current); }
  function clockMin() { return compat() ? 1 : CLOCKS.length - 1; }     // até onde o automático pode baixar
  function clockInit() {
    var m = clockMode();
    if (m !== "sozinho") { clockIdx = Math.max(0, CLOCKS.indexOf(m)); return CLOCKS[clockIdx]; }
    // começa um degrau acima do último: se o aparelho estiver mais folgado, melhora
    clockIdx = Math.max(0, Math.min(clockMin(), +store(clockKey()) || 0) - 1);
    return CLOCKS[clockIdx];
  }
  function setClock(i) {
    clockIdx = i;
    try { gm().setVariable("pcsx_rearmed_psxclock", CLOCKS[i]); } catch (e) {}
  }
  function clockText() {
    var m = clockMode(), n = CLOCKS[clockIdx];
    if (m !== "sozinho") return m === "auto" ? "original" : "reduzido " + clockIdx + " de 3";
    return "automático" + (n === "auto" ? "" : " (reduzido " + clockIdx + " de 3)");
  }
  var fpsTimer = null;
  function startFps() {
    clearInterval(fpsTimer);
    var el = $("fps");
    el.hidden = !showFps() || !!state.remote;
    if (state.remote) return;
    var last = null, lastT = 0, lastB = 0, slow = 0, capped = 0, parado = 0, calm = performance.now() + 5000;
    fpsTimer = setInterval(function () {
      if (!E.ready()) return;
      var n = 0; try { n = E.frames(); } catch (e) { return; }
      var t = performance.now(), b = busy;
      if (!state.remote) segueNativo();
      if (state.view !== "game" || document.hidden) { last = null; calm = Math.max(calm, t + 2000); return; }
      if (last !== null && n === last) {
        parado++;
        if (!el.hidden) { el.textContent = "0 FPS · parado"; el.className = "fps bad"; }
        if (parado === 5) toast(compat() ? "O emulador parou neste ponto do jogo." : "O emulador parou. Abra o Menu e troque o modo do jogo para compatível.", 8000);
      } else parado = 0;
      if (last !== null && n > last) {
        var fps = (n - last) * 1000 / (t - lastT), ms = (b - lastB) / (n - last);
        if (!el.hidden) {
          el.textContent = Math.round(fps) + " FPS · " + Math.round(ms) + " ms";
          el.className = "fps " + (fps >= 57 ? "ok" : fps >= 45 ? "mid" : "bad");
        }
        if (t > calm && !state.turbo) {
          slow = fps < 47 && ms > 11 ? slow + 1 : 0;
          capped = fps < 47 && ms <= 11 ? capped + 1 : 0;
          if (slow >= 2 && resolucao() > 1) {
            store("playweb.res", "1"); fitPlayer(); slow = 0; calm = t + 1500;
            toast("O jogo ficou lento: voltei a imagem para 1x.", 3500);
          } else if (slow >= 2 && clockMode() === "sozinho" && clockIdx < clockMin()) {
            setClock(Math.min(clockMin(), clockIdx + (ms > 24 ? 2 : 1)));   // muito lento: dois degraus
            store(clockKey(), String(clockIdx));
            slow = 0; calm = t + 1500;
          }
          if (capped === 8 && !state.avisoCap) {
            state.avisoCap = true;
            toast("O navegador está limitando os quadros. Desligue a economia de energia do celular e do Chrome.", 7000);
          }
        }
      }
      last = n; lastT = t; lastB = b;
    }, 1000);
  }

  function emu() { return window.EJS_emulator; }
  function gm() { var e = emu(); return e && e.gameManager; }

  function online() { return !!(NET && NET.started); }
  var tocados = {};
  function toque(g, port, btn, down) {
    var k = port + ":" + btn, t = tocados[k], n = 0;
    try { n = g.getFrameNum(); } catch (e) {}
    if (down) {
      if (t && t.solta) clearInterval(t.solta);
      tocados[k] = { n: t && t.on ? t.n : n, on: true };
      try { g.functions.simulateInput(port, btn, 1); } catch (e) {}
      return;
    }
    if (!t || !t.on) { try { g.functions.simulateInput(port, btn, 0); } catch (e) {} return; }
    if (t.solta) return;
    var fim = function () {
      clearInterval(t.solta); t.solta = 0; t.on = false;
      try { g.functions.simulateInput(port, btn, 0); } catch (e) {}
    };
    if (n - t.n >= 4 || state.view !== "game") { fim(); return; }
    var volta = 0;
    t.solta = setInterval(function () {
      var m = n; try { m = g.getFrameNum(); } catch (e) {}
      if (m - t.n >= 4 || ++volta > 30 || state.view !== "game") fim();
    }, 10);
  }
  var E = {
    // port 0 = jogador deste aparelho
    press: function (port, btn, down, val) {
      if (state.remote) { if (port === 0) netSend({ t: "in", b: btn, v: val !== undefined ? val : down ? 1 : 0 }); return; }
      if (online() && NET.guestPort === 0) port = port === 0 ? 1 : 0;     // o convidado escolheu ser o jogador 1
      var g = gm(); if (!g) return;
      if (btn === BTN.TURBO) { E.turbo(down || state.turbo); return; }
      if (val === undefined && btn < 16) { toque(g, port, btn, !!down); return; }
      try { g.functions.simulateInput(port, btn, val !== undefined ? val : down ? 1 : 0); } catch (e) {}
    },
    pause: function () { if (state.remote || online()) return; try { emu().pause(true); } catch (e) {} },
    play: function () { if (state.remote) return; try { emu().play(true); } catch (e) {} },
    getState: function () { return gm().getState(); },
    loadState: function (d) { gm().loadState(d); },
    restart: function () { try { gm().restart(); } catch (e) {} },
    turbo: function (on) { try { gm().toggleFastForward(on ? 1 : 0); } catch (e) {} },
    saveSram: function () {
      if (state.remote || !gm()) return Promise.resolve();
      return saveCard().then(function () { return new Promise(function (r) { setTimeout(r, 600); }); });
    },
    frames: function () { var g = gm(); return g ? g.getFrameNum() : 0; },
    ready: function () { return state.remote || !!gm(); }
  };

  function focusEmu() {
    try { if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); } catch (err) {}
  }

  function press(btn, down) { E.press(0, btn, down); }

  function releaseAll() {
    Object.keys(state.held).forEach(function (k) { press(state.held[k], false); });
    state.held = {};
  }

  // ---------------- Menu de pausa ----------------
  function openMenu() {
    releaseAll();
    releasePads();
    E.pause();
    state.view = "menu";
    state.menuFocus = 0;
    var mcn = state.current ? coverName(state.current) : null;
    $("menu-title").textContent = state.current ? (mcn ? cleanTitle(mcn).title : state.current.title) : "Pausado";
    $("turbo-state").textContent = state.turbo ? "ligada" : "desligada";
    $("tela-state").textContent = perfilTexto();
    $("res-state").textContent = String(resolucao()).replace(".", ",") + "x"; $("res-item").hidden = perfilId() !== "nova" || !!state.remote;
    $("mar-state").textContent = margem() + "%"; $("mar-item").hidden = perfilId() !== "fire";
    $("touch-item").hidden = !TOUCH; $("full-item").hidden = TV_LIKE;
    $("clock-state").textContent = clockText();
    $("compat-state").textContent = compat() ? "compatível" : "rápido"; $("compat-item").hidden = !!state.remote;
    $("crtf-state").textContent = crtForce() + "%";
    $("png-state").textContent = state.ownFilter ? "meu PNG" : "padrão";
    $("ana-state").textContent = state.analog ? "analógico" : "direcional";
    $("touch-state").textContent = touchOn() ? "sim" : "não";
    $("disc-item").textContent = "Trocar disco"; $("disc-item").hidden = !(discCount > 1) || !!state.remote;
    if (discCount > 1 && !state.remote) $("disc-item").innerHTML = "Disco: <b>" + (gm().getCurrentDisk() + 1) + " de " + discCount + "</b>";
    $("fps-state").textContent = showFps() ? "sim" : "não";
    $("crt-state").textContent = crtOn() ? "ligado" : "desligado";
    $("side-state").textContent = sideOn() ? "sim" : "não";
    $("padmodel-state").textContent = PADMODEL_NAMES[padModel()];
    $("menu").hidden = false;
    paintMenu();
  }

  function pintaTela() {
    var f = state.menuFocus, it = menuItems()[f];
    openMenu();
    var l = menuItems();
    for (var i = 0; i < l.length; i++) if (l[i] === it) f = i;
    state.menuFocus = f; paintMenu();
  }
  function closeMenu() {
    $("menu").hidden = true;
    state.view = "game";
    E.play();
    focusEmu();
  }

  // ---------------- 4 espaços para salvar o progresso (estados) ----------------
  // espaço 1 usa a mesma chave de antes (estados já salvos continuam valendo)
  function slotKey(base, n) { return n === 1 ? base : base + ":s" + n; }
  function openSlots(mode, base) {
    state.slots = { mode: mode, base: base, sel: 0, meta: [] };
    state.view = "slots";
    $("menu").hidden = true;
    $("slots").hidden = false;
    $("slots-title").textContent = mode === "save" ? "Salvar o progresso" : "Carregar o progresso";
    paintSlots();
    var jobs = [1, 2, 3, 4].map(function (n) {
      return Promise.all([dbGet(slotKey(base, n) + ":meta")["catch"](function () { return null; }), dbGet(slotKey(base, n))["catch"](function () { return null; })])
        .then(function (r) { return r[1] ? (r[0] || { t: 0 }) : null; });
    });
    Promise.all(jobs).then(function (m) { if (state.slots) { state.slots.meta = m; paintSlots(); } });
  }
  function paintSlots(msg) {
    var sl = state.slots, box = $("slots-list");
    box.innerHTML = "";
    for (var n = 1; n <= 4; n++) {
      var m = sl.meta[n - 1], d = document.createElement("div");
      d.className = "slot" + (n - 1 === sl.sel ? " focused" : "") + (m ? "" : " empty");
      d.innerHTML = '<div class="slot-img"></div><b></b><span></span>';
      var im = d.querySelector(".slot-img");
      if (m && m.img) { var img = document.createElement("img"); img.src = m.img; img.alt = ""; im.appendChild(img); }
      else im.textContent = m ? "★" : "vazio";
      d.querySelector("b").textContent = "Espaço " + n;
      d.querySelector("span").textContent = m ? (m.t ? fmtDate(m.t) : "salvo") : (sl.mode === "save" ? "livre" : "nada salvo");
      (function (i) { d.addEventListener("click", function () { sl.sel = i; slotOk(); }); })(n - 1);
      box.appendChild(d);
    }
    $("slots-msg").textContent = msg || (sl.mode === "save" ? "Escolha onde salvar. Se o espaço já tiver algo, ele é substituído." : "Escolha qual progresso carregar.");
  }
  function fmtDate(t) {
    var d = new Date(t), p2 = function (x) { return (x < 10 ? "0" : "") + x; };
    return p2(d.getDate()) + "/" + p2(d.getMonth() + 1) + " " + p2(d.getHours()) + ":" + p2(d.getMinutes());
  }
  function slotMove(d) { var sl = state.slots; sl.sel = (sl.sel + d + 4) % 4; paintSlots(); }
  function slotThumb() {
    try {
      var src = document.querySelector("#player canvas");
      if (!src) return null;
      var c = document.createElement("canvas"); c.width = 160; c.height = 120;
      c.getContext("2d").drawImage(src, 0, 0, 160, 120);
      return c.toDataURL("image/jpeg", 0.72);
    } catch (e) { return null; }
  }
  function slotOk() {
    var sl = state.slots, n = sl.sel + 1, k = slotKey(sl.base, n);
    if (sl.mode === "save") {
      try {
        var data = E.getState(), meta = { t: Date.now(), img: slotThumb() };
        Promise.all([dbPut(k, data), dbPut(k + ":meta", meta)]).then(function () {
          closeSlots(); closeMenu(); toast("Progresso salvo no espaço " + n); Conquistas.unlock("state");
        }, function () { paintSlots("Não foi possível salvar."); });
      } catch (e) { paintSlots("Não foi possível salvar."); }
      return;
    }
    if (!sl.meta[sl.sel]) { paintSlots("Esse espaço está vazio."); return; }
    dbGet(k).then(function (data) {
      if (!data) { paintSlots("Esse espaço está vazio."); return; }
      E.loadState(data);
      closeSlots(); closeMenu(); toast("Progresso do espaço " + n + " carregado");
    }, function () { paintSlots("Não foi possível carregar."); });
  }
  function closeSlots(back) {
    $("slots").hidden = true;
    state.slots = null;
    state.view = "menu";
    if (back) $("menu").hidden = false;
    padPrev = {};
  }

  // menu em colunas (paisagem): ▲ ▼ dentro da coluna, ◀ ▶ entre colunas
  function menuItems() { return $("menu-list").querySelectorAll("li:not([hidden])"); }
  function colLen(ul) { return ul.querySelectorAll("li:not([hidden])").length; }
  function menuPos(i) {
    var cols = $("menu-list").querySelectorAll(".menu-col ul"), k = 0;
    for (var c = 0; c < cols.length; c++) {
      var n = colLen(cols[c]);
      if (i < k + n) return { c: c, r: i - k, cols: cols };
      k += n;
    }
    return { c: 0, r: 0, cols: cols };
  }
  function menuMove(dx, dy) {
    var pos = menuPos(state.menuFocus), cols = pos.cols, c = pos.c, r = pos.r;
    if (dy) {
      var n = colLen(cols[c]);
      r = (r + dy + n) % n;
    }
    if (dx) {
      c = (c + dx + cols.length) % cols.length;
      r = Math.min(r, colLen(cols[c]) - 1);
    }
    var idx = 0;
    for (var j = 0; j < c; j++) idx += colLen(cols[j]);
    state.menuFocus = idx + r;
    paintMenu();
  }
  function paintMenu() {
    var items = menuItems();
    for (var i = 0; i < items.length; i++) items[i].classList.toggle("focused", i === state.menuFocus);
  }

  function menuAction() {
    var act = menuItems()[state.menuFocus].getAttribute("data-act");
    var key = "state:" + state.biosMode + ":" + gameKey(state.current);
    if (act === "resume") return closeMenu();
    if (state.remote && /^(save|load|turbo|restart|res|clock|compat|disc|analog|invite|pair)$/.test(act)) { toast("Só quem criou a partida pode mudar isso", 2800); return; }
    if (act === "disc") {
      var nd = (gm().getCurrentDisk() + 1) % discCount;
      gm().setCurrentDisk(nd);
      $("disc-item").innerHTML = "Disco: <b>" + (nd + 1) + " de " + discCount + "</b>";
      toast("Disco " + (nd + 1) + " inserido", 1800); return;
    }
    if (act === "analog") {
      // botão ANALOG do DualShock: o core usa L1 + R1 + Select
      state.analog = !state.analog;
      $("ana-state").textContent = state.analog ? "analógico" : "direcional";
      closeMenu();
      [BTN.L, BTN.R, BTN.SELECT].forEach(function (b) { E.press(0, b, true); });
      setTimeout(function () { [BTN.L, BTN.R, BTN.SELECT].forEach(function (b) { E.press(0, b, false); }); }, 250);
      toast(state.analog ? "Analógicos do DualShock ligados (nem todo jogo aceita)" : "O analógico esquerdo voltou a ser o direcional", 3000);
      return;
    }
    if (act === "crtf") { var f = crtForce(); store("playweb.crtf", FORCES[(FORCES.indexOf(f) + 1) % FORCES.length]); $("crtf-state").textContent = crtForce() + "%"; if (!crtOn()) store("playweb.crt", "1"); $("crt-state").textContent = "ligado"; fitPlayer(); return; }
    if (act === "png") {
      if (state.ownFilter) { dbDel("filtro").then(loadCrtImg).then(function () { $("png-state").textContent = "padrão"; }); }
      else $("png-input").click();
      return;
    }
    if (act === "touch") { store("playweb.touch", touchOn() ? "0" : "1"); $("touch-state").textContent = touchOn() ? "sim" : "não"; paintTouch(); fitPlayer(); return; }
    if (act === "full") { goFull(); return; }
    if (act === "save" || act === "load") { openSlots(act, key); return; }
    if (act === "turbo") {
      state.turbo = !state.turbo;
      E.turbo(state.turbo);
      $("turbo-state").textContent = state.turbo ? "ligada" : "desligada";
      return;
    }
    if (act === "restart") { E.restart(); closeMenu(); return; }
    if (act === "invite") { netInvite(); return; }
    if (act === "compat") { setCompat(!compat()); return; }
    if (act === "clock") {
      var cm = ["sozinho"].concat(CLOCKS), ck = cm[(cm.indexOf(clockMode()) + 1) % cm.length];
      store("playweb.clock", ck);
      setClock(ck === "sozinho" ? +store(clockKey()) || 0 : CLOCKS.indexOf(ck));
      $("clock-state").textContent = clockText();
      return;
    }
    if (act === "tela") { setPerfil(proximo(["auto", "antiga", "nova", "fire"], perfilEscolhido())); pintaTela(); return; }
    if (act === "res") { trocaRes(); $("res-state").textContent = String(resolucao()).replace(".", ",") + "x"; return; }
    if (act === "margem") { trocaMargem(); $("mar-state").textContent = margem() + "%"; return; }
    if (act === "side") {
      try { localStorage.setItem("playweb.side", sideOn() ? "0" : "1"); } catch (e) {}
      $("side-state").textContent = sideOn() ? "sim" : "não";
      fitPlayer();
      return;
    }
    if (act === "crt") {
      try { localStorage.setItem("playweb.crt", crtOn() ? "0" : "1"); } catch (e) {}
      $("crt-state").textContent = crtOn() ? "ligado" : "desligado";
      fitPlayer();
      return;
    }
    if (act === "padmodel") {
      var order = ["auto", "ps", "xbox", "snes"], nm = order[(order.indexOf(padModel()) + 1) % order.length];
      try { localStorage.setItem("playweb.padmodel", nm); } catch (e) {}
      $("padmodel-state").textContent = PADMODEL_NAMES[nm];
      if (state.current) buildSideHelp(state.current);
      return;
    }
    if (act === "fps") {
      try { localStorage.setItem("playweb.fps", showFps() ? "0" : "1"); } catch (e) {}
      $("fps-state").textContent = showFps() ? "sim" : "não";
      startFps();
      return;
    }
    if (act === "controls") { openHelp("menu"); return; }
    if (act === "pair") { openPair("menu"); return; }
    if (act === "ach") { openAch("menu"); return; }
    if (act === "exit") return exitGame();
  }

  function exitGame(msg) {
    if (state.exiting) return;
    state.exiting = true;
    netEnd();
    $("menu").hidden = true;
    showLoading(state.current, typeof msg === "string" ? msg : "Salvando…");
    Conquistas.flush();
    Promise.resolve(E.saveSram()).catch(function () {}).then(function () {
      setTimeout(function () { location.reload(); }, 300);
    });
  }

  function openHelp(from) {
    state.helpFrom = from;
    state.view = "help";
    $("menu").hidden = true;
    $("help").hidden = false;
  }
  function closeHelp() {
    $("help").hidden = true;
    if (state.helpFrom === "menu") { state.view = "menu"; $("menu").hidden = false; }
    else state.view = "launcher";
  }

  function quitApp() {
    try { tizen.application.getCurrentApplication().exit(); } catch (e) { /* navegador: nada a fazer */ }
  }

  // ====================================================================
  // Teclado / controle remoto
  // ====================================================================
  var isBack = function (c) { return c === K.BACK || c === K.ESC || c === K.BACKSPACE; };

  // Navegador da TV: a tecla VOLTAR do controle remoto às vezes não chega à página — o navegador
  // usa ela para "voltar no histórico". Deixamos uma entrada extra no histórico e, quando o
  // navegador volta, tratamos como VOLTAR do app.
  var lastBackKey = 0, guardOn = false;
  function armBackGuard() {
    if (guardOn || IS_TIZEN) return;
    try { history.pushState({ playweb: 1 }, ""); guardOn = true; } catch (e) {}
  }
  window.addEventListener("popstate", function () {
    guardOn = false;
    if (Date.now() - lastBackKey < 400) { armBackGuard(); return; }   // a tecla já foi tratada
    if (state.view === "launcher") return;     // na lista: deixa o navegador sair normalmente
    var ev;
    try { ev = document.createEvent("Event"); ev.initEvent("keydown", true, true); } catch (e) { return; }
    try { Object.defineProperty(ev, "keyCode", { get: function () { return K.BACK; } }); } catch (e) { return; }
    try { document.activeElement && document.activeElement.blur && document.activeElement.tagName === "INPUT" && document.activeElement.blur(); } catch (e) {}
    window.dispatchEvent(ev);
    armBackGuard();
  });

  window.addEventListener("keydown", function (e) {
    var c = e.keyCode;
    if (c === K.BACK || c === K.ESC || c === 65385) lastBackKey = Date.now();
    if (c === K.EXIT) return;   // deixa a TV tratar o EXIT

    if (state.view === "net" && state.netMode === "join") {
      if (formKey(e, c, ["net-code", "net-join-ok", "net-join-back"], netJoin, function () { netEnd(); netShow("home"); })) return;
      if (c === K.ENTER || c === 65376) { e.preventDefault(); netJoin(); }
      else if (c === K.BACK || c === K.ESC || c === 65385) { e.preventDefault(); closeNet(); }
      return;                    // deixa digitar o código
    }

    if (state.view === "name") {
      if (formKey(e, c, ["name-input", "name-ok", "name-back"], saveName, function () { if (userName()) closeName(); })) return;
      // 65376 = "Concluído" do teclado da Samsung
      if (c === K.ENTER || c === 65376) { e.preventDefault(); saveName(); }
      return;                    // as outras teclas vão para o campo de texto
    }

    if (state.view === "game") {
      if (isBack(c)) { e.preventDefault(); e.stopPropagation(); openMenu(); return; }
      if (abertura) { e.preventDefault(); return; }
      var map = TV_LIKE ? TV_KEYS : PC_KEYS;
      if (map[c] !== undefined) {
        e.preventDefault(); e.stopPropagation();
        if (!state.held[c]) { state.held[c] = map[c]; press(map[c], true); Conquistas.input(); }
      }
      return;
    }

    if (e.ctrlKey || e.metaKey || e.altKey || (c >= 112 && c <= 123)) return;   // atalhos do navegador
    // fora do jogo, nenhuma tecla chega ao emulador
    e.preventDefault(); e.stopPropagation();

    if (state.view === "launcher") {
      if (c === K.LEFT) moveFocus(-1, 0);
      else if (c === K.RIGHT) moveFocus(1, 0);
      else if (c === K.UP) moveFocus(0, -1);
      else if (c === K.DOWN) moveFocus(0, 1);
      else if (c === K.ENTER) activate();
      else if (c === K.RED) { refresh(); toast("Atualizando lista…", 1200); }
      else if (c === K.BLUE || c === 72 /* H */) openHelp("launcher");
      else if (c === K.GREEN || c === 71 /* G */) openWizard();
      else if (c === K.YELLOW || c === 46 /* Delete */) removeFocused();
      else if (c === K.BACK) {
        if (state.netPick) { state.netPick = false; $("net-banner").hidden = true; toast("Partida online cancelada", 1800); }
        else quitApp();
      }
    } else if (state.view === "menu") {
      if (c === K.UP) menuMove(0, -1);
      else if (c === K.DOWN) menuMove(0, 1);
      else if (c === K.LEFT) menuMove(-1, 0);
      else if (c === K.RIGHT) menuMove(1, 0);
      else if (c === K.ENTER) menuAction();
      else if (isBack(c)) closeMenu();
    } else if (state.view === "slots") {
      if (c === K.LEFT || c === K.UP) slotMove(-1);
      else if (c === K.RIGHT || c === K.DOWN) slotMove(1);
      else if (c === K.ENTER) slotOk();
      else if (isBack(c) || c === K.RED) closeSlots(true);
    } else if (state.view === "help") {
      if (c === K.ENTER || isBack(c)) closeHelp();
    } else if (state.view === "phone") {
      if (isBack(c) || c === K.ENTER) closePhone();
      else if (c === K.LEFT) toggleDest(-1);
      else if (c === K.RIGHT) toggleDest(1);
    } else if (state.view === "del") {
      if (c === K.LEFT) { state.delBtn = Math.max(0, state.delBtn - 1); paintDel(); }
      else if (c === K.RIGHT) { state.delBtn = Math.min(2, state.delBtn + 1); paintDel(); }
      else if (c === K.ENTER) confirmDel();
      else if (isBack(c)) closeDel();
    } else if (state.view === "net") {
      if (state.netMode === "home") {
        if (c === K.LEFT || c === K.RIGHT || c === K.UP || c === K.DOWN) { state.netBtn = state.netBtn ? 0 : 1; paintNetBtns(); }
        else if (c === K.ENTER) { if (state.netBtn === 0) netCreate(); else netShow("join"); }
        else if (isBack(c)) closeNet();
      } else if (state.netMode === "pick") {
        if (c === K.UP || c === K.LEFT) netPickMove(-1);
        else if (c === K.DOWN || c === K.RIGHT) netPickMove(1);
        else if (c === K.ENTER) netHost(state.games[state.netIdx]);
        else if (isBack(c)) netShow("home");
      } else if (state.netMode === "host" && (c === K.LEFT || c === K.RIGHT)) { netSwap();
      } else if (state.netMode === "host" && c === K.ENTER && NET && NET.failed && state.netRetry) { state.netRetry();
      } else if (isBack(c)) { if (state.netMode === "host" && NET && NET.live) closeNet(); else if (state.netMode === "host") { netEnd(); netShow("pick"); } else closeNet(); }
    } else if (state.view === "list") {
      if (c === K.UP || c === K.LEFT) listMove(-1);
      else if (c === K.DOWN || c === K.RIGHT) listMove(1);
      else if (c === K.ENTER) listOk();
      else if (isBack(c)) closeList();
    } else if (state.view === "drive") {
      if (c === K.UP || c === K.LEFT) driveMove(-1);
      else if (c === K.DOWN || c === K.RIGHT) driveMove(1);
      else if (c === K.ENTER) driveAction();
      else if (isBack(c)) closeDrive();
    } else if (state.view === "ach") {
      if (isBack(c) || c === K.ENTER) closeAch();
      else if (c === K.DOWN) scrollAch(1);
      else if (c === K.UP) scrollAch(-1);
    } else if (state.view === "pair") {
      if (isBack(c) || c === K.ENTER) closePair();
      else if (c === K.RED || c === 82) { stopCtrl(); toast("Celulares desconectados", 2000); closePair(); }
    } else if (state.view === "wizard") {
      if (c === K.UP) wizMove(-1);
      else if (c === K.DOWN) wizMove(1);
      else if (c === K.LEFT) wizSide(-1);
      else if (c === K.RIGHT) wizSide(1);
      else if (c === K.ENTER) wizOk();
      else if (isBack(c) || c === K.RED) wizBack();
    }
  }, true);

  window.addEventListener("keyup", function (e) {
    if (state.view !== "game") return;
    var c = e.keyCode;
    if (state.held[c] !== undefined) {
      e.preventDefault(); e.stopPropagation();
      press(state.held[c], false);
      delete state.held[c];
    }
  }, true);

  // ====================================================================
  // Joysticks USB e Bluetooth
  // ====================================================================
  // Joystick "padrão" (Xbox, PlayStation, 8BitDo, a maioria dos USB): posição igual ao SNES
  var STD_MAP = {};
  STD_MAP[BTN.B] = "b0"; STD_MAP[BTN.A] = "b1"; STD_MAP[BTN.Y] = "b2"; STD_MAP[BTN.X] = "b3";
  STD_MAP[BTN.L] = "b4"; STD_MAP[BTN.R] = "b5"; STD_MAP[BTN.L2] = "b6"; STD_MAP[BTN.R2] = "b7"; STD_MAP[BTN.L3] = "b10"; STD_MAP[BTN.R3] = "b11"; STD_MAP[BTN.SELECT] = "b8"; STD_MAP[BTN.START] = "b9";
  STD_MAP[BTN.UP] = "b12"; STD_MAP[BTN.DOWN] = "b13"; STD_MAP[BTN.LEFT] = "b14"; STD_MAP[BTN.RIGHT] = "b15";
  var STICK = {};
  STICK[BTN.UP] = "a1-"; STICK[BTN.DOWN] = "a1+"; STICK[BTN.LEFT] = "a0-"; STICK[BTN.RIGHT] = "a0+";
  var SNES_BTNS = [BTN.B, BTN.Y, BTN.SELECT, BTN.START, BTN.UP, BTN.DOWN, BTN.LEFT, BTN.RIGHT, BTN.A, BTN.X, BTN.L, BTN.R, BTN.L2, BTN.R2, BTN.L3, BTN.R3];

  // Xbox: fabricante 045e (Microsoft) / XInput · PlayStation: 054c (Sony) / DualShock / DualSense
  function padType(p) {
    var id = String(p && p.id || "");
    if (/xbox|xinput|045e/i.test(id)) return "xbox";
    if (/054c|dualshock|dualsense|playstation|ps[345]|wireless controller/i.test(id)) return "ps";
    return "generic";
  }
  // ---------- mapeamento automático pelo modelo (base SDL GameControllerDB, ~570 controles) ----------
  var GCDB = null, gcdbLoading = false;
  function loadGcdb() {
    if (GCDB || gcdbLoading) return;
    gcdbLoading = true;
    baixar("gcdb.json", "text").then(function (t) {
      try { GCDB = JSON.parse(t); } catch (e) { GCDB = {}; }
      mapCache = {}; state.padBadgeDirty = true;
      if (state.view === "game" && state.current) buildSideHelp(state.current);
    }, function () { GCDB = {}; });
  }
  function vidPid(p) {
    var id = String(p.id || ""), m = id.match(/Vendor:\s*([0-9a-f]{4})\s*Product:\s*([0-9a-f]{4})/i) || id.match(/^([0-9a-f]{4})-([0-9a-f]{4})-/i);
    return m ? (m[1] + ":" + m[2]).toLowerCase() : null;
  }
  function autoEntry(p) {
    if (!p || p.mapping === "standard") return null;
    if (!GCDB) { loadGcdb(); return null; }
    var k = vidPid(p);
    return k && GCDB[k] ? GCDB[k] : null;
  }

  function padName(p) {
    var t = padType(p), au = autoEntry(p);
    if (au && t === "generic") return au.n;
    if (t === "xbox") return "Controle Xbox";
    if (t === "ps") return /dualsense|0ce6|ps5/i.test(p.id) ? "Controle PS5" : "Controle PlayStation";
    var n = (p.id || "").replace(/\s*\([^)]*(STANDARD GAMEPAD|Vendor:)[^)]*\)\s*$/i, "")
      .replace(/^[0-9a-f]{4}-[0-9a-f]{4}-/i, "").replace(/\s+/g, " ").trim();
    return n || "Joystick";
  }
  function padMapKey(p) { return "playweb.pad." + p.id; }
  var mapCache = {};
  function customMap(p) {
    var key = padMapKey(p);
    if (key in mapCache) return mapCache[key];
    var raw = store(key), m = null;
    if (raw) { try { m = JSON.parse(raw); } catch (e) {} }
    mapCache[key] = m;
    return m;
  }

  // token: "b3" botão, "a1+" / "a1-" eixo, "a9=-0.43" eixo de valor fixo (direcional "hat")
  function tokenOn(p, tok) {
    var m = tok && tok.match(/^([ba])(\d+)(?:([+-])|=(-?[\d.]+))?$/);
    if (!m) return false;
    var i = +m[2];
    if (m[1] === "b") { var b = p.buttons[i]; return !!b && (b.pressed || b.value > 0.5); }
    var v = p.axes[i];
    if (v === undefined) return false;
    if (m[3] === "+") return v > 0.5;
    if (m[3] === "-") return v < -0.5;
    return Math.abs(v - parseFloat(m[4])) < 0.12;
  }

  // eixos "presos" (gatilho parado em -1, analógico com defeito): ignorados até se mexerem
  var axisWatch = {};
  function axisVal(p, i) {
    var v = p.axes[i];
    if (v === undefined || v !== v) return 0;
    var key = p.index + "|" + i, w = axisWatch[key], now = Date.now();
    if (!w || Math.abs(v - w.v) > 0.02) { axisWatch[key] = { v: v, t: now, moved: !!w }; return v; }
    // parado longe do centro desde que o controle conectou → não é um analógico (ou está descalibrado)
    if (!w.moved && Math.abs(v) > 0.3 && now - w.t > 1500) return 0;
    return v;
  }
  function stickToDpad(out, ax, ay) {
    // zona morta circular de 45%; diagonais quando o ângulo fica entre duas direções
    if (Math.sqrt(ax * ax + ay * ay) < 0.45) return;
    if (ax < -0.38) out[BTN.LEFT] = true; if (ax > 0.38) out[BTN.RIGHT] = true;
    if (ay < -0.38) out[BTN.UP] = true; if (ay > 0.38) out[BTN.DOWN] = true;
  }
  function readPad(p) {
    var map = customMap(p), out = {}, k;
    var ae = autoEntry(p), auto = map ? null : ae, noDpad = !!map && map[BTN.UP] === undefined;
    var m = map || (auto && auto.m) || STD_MAP;
    for (k in m) if (tokenOn(p, m[k])) out[k] = true;
    // controle reconhecido pelo modelo: direcional no "hat" (no Linux/Tizen aparece nos últimos eixos)
    if ((auto || noDpad) && ae && ae.h && p.axes.length >= 2) {
      var hx = axisVal(p, p.axes.length - 2), hy = axisVal(p, p.axes.length - 1);
      if ((hx === -1 || hx === 0 || hx === 1) && (hy === -1 || hy === 0 || hy === 1)) {
        if (hx < 0) out[BTN.LEFT] = true; if (hx > 0) out[BTN.RIGHT] = true;
        if (hy < 0) out[BTN.UP] = true; if (hy > 0) out[BTN.DOWN] = true;
      }
    }
    // analógico esquerdo → direcional (também nos joysticks configurados pelo assistente,
    // a não ser que o assistente já tenha usado esses eixos)
    var usesAxes = false;
    if (map) for (k in map) if (/^a[01]\b|^a[01][+=-]/.test(map[k])) usesAxes = true;
    if (p.axes.length >= 2) out.ax = [axisVal(p, 0), axisVal(p, 1), p.mapping === "standard" ? axisVal(p, 2) : 0, p.mapping === "standard" ? axisVal(p, 3) : 0];
    var ana = state.view === "game" && state.analog;       // no modo analógico o jogo recebe os eixos
    if (!usesAxes && !ana) stickToDpad(out, axisVal(p, 0), axisVal(p, 1));
    if (!map || noDpad) {
      // controles "não padrão" (alguns PS4/genéricos por Bluetooth): direcional num eixo "hat"
      if (p.mapping !== "standard" && p.axes.length > 9) {
        var h = p.axes[9];
        if (h > -1.05 && h < 1.05) {
          var dir = Math.round((h + 1) * 3.5);   // 0=↑ 1=↗ 2=→ 3=↘ 4=↓ 5=↙ 6=← 7=↖
          if (dir === 7 || dir === 0 || dir === 1) out[BTN.UP] = true;
          if (dir >= 1 && dir <= 3) out[BTN.RIGHT] = true;
          if (dir >= 3 && dir <= 5) out[BTN.DOWN] = true;
          if (dir >= 5 && dir <= 7) out[BTN.LEFT] = true;
        }
      }
      if (!map && !auto && tokenOn(p, "b16")) out.menu = true;   // botão central (Xbox/PS/Home)
    }
    return out;
  }

  function connectedPads() {
    var list = navigator.getGamepads ? navigator.getGamepads() : [], out = [];
    for (var i = 0; i < list.length; i++) if (list[i] && list[i].connected !== false) out.push(list[i]);
    return out;
  }

  // barra de dicas embaixo da lista: botões do controle conectado (ou do controle remoto)
  var REMOTE_HINTS = null, hintsSig = "";
  function paintHints(pads) {
    var f = $("hints");
    if (!f) return;
    if (REMOTE_HINTS === null) REMOTE_HINTS = f.innerHTML;
    var p = pads[0], model = p ? (padModel() !== "auto" ? padModel() : wizGuessModel(p)) : null;
    if (p && padType(p) === "generic" && !customMap(p) && !autoEntry(p) && padModel() === "auto") model = "generic";
    var sig = model ? model + "|" + padName(p) : "remote";
    if (sig === hintsSig) return;
    hintsSig = sig;
    if (!model) { f.innerHTML = REMOTE_HINTS; f.classList.remove("pad"); return; }
    var m = WIZ_MODELS[model] || WIZ_MODELS.ps;
    function face(i) {   // 0 baixo, 1 direita, 2 esquerda, 3 cima
      return '<kbd class="pad-face' + (m.dark ? " ps" : "") + '" style="' + (m.dark ? "color:" : "background:") + m.c[i] + '">' + m.k[i] + "</kbd>";
    }
    function pill(t) { return '<kbd class="pad-pill">' + t + "</kbd>"; }
    f.innerHTML =
      '<span class="pad-name">🎮 ' + padName(p).replace(/[<>&]/g, "") + '</span>' +
      "<span>" + pill("✚") + " ou analógico Escolher</span>" +
      "<span>" + face(0) + " Jogar / OK</span>" +
      "<span>" + face(1) + " Voltar</span>" +
      "<span>" + face(3) + " Controles</span>" +
      "<span>" + face(2) + " Excluir</span>" +
      "<span>" + pill(m.k[6]) + " Configurar controle</span>" +
      "<span>" + pill(m.k[7]) + " Jogar / abrir</span>";
    f.classList.add("pad");
  }

  function updatePadBadge(pads) {
    paintHints(pads);
    var el = $("pad-text"), box = $("pad-info");
    var phones = typeof ctrl !== "undefined" ? ctrlCount() : 0;
    if (!pads.length && phones) {
      el.textContent = phones === 1 ? "📱 1 celular como controle" : "📱 " + phones + " celulares como controle";
      box.classList.add("on");
      return;
    }
    if (!pads.length) {
      el.textContent = "Nenhum joystick — conecte por USB ou Bluetooth e aperte um botão";
      box.classList.remove("on");
      return;
    }
    el.textContent = pads.slice(0, MAXP).map(function (p, n) {
      return "J" + (n + 1) + ": " + padName(p) + (customMap(p) ? " ✓" : autoEntry(p) ? " (auto)" : "");
    }).join("  ·  ") + (phones ? "  ·  📱 " + phones : "");
    box.classList.add("on");
  }

  var knownPads = {};
  function trackConnections(pads) {
    var now = {}, changed = false;
    pads.forEach(function (p, n) {
      var k = p.index + "|" + p.id;
      // controle "não padrão": espera a base de modelos carregar para dar o nome e os botões certos
      if (!knownPads[k] && p.mapping !== "standard" && !GCDB) { loadGcdb(); return; }
      now[k] = padName(p);
      if (!knownPads[k]) {
        changed = true;
        var precisa = p.mapping !== "standard" && !customMap(p), auto = precisa && autoEntry(p);
        toast("🎮 " + padName(p) + " conectado — jogador " + (n + 1) +
          (auto ? ". Botões configurados automaticamente pelo modelo." :
            precisa ? ". Se os botões ficarem trocados, use \"Configurar controle\" no menu." : ""), precisa ? 5000 : 2600);
      }
    });
    Object.keys(knownPads).forEach(function (k) {
      if (!now[k]) { changed = true; toast("Joystick desconectado: " + knownPads[k], 2400); }
    });
    knownPads = now;
    if (changed || state.padBadgeDirty) {
      updatePadBadge(pads); state.padBadgeDirty = false;
      if (changed && state.view === "game" && state.current) buildSideHelp(state.current);
      else if (state.view === "game" || state.view === "menu") paintPlayers();
    }
  }

  // botões enviados ao emulador, por jogador
  var padSent = {};
  function releasePads() {
    Object.keys(padSent).forEach(function (k) {
      var parts = k.split(":");
      E.press(+parts[0], +parts[1], false);
    });
    padSent = {}; axSent = {};
    for (var pp = 0; pp < MAXP; pp++) if (state.analog) for (var ab = 16; ab < 24; ab++) E.press(pp, ab, false, 0);
    if (state.padTurbo) { E.turbo(state.turbo); state.padTurbo = false; }
  }

  var axSent = {};
  function feedGame(states) {
    if (!E.ready()) return;
    states.forEach(function (st, player) {
      if (player >= MAXP || (online() && player > 0)) return;      // online: este aparelho controla só o seu jogador
      if (state.analog && st.ax) for (var i = 0; i < 4; i++) {
        var v = Math.abs(st.ax[i]) < 0.1 ? 0 : Math.round(st.ax[i] * 32767), k2 = player + ":a" + i;
        if (Math.abs((axSent[k2] || 0) - v) < 400 && v !== 0 || axSent[k2] === v) continue;
        axSent[k2] = v;
        E.press(player, 16 + i * 2, v > 0, Math.max(0, v)); E.press(player, 17 + i * 2, v < 0, Math.max(0, -v));
      }
      SNES_BTNS.forEach(function (b) {
        var k = player + ":" + b, on = !!st[b];
        if (on !== !!padSent[k]) {
          E.press(player, b, on);
          if (on) padSent[k] = true; else delete padSent[k];
        }
      });
    });
  }

  var padPrev = {};
  function pollPads() {
    try {
      if (!guardOn && state.view !== "launcher") armBackGuard();
      var pads = connectedPads();
      trackConnections(pads);
      if (state.view === "wizard") {
        wizardPoll(pads);
      } else {
        var states = pads.slice(0, MAXP).map(readPad), any = {};
        ctrl.states.forEach(function (st, i) {
          if (!st) return;
          var dst = states[i] || (states[i] = {});
          for (var k in st) dst[k] = true;
        });
        for (var si = 0; si < states.length; si++) if (!states[si]) states[si] = {};
        states.forEach(function (st) { for (var k in st) if (k !== "ax") any[k] = true; });
        var now = performance.now();
        var hit = function (k) {
          if (!any[k]) return false;
          if (!padPrev[k]) { state.rep = state.rep || {}; state.rep[k] = now + 420; return true; }
          // segurando uma direção: repete a cada 130 ms (só na navegação)
          if ((k === BTN.UP || k === BTN.DOWN || k === BTN.LEFT || k === BTN.RIGHT) && state.view !== "game" &&
              state.rep && state.rep[k] && now >= state.rep[k]) { state.rep[k] = now + 130; return true; }
          return false;
        };
        var up = hit(BTN.UP), down = hit(BTN.DOWN), left = hit(BTN.LEFT), right = hit(BTN.RIGHT);
        // joystick: botão de BAIXO (Ⓐ Xbox / ✕ PS / B SNES) ou Start = confirmar;
        // botão da DIREITA (Ⓑ Xbox / ○ PS / A SNES), o da esquerda ou o botão central = voltar
        var ok = hit(BTN.B) || hit(BTN.START), back = hit(BTN.A) || hit(BTN.Y) || hit("menu");

        if (abertura) { padPrev = any; requestAnimationFrame(pollPads); return; }
        if (state.view === "launcher") {
          if (left) moveFocus(-1, 0); if (right) moveFocus(1, 0);
          if (up) moveFocus(0, -1); if (down) moveFocus(0, 1);
          if (ok) activate();
          if (hit(BTN.X)) openHelp("launcher");
          if (hit(BTN.SELECT)) openWizard();
          if (hit(BTN.Y)) removeFocused();
          // voltar na lista: vai para o menu lateral (ou sai da escolha de jogo online)
          if (hit(BTN.A) || hit("menu")) {
            if (state.netPick) { state.netPick = false; $("net-banner").hidden = true; toast("Partida online cancelada", 1800); }
            else if (state.focus === -1) { state.focus = 0; setFocus(); }
            else if (state.zone !== "side") { state.zone = "side"; setFocus(); }
          }
        } else if (state.view === "game") {
          if ((any[BTN.SELECT] && any[BTN.START]) || hit("menu")) { openMenu(); }
          else {
            feedGame(states);
            var anyKey = false;
            for (var ak in any) { anyKey = true; break; }
            if (anyKey) {
              Conquistas.input();
              for (var pi = 0; pi < Math.min(pads.length, MAXP); pi++) {
                var pst = readPad(pads[pi]);
                for (var pk in pst) if (pk !== "ax") { state.usedPad = true; break; }
              }
              ctrl.states.forEach(function (st) { if (st) for (var ck in st) { state.usedPhone = true; break; } });
              for (var qi = 1; qi < states.length; qi++) for (var qk in states[qi]) if (qk !== "ax") { state.usedCoop = true; break; }
            }
            if (!!any.turbo !== !!state.padTurbo) {
              state.padTurbo = !!any.turbo;
              E.turbo(state.padTurbo || state.turbo);
            }
          }
        } else if (state.view === "menu") {
          if (up) menuMove(0, -1);
          if (down) menuMove(0, 1);
          if (left) menuMove(-1, 0);
          if (right) menuMove(1, 0);
          if (ok) menuAction();
          if (back || hit("menu")) closeMenu();
        } else if (state.view === "help") {
          if (ok || back) closeHelp();
        } else if (state.view === "phone") {
          if (back || ok) closePhone();
          if (left) toggleDest(-1);
          if (right) toggleDest(1);
        } else if (state.view === "pair") {
          if (back) closePair();
        } else if (state.view === "del") {
          if (left) { state.delBtn = Math.max(0, state.delBtn - 1); paintDel(); }
          if (right) { state.delBtn = Math.min(2, state.delBtn + 1); paintDel(); }
          if (ok) confirmDel();
          if (back) closeDel();
        } else if (state.view === "net") {
          if (state.netMode === "home") {
            if (left || right || up || down) { state.netBtn = state.netBtn ? 0 : 1; paintNetBtns(); }
            if (ok) { if (state.netBtn === 0) netCreate(); else netShow("join"); }
            if (back) closeNet();
          } else if (state.netMode === "pick") {
            if (up || left) netPickMove(-1);
            if (down || right) netPickMove(1);
            if (ok) netHost(state.games[state.netIdx]);
            if (back) netShow("home");
          } else if (state.netMode === "host" && (left || right)) { netSwap();
          } else if (state.netMode === "host" && ok && NET && NET.failed && state.netRetry) { state.netRetry();
          } else if (back) {
            if (state.netMode === "host" && NET && NET.live) closeNet();
            else if (state.netMode === "host") { netEnd(); netShow("pick"); }
            else closeNet();
          }
        } else if (state.view === "list") {
          if (up || left) listMove(-1);
          if (down || right) listMove(1);
          if (ok) listOk();
          if (back) closeList();
        } else if (state.view === "drive") {
          if (up || left) driveMove(-1);
          if (down || right) driveMove(1);
          if (ok) driveAction();
          if (back) closeDrive();
        } else if (state.view === "slots") {
          if (left || up) slotMove(-1);
          if (right || down) slotMove(1);
          if (hit(BTN.B) || hit(BTN.START)) slotOk();
          if (back) closeSlots(true);
        } else if (state.view === "name" || (state.view === "net" && state.netMode === "join")) {
          // telas com campo de texto e botões: o joystick anda entre eles; baixo = OK, direita/esquerda = voltar
          var ids = state.view === "name" ? ["name-input", "name-ok", "name-back"] : ["net-code", "net-join-ok", "net-join-back"];
          var items = ids.map($).filter(function (el) { return el && !el.hidden && el.offsetParent !== null; });
          var cur = items.indexOf(document.activeElement);
          if (down || right) { var nx = items[Math.min(items.length - 1, cur + 1)]; if (nx) nx.focus(); }
          if (up || left) { var pv = items[Math.max(0, cur - 1)]; if (pv) pv.focus(); }
          if (hit(BTN.B) || hit(BTN.START)) {
            var a = document.activeElement;
            if (a && a.tagName === "BUTTON") a.click();
            else if (cur < 0 && items[0]) items[0].focus();
          }
          if (back) {
            if (state.view === "name") { if (userName()) closeName(); }
            else { netEnd(); netShow("home"); }
          }
        } else if (state.view === "ach") {
          if (back || ok) closeAch();
          if (down) scrollAch(1);
          if (up) scrollAch(-1);
        }
        padPrev = any;
      }
    } catch (e) { console.error(e); }
    requestAnimationFrame(pollPads);
  }

  // ---------------- Assistente: configurar joystick genérico ----------------
  // modelos: nome de cada botão na posição do SNES (baixo, direita, esquerda, cima, L, R, select, start)
  var WIZ_MODELS = {
    snes:   { n: "Estilo SNES",      k: ["B", "A", "Y", "X", "L", "R", "SELECT", "START", "L2", "R2"], c: ["#e8b71f", "#d6383c", "#2f9a4e", "#3a63c8"] },
    xbox:   { n: "Xbox",        k: ["A", "B", "X", "Y", "LB", "RB", "⧉ Exibir", "☰ Menu", "LT", "RT"], c: ["#3e9a3a", "#c8352f", "#2f6fd0", "#e8b71f"] },
    ps:     { n: "PlayStation", k: ["✕", "○", "□", "△", "L1", "R1", "SHARE", "OPTIONS", "L2", "R2"], c: ["#7fa7ff", "#ff7a7a", "#ff8fd8", "#5fe0b8"], dark: true },
    switch: { n: "Switch",      k: ["B", "A", "Y", "X", "L", "R", "−", "+", "ZL", "ZR"], c: ["#555", "#555", "#555", "#555"] },
    generic:{ n: "Genérico 1-2-3-4", k: ["3", "2", "4", "1", "L1", "R1", "SELECT", "START", "L2", "R2"], c: ["#666", "#666", "#666", "#666"] }
  };
  var WIZ_ORDER = ["ps", "xbox", "switch", "snes", "generic"];
  var WIZ_POS = ["embaixo", "à direita", "à esquerda", "em cima", "ombro esquerdo", "ombro direito", "", "", "gatilho esquerdo", "gatilho direito"];
  var WIZ_BTN = [BTN.B, BTN.A, BTN.Y, BTN.X, BTN.L, BTN.R, BTN.SELECT, BTN.START];
  // peças do controle, na ordem da lista: [botão do SNES, índice do rótulo do modelo ou texto]
  var WIZ = [
    [BTN.UP, "Cima (direcional)"], [BTN.DOWN, "Baixo (direcional)"],
    [BTN.LEFT, "Esquerda (direcional)"], [BTN.RIGHT, "Direita (direcional)"],
    [BTN.B, 0], [BTN.A, 1], [BTN.Y, 2], [BTN.X, 3], [BTN.L, 4], [BTN.R, 5], [BTN.L2, 8], [BTN.R2, 9], [BTN.SELECT, 6], [BTN.START, 7]
  ];
  var SNES_NAMES = ["✕", "○", "□", "△", "L1", "R1", "SELECT", "START", "L2", "R2"];
  function wizLabel(step) {
    if (typeof step[1] === "string") return step[1];
    var m = WIZ_MODELS[wiz.model] || WIZ_MODELS.ps, i = step[1], pos = WIZ_POS[i];
    return m.k[i] + (pos ? " (" + pos + ")" : "");
  }
  function wizGuessModel(p) {
    var t = p ? padType(p) : "generic", au = p ? autoEntry(p) : null, id = String((p && p.id) || "") + " " + (au ? au.n : "");
    if (t === "xbox" || /xbox|x-box|360|xinput/i.test(id)) return "xbox";
    if (t === "ps" || /playstation|dualshock|ps[345]/i.test(id)) return "ps";
    if (/switch|joy-?con|pro controller|nintendo/i.test(id)) return "switch";
    return "ps";
  }
  function tokName(t) {
    if (!t) return "—";
    var m = String(t).match(/^([ba])(\d+)([+-])?(?:=(-?[\d.]+))?$/);
    if (!m) return t;
    if (m[1] === "b") return "botão " + m[2];
    return "eixo " + m[2] + (m[3] === "-" ? " ←/↑" : m[3] === "+" ? " →/↓" : m[4] ? " (" + m[4] + ")" : "");
  }
  var WIZ_PART = {}; // botão → id da peça no desenho
  WIZ_PART[BTN.UP] = "sp-up"; WIZ_PART[BTN.DOWN] = "sp-down"; WIZ_PART[BTN.LEFT] = "sp-left"; WIZ_PART[BTN.RIGHT] = "sp-right";
  WIZ_PART[BTN.B] = "sp-b"; WIZ_PART[BTN.A] = "sp-a"; WIZ_PART[BTN.Y] = "sp-y"; WIZ_PART[BTN.X] = "sp-x";
  WIZ_PART[BTN.L2] = "sp-l2"; WIZ_PART[BTN.R2] = "sp-r2"; WIZ_PART[BTN.L] = "sp-l"; WIZ_PART[BTN.R] = "sp-r"; WIZ_PART[BTN.SELECT] = "sp-select"; WIZ_PART[BTN.START] = "sp-start";
  var WIZ_ACTS = [["save", "Salvar"], ["reset", "Voltar ao padrão"], ["cancel", "Cancelar"]];
  var wiz = null;

  // Tela de configurar: escolha uma peça com as setas, aperte OK e depois aperte o botão no controle.
  // Nada é configurado sozinho; só "Salvar" grava.
  function openWizard() {
    var pads = connectedPads();
    if (!pads.length) {
      toast("Nenhum joystick encontrado. Conecte por USB ou Bluetooth e aperte qualquer botão nele.", 4000);
      return;
    }
    wiz = { focus: 1, capture: null, wait: true, rest: null, nav: {}, changed: false, others: {} };
    wizSelectPad(pads[0]);
    state.view = "wizard";
    $("wizard").hidden = false;
    paintWizard();
  }

  // escolhe qual controle (1 a 4) está sendo configurado
  function wizSelectPad(p) {
    wiz.pad = p.index; wiz.padId = p.id; wiz.padName = padName(p); wiz.model = wizGuessModel(p);
    wiz.capture = null; wiz.wait = true; wiz.rest = null; wiz.nav = {}; wiz.changed = false;
    // começa com os botões que o controle já usa hoje
    var cur = customMap(p), au = autoEntry(p), base = cur || (au && au.m) || (p.mapping === "standard" ? STD_MAP : {});
    wiz.map = {};
    for (var k in base) wiz.map[k] = base[k];
  }
  function wizPadSlot(d) {
    var pads = connectedPads().slice(0, MAXP);
    if (pads.length < 2) { paintWizard("Só há 1 controle conectado. Ligue outro e aperte um botão nele."); return; }
    var i = 0;
    pads.forEach(function (p, n) { if (p.index === wiz.pad) i = n; });
    var np = pads[(i + d + pads.length) % pads.length];
    var lost = wiz.changed;
    wizSelectPad(np);
    paintWizard((lost ? "Alterações do controle anterior descartadas. " : "") + "Configurando o controle " + (pads.indexOf(np) + 1) + ".");
  }

  function closeWizard(msg) {
    $("wizard").hidden = true;
    state.view = "launcher";
    wiz = null;
    padPrev = {};
    state.padBadgeDirty = true;
    if (msg) toast(msg, 2200);
  }

  // foco: 0 = modelos; 1..12 = peças; 13..15 = Salvar / Padrão / Cancelar
  function paintWizard(msg) {
    var mm = WIZ_MODELS[wiz.model];
    var pr = $("wiz-pads"), plist = connectedPads().slice(0, MAXP);
    pr.innerHTML = "";
    pr.classList.toggle("focus", wiz.focus === -1);
    for (var n = 0; n < MAXP; n++) {
      var pp = plist[n], ch = document.createElement("span");
      ch.className = "pchip" + (pp ? " con" : "") + (pp && pp.index === wiz.pad ? " on" : "");
      ch.innerHTML = "<b></b><small></small>";
      ch.querySelector("b").textContent = "Controle " + (n + 1);
      ch.querySelector("small").textContent = pp ? "● conectado · " + padName(pp) : "○ desconectado";
      if (pp) (function (q) { ch.addEventListener("click", function () { wizSelectPad(q); paintWizard(); }); })(pp);
      pr.appendChild(ch);
    }
    $("wiz-pad").textContent = wiz.padName + (wiz.changed ? " · alterações não salvas" : "");
    var mb = $("wiz-models");
    mb.innerHTML = "";
    mb.classList.toggle("focus", wiz.focus === 0);
    WIZ_ORDER.forEach(function (k) {
      var sp = document.createElement("span");
      sp.textContent = WIZ_MODELS[k].n;
      if (k === wiz.model) sp.className = "on";
      sp.addEventListener("click", function () { wiz.model = k; paintWizard(); });
      mb.appendChild(sp);
    });
    ["b", "a", "y", "x", "l", "r", "select", "start", "l2", "r2"].forEach(function (id, i) { $("st-" + id).textContent = mm.k[i]; });
    var cur = wiz.focus >= 1 && wiz.focus <= WIZ.length ? WIZ[wiz.focus - 1][0] : null;
    Object.keys(WIZ_PART).forEach(function (b) {
      var el = document.getElementById(WIZ_PART[b]);
      if (!el) return;
      el.classList.toggle("on", cur !== null && +b === cur);
      el.classList.toggle("done", false);
    });
    ["b", "a", "y", "x"].forEach(function (id, i) { $("sp-" + id).style.fill = cur === WIZ_BTN[i] ? "" : mm.c[i]; });
    // lista de peças
    var ul = $("wiz-list");
    ul.innerHTML = "";
    WIZ.forEach(function (st, i) {
      var li = document.createElement("li");
      if (wiz.focus === i + 1) li.className = wiz.capture !== null ? "focused capture" : "focused";
      li.innerHTML = "<span></span><em></em><b></b>";
      li.querySelector("span").textContent = wizLabel(st);
      li.querySelector("em").textContent = typeof st[1] === "number" && wiz.model !== "ps" ? "= " + SNES_NAMES[st[1]] : "";
      li.querySelector("b").textContent = wiz.capture === st[0] ? "aperte…" : tokName(wiz.map[st[0]]);
      li.addEventListener("click", function () { wiz.focus = i + 1; wizOk(); });
      ul.appendChild(li);
    });
    var ab = $("wiz-acts");
    ab.innerHTML = "";
    WIZ_ACTS.forEach(function (a, i) {
      var bt = document.createElement("button");
      bt.type = "button";
      bt.className = "fbtn" + (i === 0 ? " main" : "") + (wiz.focus === WIZ.length + 1 + i ? " focused" : "");
      bt.textContent = a[1];
      bt.addEventListener("click", function () { wiz.focus = WIZ.length + 1 + i; wizOk(); });
      ab.appendChild(bt);
    });
    var ask = $("wiz-ask");
    if (wiz.capture !== null) ask.textContent = "Agora aperte no controle: " + wizLabel(WIZ.filter(function (st) { return st[0] === wiz.capture; })[0]);
    else if (wiz.focus === 0) ask.textContent = "◀ ▶ escolha o modelo do seu controle";
    else if (wiz.focus === -1) ask.textContent = "◀ ▶ escolha qual controle configurar (ou aperte um botão nele)";
    else if (cur !== null) ask.textContent = "OK para trocar o botão de " + wizLabel(WIZ[wiz.focus - 1]);
    else ask.textContent = "";
    ask.classList.toggle("capture", wiz.capture !== null);
    $("wiz-msg").textContent = msg || "";
    // mantém o item focado visível na lista
    var fl = ul.children[wiz.focus - 1];
    if (fl) { var box = ul; if (fl.offsetTop < box.scrollTop) box.scrollTop = fl.offsetTop; else if (fl.offsetTop + fl.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = fl.offsetTop + fl.offsetHeight - box.clientHeight; }
  }

  function wizMove(d) {
    if (!wiz || wiz.capture !== null) return;
    var max = WIZ.length + WIZ_ACTS.length;
    wiz.focus = Math.max(-1, Math.min(max, wiz.focus + d));
    paintWizard();
  }
  function wizSide(d) {
    if (!wiz || wiz.capture !== null) return;
    if (wiz.focus === -1) { wizPadSlot(d); return; }
    if (wiz.focus === 0) { var i = WIZ_ORDER.indexOf(wiz.model); wiz.model = WIZ_ORDER[(i + d + WIZ_ORDER.length) % WIZ_ORDER.length]; paintWizard(); return; }
    if (wiz.focus > WIZ.length) { wiz.focus = Math.max(WIZ.length + 1, Math.min(WIZ.length + WIZ_ACTS.length, wiz.focus + d)); paintWizard(); return; }
    wizMove(d);
  }
  function wizOk() {
    if (!wiz) return;
    if (wiz.focus >= 1 && wiz.focus <= WIZ.length) {
      wiz.capture = WIZ[wiz.focus - 1][0];
      wiz.wait = true;            // espera soltar tudo antes de ler o botão novo
      paintWizard();
      return;
    }
    var act = wiz.focus > WIZ.length ? WIZ_ACTS[wiz.focus - WIZ.length - 1][0] : null;
    if (act === "save") return wizardSave();
    if (act === "reset") return wizardReset();
    if (act === "cancel") return closeWizard(wiz.changed ? "Alterações descartadas" : "Nada foi alterado");
  }
  // VOLTAR: cancela a leitura do botão, ou fecha sem salvar
  function wizBack() {
    if (!wiz) return;
    if (wiz.capture !== null) { wiz.capture = null; paintWizard("Troca cancelada"); return; }
    closeWizard(wiz.changed ? "Alterações descartadas" : null);
  }

  function anyActive(p, rest) {
    for (var i = 0; i < p.buttons.length; i++) if (p.buttons[i].pressed || p.buttons[i].value > 0.5) return true;
    if (rest) for (var j = 0; j < p.axes.length; j++) if (Math.abs(p.axes[j] - (rest[j] || 0)) > 0.4) return true;
    return false;
  }

  function wizardPoll(pads) {
    if (!wiz) return;
    var list = pads.filter(function (p) { return p.index === wiz.pad; });
    if (!list.length) {
      if (!pads.length) { closeWizard("O joystick foi desconectado"); return; }
      wizSelectPad(pads[0]); paintWizard("O controle foi desconectado. Configurando o controle 1."); return;
    }
    var p = list[0];
    // a lista de controles conectados mudou: atualiza as abas
    var sig = pads.map(function (q) { return q.index; }).join(",");
    if (sig !== wiz.sig) { wiz.sig = sig; if (wiz.capture === null) paintWizard(); }
    // apertou um botão em outro controle (fora da leitura): passa a configurar aquele
    if (wiz.capture === null) {
      for (var o = 0; o < pads.length && o < MAXP; o++) {
        var q = pads[o];
        if (q.index === wiz.pad) continue;
        var act = false;
        for (var bi = 0; bi < q.buttons.length; bi++) if (q.buttons[bi].pressed) act = true;
        if (act && !wiz.others[q.index]) { wiz.others[q.index] = true; wizSelectPad(q); paintWizard("Configurando o controle " + (o + 1) + " (" + padName(q) + ")."); return; }
        if (!act) wiz.others[q.index] = false;
      }
    }
    if (wiz.wait) {   // espera soltar tudo e guarda a posição de repouso dos eixos
      if (!anyActive(p, wiz.rest)) { wiz.wait = false; wiz.rest = p.axes.slice(); }
      return;
    }
    if (wiz.capture === null) {
      // navegando: o próprio joystick também anda pela tela (com os botões atuais)
      var st = readPad(p), nav = wiz.nav;
      var hit = function (k) { return st[k] && !nav[k]; };
      if (hit(BTN.UP)) wizMove(-1);
      else if (hit(BTN.DOWN)) wizMove(1);
      else if (hit(BTN.LEFT)) wizSide(-1);
      else if (hit(BTN.RIGHT)) wizSide(1);
      else if (hit(BTN.B) || hit(BTN.START)) { wiz.nav = st; wizOk(); return; }
      else if (hit(BTN.A) || hit(BTN.Y) || hit("menu")) { wiz.nav = st; wizBack(); return; }
      wiz.nav = st;
      return;
    }
    // lendo o botão novo para a peça escolhida
    var tok = null, i;
    for (i = 0; i < p.buttons.length && !tok; i++) if (p.buttons[i].pressed || p.buttons[i].value > 0.5) tok = "b" + i;
    var rest = wiz.rest || [];
    for (i = 0; i < p.axes.length && !tok; i++) {
      var v = p.axes[i], r = rest[i] || 0;
      if (Math.abs(v - r) > 0.5) tok = (Math.abs(v) > 0.9 && Math.abs(r) < 0.2) ? "a" + i + (v > 0 ? "+" : "-") : "a" + i + "=" + v.toFixed(2);
    }
    if (!tok) return;
    // o mesmo botão em outra peça: tira de lá (troca)
    var moved = "";
    for (var b in wiz.map) if (wiz.map[b] === tok && +b !== wiz.capture) {
      delete wiz.map[b];
      WIZ.forEach(function (st2) { if (String(st2[0]) === b) moved = wizLabel(st2); });
    }
    wiz.map[wiz.capture] = tok;
    wiz.capture = null;
    wiz.changed = true;
    wiz.wait = true;
    wiz.nav = readPad(p);
    if (wiz.focus < WIZ.length) wiz.focus++;          // já vai para a próxima peça (sem configurar sozinho)
    paintWizard(moved ? "Esse botão estava em " + moved + " — troquei." : "Pronto! Escolha outra peça ou Salvar.");
  }

  function wizardSave() {
    try { localStorage.setItem(padMapKey({ id: wiz.padId }), JSON.stringify(wiz.map)); } catch (e) {}
    mapCache = {};
    // o modelo escolhido também vale para as dicas de botões na lateral
    if (/^(snes|xbox|ps)$/.test(wiz.model)) { try { localStorage.setItem("playweb.padmodel", wiz.model); } catch (e) {} }
    closeWizard("🎮 " + wiz.padName + " configurado (" + WIZ_MODELS[wiz.model].n + ")!");
  }

  function wizardReset() {
    try { localStorage.removeItem(padMapKey({ id: wiz.padId })); } catch (e) {}
    mapCache = {};
    closeWizard("Botões de " + wiz.padName + " voltaram ao padrão");
  }

  // ====================================================================
  // Informações da TV (canto da tela)
  // ====================================================================
  function capability(key) {
    try { var v = tizen.systeminfo.getCapability(key); return v === "" ? null : v; } catch (e) { return null; }
  }

  function gpuName() {
    try {
      var gl = document.createElement("canvas").getContext("webgl");
      if (!gl) return null;
      var ext = gl.getExtension("WEBGL_debug_renderer_info");
      var r = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
      if (!r) return null;
      var m = r.match(/^ANGLE \((.*)\)$/);
      if (m) { var parts = m[1].split(", "); r = parts[1] || parts[0]; }
      return r.replace(/\s*\(0x[0-9a-f]+\)/i, "").replace(/\s*Direct3D.*$/, "").replace(/\s*OpenGL.*$/, "").trim();
    } catch (e) { return null; }
  }

  function deviceInfo() {
    var d = {}, ua = navigator.userAgent;
    if (window.webapis && webapis.productinfo) {
      try { d.model = webapis.productinfo.getRealModel(); } catch (e) {}
      try { d.model = d.model || webapis.productinfo.getModel(); } catch (e) {}
      try { d.firmware = webapis.productinfo.getFirmware(); } catch (e) {}
    }
    if (IS_TIZEN && tizen.systeminfo) {
      d.model = d.model || capability("http://tizen.org/system/model_name");
      d.processor = capability("http://tizen.org/system/platform.processor");
      d.platform = capability("http://tizen.org/system/platform.name");
      d.arch = capability("http://tizen.org/feature/platform.core.cpu.arch");
      d.freq = capability("http://tizen.org/feature/platform.core.cpu.frequency");
      d.tizen = capability("http://tizen.org/feature/platform.version");
      try { d.ram = tizen.systeminfo.getTotalMemory(); } catch (e) {}
    }
    var t = ua.match(/Tizen\s*([\d.]+)/i);
    d.tizen = d.tizen || (t && t[1]);
    var cores = navigator.hardwareConcurrency;
    if (!d.arch) d.arch = /aarch64|arm64/i.test(ua) ? "ARM 64 bits" : /arm/i.test(ua) ? "ARM" : null;
    if (!d.ram && navigator.deviceMemory) d.ram = navigator.deviceMemory * 1073741824;
    d.gpu = gpuName();

    var line1 = d.model ? "Samsung " + d.model : (IS_TIZEN || /SMART-TV|Tizen/i.test(ua) ? "TV Samsung" : "Navegador");
    var cpu = [];
    if (d.processor) cpu.push(d.processor);
    if (d.arch) cpu.push(String(d.arch).replace(/^armv/i, "ARMv"));
    if (cores) cpu.push(cores + (cores === 1 ? " núcleo" : " núcleos"));
    if (d.freq) cpu.push((d.freq / 1000).toFixed(1).replace(".", ",") + " GHz");
    var line2 = cpu.length ? "Processador: " + cpu.join(" · ") : "";
    var extra = [];
    if (d.tizen) extra.push("Tizen " + d.tizen);
    if (d.gpu) extra.push("GPU " + d.gpu);
    if (d.ram) extra.push("RAM " + (d.ram / 1073741824).toFixed(1).replace(".", ",") + " GB");
    return { line1: line1, line2: line2, line3: extra.join(" · ") };
  }

  function showDeviceInfo() {
    var i = deviceInfo();
    $("tv-model").textContent = i.line1;
    $("tv-cpu").textContent = i.line2;
    var v = String(window.PLAYWEB_V || "");
    $("tv-extra").textContent = i.line3 + (v.length === 12 ? " · versão " + v.slice(6, 8) + "/" + v.slice(4, 6) + " " + v.slice(8, 10) + ":" + v.slice(10) : "");
    updatePadBadge(connectedPads());
  }

  // ====================================================================
  // Receber jogos pelo celular (QR Code + conexão direta WebRTC/PeerJS)
  // ====================================================================
  var SITE_URL = "https://matheuslmsilva.github.io/playweb-32/";
  var phone = null;

  function loadScript(src) {
    return new Promise(function (res, rej) {
      var s = document.createElement("script");
      // versão do site no endereço: a TV não usa um arquivo antigo guardado
      if (window.PLAYWEB_V && !/^https?:/.test(src)) src += (src.indexOf("?") < 0 ? "?" : "&") + "v=" + window.PLAYWEB_V;
      s.src = src; s.onload = res; s.onerror = rej;
      document.head.appendChild(s);
    });
  }

  function sendUrl(code) {
    var base = /^https?:$/.test(location.protocol) ? location.href.replace(/[#?].*$/, "").replace(/[^/]*$/, "") : SITE_URL;
    return base + "enviar.html#" + code;
  }

  function newCode() {
    var A = "ABCDEFGHJKMNPQRSTUVWXYZ23456789", c = "";
    for (var i = 0; i < 6; i++) c += A.charAt(Math.floor(Math.random() * A.length));
    return c;
  }

  function phoneStatus(text, kind) {
    var el = $("phone-status");
    el.textContent = text;
    el.className = "phone-status " + (kind || "");
  }

  // ---------------- onde salvar os jogos recebidos ----------------
  var usbDrives = [];
  function destPref() { try { return localStorage.getItem("playweb.dest") === "usb" ? "usb" : "tv"; } catch (e) { return "tv"; } }
  function destActual() { return destPref() === "usb" && IS_TIZEN && usbDrives.length ? "usb" : "tv"; }
  function paintDest() {
    var d = destActual(), usbOk = IS_TIZEN && usbDrives.length > 0;
    $("dest-tv").classList.toggle("on", d === "tv");
    $("dest-usb").classList.toggle("on", d === "usb");
    $("dest-usb").classList.toggle("off", !usbOk);
    $("dest-usb").textContent = usbOk ? "Pen drive" + (usbDrives.length > 1 ? " (" + usbDrives[0] + ")" : "") : "Pen drive";
    $("dest-note").textContent = !IS_TIZEN ? "Salvar no pen drive só funciona no app instalado na TV." :
      !usbOk ? "Conecte um pen drive para poder salvar nele." :
      d === "usb" ? "Os jogos vão para a pasta PS1 do pen drive." : "";
  }
  function toggleDest(dir) {
    if (!IS_TIZEN || !usbDrives.length) { paintDest(); toast(IS_TIZEN ? "Nenhum pen drive conectado" : "Pen drive só no app instalado na TV", 2500); return; }
    try { localStorage.setItem("playweb.dest", dir > 0 ? "usb" : "tv"); } catch (e) {}
    paintDest();
  }
  function refreshDrives() {
    if (!IS_TIZEN) { usbDrives = []; return Promise.resolve(); }
    return tizenStorages().then(function (list) { usbDrives = list.map(function (s) { return s.label; }); });
  }

  // grava o jogo na pasta SNES do pen drive (app instalado)
  function saveToUsb(name, u8) {
    return new Promise(function (resolve, reject) {
      var label = usbDrives[0];
      try {
        tizen.filesystem.resolve(label, function (root) {
          var dir;
          try { dir = root.resolve("PS1"); } catch (e) { try { dir = root.createDirectory("PS1"); } catch (e2) { return reject(e2); } }
          var path = dir.fullPath + "/" + name;
          try { dir.deleteFile(path, function () { write(); }, function () { write(); }); } catch (e) { write(); }
          function write() {
            // API nova (Tizen 5.0+)
            try {
              if (tizen.filesystem.openFile) {
                var fh = tizen.filesystem.openFile(path, "w");
                fh.writeData(u8); fh.close();
                return resolve();
              }
            } catch (e) { /* cai para a API antiga */ }
            try {
              var file = dir.createFile(name);
              file.openStream("w", function (fs) {
                try {
                  for (var off = 0; off < u8.length; off += 65536) {
                    fs.writeBytes(Array.prototype.slice.call(u8.subarray(off, Math.min(u8.length, off + 65536))));
                  }
                  fs.close(); resolve();
                } catch (e) { reject(e); }
              }, reject);
            } catch (e) { reject(e); }
          }
        }, reject, "rw");
      } catch (e) { reject(e); }
    });
  }

  function openPhone() {
    state.view = "phone";
    refreshDrives().then(paintDest);
    paintDest();
    $("phone").hidden = false;
    $("phone-qr").innerHTML = "";
    $("phone-code").textContent = "······";
    $("phone-url").textContent = "";
    $("phone-list").innerHTML = "";
    phone = { received: 0 };
    if (!window.RTCPeerConnection && !window.webkitRTCPeerConnection) {
      phoneStatus("O navegador desta TV não suporta receber arquivos do celular.", "err");
      return;
    }
    phoneStatus("Preparando…");
    var libs = window.Peer && window.qrcode ? Promise.resolve() :
      Promise.all([loadScript("lib/peerjs.min.js"), loadScript("lib/qrcode.js")]);
    libs.then(startPeer, function () { phoneStatus("Não consegui carregar os arquivos de conexão.", "err"); });
  }

  function startPeer() {
    if (!phone) return;
    var code = newCode();
    var peer = newPeer("playweb-tv-" + code);
    phone.peer = peer;
    peer.on("open", function () {
      if (!phone || phone.peer !== peer) return;
      var url = sendUrl(code);
      var qr = qrcode(0, "M");
      qr.addData(url);
      qr.make();
      $("phone-qr").innerHTML = qr.createSvgTag({ cellSize: 6, margin: 3, scalable: true });
      $("phone-code").textContent = code;
      $("phone-url").textContent = url.replace(/^https?:\/\//, "").replace(/#.*$/, "") + "  ·  código " + code;
      phoneStatus("Aguardando o celular…");
    });
    peer.on("connection", function (conn) { handlePhoneConn(conn); });
    peer.on("error", function (err) {
      if (!phone || phone.peer !== peer) return;
      if (err.type === "unavailable-id") { try { peer.destroy(); } catch (e) {} startPeer(); return; }
      if (err.type === "browser-incompatible") phoneStatus("O navegador desta TV não suporta receber arquivos do celular.", "err");
      else if (err.type === "network" || err.type === "server-error" || err.type === "socket-error")
        phoneStatus("Sem conexão com a internet. Confira o Wi-Fi da TV.", "err");
      else phoneStatus("Erro: " + (err.type || err), "err");
    });
    peer.on("disconnected", function () { try { if (phone && phone.peer === peer) peer.reconnect(); } catch (e) {} });
  }

  // O celular manda um jogo por vez: { t: "set" } abre, cada arquivo vem em "start" + pedaços + "end", "done" fecha
  function handlePhoneConn(conn) {
    var set = null, cur = null;
    function limpa() { set = null; cur = null; }
    function erro(msg) { if (set) set.row.textContent = set.name + " — " + msg; try { conn.send({ t: "fail", id: set && set.id, msg: msg }); } catch (e) {} limpa(); }
    conn.on("open", function () { phoneStatus("Celular conectado ✓ — escolha os jogos no celular", "ok"); });
    conn.on("data", function (d) {
      if (d instanceof ArrayBuffer || (d && d.byteLength !== undefined && !d.t)) {
        if (!cur) return;
        var u = d.buffer ? new Uint8Array(d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength)) : new Uint8Array(d);
        cur.got += u.length; set.got += u.length;
        if (cur.got > cur.size) return erro("chegou errado");
        cur.parts.push(u); cur.mem += u.length;
        if (cur.mem > 8388608) { cur.parts = [new Blob(cur.parts)]; cur.mem = 0; }   // tira os pedaços da memória
        var pc = Math.floor(set.got / set.size * 100);
        if (pc !== set.pc) { set.pc = pc; set.row.textContent = set.name + " — " + pc + "%"; }
        return;
      }
      if (!d || typeof d !== "object") return;
      if (d.t === "drive" && d.token) { driveFromPhone(d); return; }
      if (d.t === "hello") {
        var model = $("tv-model") ? $("tv-model").textContent : "";
        conn.send({ t: "hi", tv: (/Samsung/.test(model) ? model : "TV") + (destActual() === "usb" ? " (salvando no pen drive)" : "") });
      } else if (d.t === "set") {
        var li = document.createElement("li");
        $("phone-list").insertBefore(li, $("phone-list").firstChild);
        set = { id: d.id, name: String(d.name || "jogo").slice(0, 200), size: +d.size || 0, got: 0, files: [], row: li, pc: -1 };
        if (!(set.size > 0 && set.size <= 4 * 1073741824)) { erro("recusado"); return; }
        li.textContent = set.name + " — 0%";
        phoneStatus("Recebendo " + set.name + "…", "ok");
      } else if (d.t === "start" && set) {
        if (!ROM_EXT.test(d.name || "") || !(d.size > 0)) return erro("arquivo recusado");
        cur = { name: String(d.name).split(/[\\\/]/).pop(), size: +d.size, got: 0, parts: [], mem: 0 };
      } else if (d.t === "end" && cur) {
        if (cur.got !== cur.size) return erro("chegou incompleto");
        set.files.push({ name: cur.name, size: cur.size, blob: new Blob(cur.parts) });
        cur = null;
      } else if (d.t === "done" && set) {
        var f = set, toUsb = destActual() === "usb";
        limpa();
        f.row.textContent = f.name + " — salvando…";
        groupFiles(f.files).then(function (r) {
          if (!r.games.length) throw new Error(r.errs[0] || "nenhum jogo");
          if (toUsb) return f.files.reduce(function (p, x) {
            return p.then(function () { return readAsBuffer(x.blob); }).then(function (b) { return saveToUsb(x.name, new Uint8Array(b)); });
          }, Promise.resolve());
          return r.games.reduce(function (p, g) { return p.then(function () { return romsPut(g); }); }, Promise.resolve());
        }).then(function () {
          f.row.textContent = f.name + (toUsb ? " — salvo no pen drive ✓" : " — salvo ✓");
          f.row.className = "ok";
          Conquistas.unlock("send");
          if (phone) phone.received++;
          conn.send({ t: "saved", id: f.id, where: toUsb ? "usb" : "tv" });
          phoneStatus("Jogo recebido! Pode mandar mais ou apertar VOLTAR.", "ok");
        }, function () {
          f.row.textContent = f.name + (toUsb ? " — não deu para gravar no pen drive" : " — sem espaço na TV");
          conn.send({ t: "fail", id: f.id, msg: toUsb ? "o pen drive não aceitou (protegido ou cheio?)" : "sem espaço na TV" });
        });
      }
    });
    conn.on("close", function () { if (phone) phoneStatus("Celular desconectado. Aponte a câmera de novo para conectar.", ""); });
  }

  function closePhone() {
    $("phone").hidden = true;
    state.view = "launcher";
    var got = phone ? phone.received : 0;
    if (phone && phone.peer) { try { phone.peer.destroy(); } catch (e) {} }
    phone = null;
    padPrev = {};
    if (got) { toast(got === 1 ? "1 jogo adicionado" : got + " jogos adicionados", 2200); refresh(true); }
    if (state.phoneDrive) { state.phoneDrive = false; openDrive(); }
  }

  // ====================================================================
  // Celular como controle (QR Code + conexão direta com PeerJS)
  // ====================================================================
  var ctrl = { peer: null, conns: [], states: [], code: null, ready: false };

  function ctrlEnabled() { try { return localStorage.getItem("playweb.ctrl") === "1"; } catch (e) { return false; } }
  function ctrlCode() {
    var c = null;
    try { c = localStorage.getItem("playweb.ctrlcode"); } catch (e) {}
    if (!c || !/^[A-Z2-9]{6}$/.test(c)) {
      c = newCode();
      try { localStorage.setItem("playweb.ctrlcode", c); } catch (e) {}
    }
    return c;
  }
  function ctrlCount() { return ctrl.conns.filter(Boolean).length; }

  function startCtrl() {
    if (ctrl.peer && !ctrl.peer.destroyed) return Promise.resolve();
    if (!window.RTCPeerConnection && !window.webkitRTCPeerConnection) {
      pairStatus("O navegador desta TV não suporta conexão com o celular.", "err");
      return Promise.resolve();
    }
    var libs = (window.Peer || window.peerjs) ? Promise.resolve() : loadScript("lib/peerjs.min.js");
    return libs.then(function () {
      ctrl.code = ctrlCode();
      ctrl.ready = false;
      var peer = newPeer("playweb-pad-" + ctrl.code);
      ctrl.peer = peer;
      peer.on("open", function () { ctrl.ready = true; pairPaint(); });
      peer.on("connection", ctrlConn);
      peer.on("error", function (err) {
        if (err.type === "unavailable-id") {
          // a sessão anterior (antes de recarregar) ainda está registrada: tenta de novo
          try { peer.destroy(); } catch (e) {}
          ctrl.peer = null;
          pairStatus("Preparando…");
          setTimeout(function () { if (ctrlEnabled()) startCtrl(); }, 3000);
          return;
        }
        if (/network|server-error|socket/.test(err.type || "")) pairStatus("Sem conexão com a internet. Confira o Wi-Fi da TV.", "err");
      });
      peer.on("disconnected", function () {
        setTimeout(function () { try { if (!peer.destroyed) peer.reconnect(); } catch (e) {} }, 2000);
      });
    }, function () { pairStatus("Não consegui carregar os arquivos de conexão.", "err"); });
  }

  function ctrlConn(conn) {
    conn.on("open", function () {
      var want = conn.metadata && +conn.metadata.player;
      var slot;
      if (want >= 1 && want <= MAXP) {
        slot = want - 1;
        var prev = ctrl.conns[slot];
        if (prev && prev !== conn) { ctrl.conns[slot] = null; try { prev.close(); } catch (e) {} }
      } else {
        slot = ctrl.conns.indexOf(null);
        if (slot < 0) slot = ctrl.conns.length;
      }
      if (slot >= MAXP) { try { conn.close(); } catch (e) {} return; }
      ctrl.conns[slot] = conn;
      ctrl.states[slot] = {};
      try { conn.send({ t: "hi", player: slot + 1 }); } catch (e) {}
      toast("📱 Celular conectado — jogador " + (slot + 1), 2500);
      state.padBadgeDirty = true;
      pairPaint();
      // fecha sozinho quando os dois jogadores estiverem conectados
      if (state.view === "pair" && ctrl.conns[0] && ctrl.conns[1]) setTimeout(function () { if (state.view === "pair") closePair(); }, 2000);
      conn.on("data", function (d) {
        if (d && d.t === "skin") {
          ctrl.skins = ctrl.skins || [];
          ctrl.skins[slot] = d.s;
          if (state.view === "game" && state.current) buildSideHelp(state.current);
          return;
        }
        if (!d || d.t !== "pad") return;
        var st = {};
        for (var b = 0; b < 16; b++) if (d.m & (1 << b)) st[b] = true;
        if (d.menu) st.menu = true;
        ctrl.states[slot] = st;
      });
      conn.on("close", function () {
        if (ctrl.conns[slot] !== conn) return;
        ctrl.conns[slot] = null;
        ctrl.states[slot] = null;
        toast("Celular do jogador " + (slot + 1) + " desconectado", 2200);
        state.padBadgeDirty = true;
        pairPaint();
      });
    });
  }

  function stopCtrl() {
    try { localStorage.setItem("playweb.ctrl", "0"); } catch (e) {}
    ctrl.conns.forEach(function (c) { try { if (c) c.close(); } catch (e) {} });
    ctrl.conns = []; ctrl.states = [];
    try { if (ctrl.peer) ctrl.peer.destroy(); } catch (e) {}
    ctrl.peer = null;
    state.padBadgeDirty = true;
  }

  // ---------------- tela do QR Code do controle ----------------
  function pairStatus(text, kind) {
    var el = $("pair-status"); if (!el) return;
    el.textContent = text; el.className = "phone-status " + (kind || "");
  }
  function pairPaint() {
    if ($("pair").hidden) return;
    for (var p = 1; p <= MAXP; p++) {
      var on = !!ctrl.conns[p - 1];
      $("slot-" + p).classList.toggle("on", on);
      $("pair-st-" + p).textContent = on ? "Conectado ✓" : "Aguardando…";
    }
    if (!ctrl.ready || !window.qrcode) { pairStatus("Preparando…"); return; }
    var url = sendUrl(ctrl.code).replace("enviar.html", "controle.html");
    if (!state.pairQr) {
      for (var q = 1; q <= MAXP; q++) {
        var qr = qrcode(0, "M"); qr.addData(url + "-" + q); qr.make();
        $("pair-qr-" + q).innerHTML = qr.createSvgTag({ cellSize: 6, margin: 3, scalable: true });
      }
      state.pairQr = true;
    }
    $("pair-code").textContent = ctrl.code;
    $("pair-url").textContent = url.replace(/^https?:\/\//, "").replace(/#.*$/, "");
    var n = ctrlCount();
    pairStatus(n === 0 ? "Aguardando os celulares…" : (n === 1 ? "1 celular conectado" : n + " celulares conectados") +
      (n >= MAXP ? " — bom jogo!" : " — conecte mais ou aperte VOLTAR para jogar"), n ? "ok" : "");
  }
  function openPair(from) {
    state.pairFrom = from;
    state.view = "pair";
    $("menu").hidden = true;
    $("pair").hidden = false;
    state.pairQr = false;
    for (var qq = 1; qq <= MAXP; qq++) $("pair-qr-" + qq).innerHTML = "";
    $("pair-code").textContent = "······";
    try { localStorage.setItem("playweb.ctrl", "1"); } catch (e) {}
    var libs = window.qrcode ? Promise.resolve() : loadScript("lib/qrcode.js");
    libs.then(startCtrl).then(pairPaint);
  }
  function closePair() {
    $("pair").hidden = true;
    padPrev = {};
    if (state.pairFrom === "menu") { state.view = "menu"; $("menu").hidden = false; }
    else state.view = "launcher";
  }

  // ====================================================================
  // Conquistas: verificação, aviso na tela e tela de conquistas
  // ====================================================================
  var achTimer = null;
  function startAchTimer() {
    clearInterval(achTimer);
    state.usedPad = state.usedPhone = state.usedCoop = false;
    achTimer = setInterval(function () {
      if (state.view !== "game" || document.hidden) return;
      Conquistas.tick(0.5, {
        crt: crtOn(),
        phones: state.usedPhone,
        pads: state.usedPad,
        coop: state.usedCoop || online()
      });
    }, 500);
  }

  var achQueue = [], achShowing = false;
  function showAch(d) {
    achQueue.push(d);
    if (!achShowing) nextAch();
  }
  function nextAch() {
    var d = achQueue.shift();
    if (!d) { achShowing = false; $("ach-toast").hidden = true; return; }
    achShowing = true;
    $("ach-toast-t").textContent = d.t;
    $("ach-toast-d").textContent = d.d;
    $("ach-toast-s").textContent = d.label || "Conquista desbloqueada";
    var img = $("ach-toast-img");
    img.hidden = !d.img; $("ach-toast-star").hidden = !!d.img;
    if (d.img) img.src = d.img;
    var el = $("ach-toast");
    el.hidden = true; void el.offsetWidth; el.hidden = false;   // reinicia a animação
    setTimeout(nextAch, 4200);
  }

  function openAch(from) {
    state.achFrom = from;
    state.view = "ach";
    $("menu").hidden = true;
    $("ach").hidden = false;
    $("ach-count").textContent = "★ " + Conquistas.count() + " de " + Conquistas.defs.length;
    var html = '<div class="ach-inner" id="ach-inner"><div class="ach-grid">';
    Conquistas.defs.forEach(function (d) {
      html += '<div class="ach-item' + (Conquistas.isUnlocked(d.id) ? " on" : "") + '"><i>★</i><div><b>' + d.t + "</b><span>" + d.d + "</span></div></div>";
    });
    $("ach-list").innerHTML = html + "</div></div>";
    state.achScroll = 0;
    scrollAch(0);
  }
  function scrollAch(dir) {
    var inner = $("ach-inner"), box = $("ach-list");
    if (!inner) return;
    var max = Math.max(0, inner.offsetHeight - box.clientHeight);
    state.achScroll = Math.max(0, Math.min(max, (state.achScroll || 0) + dir * box.clientHeight * 0.5));
    inner.style.transform = "translateY(" + (-state.achScroll) + "px)";
  }
  function closeAch() {
    $("ach").hidden = true;
    padPrev = {};
    if (state.achFrom === "menu") { state.view = "menu"; $("menu").hidden = false; }
    else { state.view = "launcher"; renderGrid(); }
  }

  // ====================================================================
  // Capas dos jogos (coleção pública libretro-thumbnails)
  // ====================================================================
  var COVER_BASE = "https://raw.githubusercontent.com/libretro-thumbnails/Sony_-_PlayStation/master/Named_Boxarts/";
  var COVERS = null, COVER_KEYS = null, coverCache = {};

  function loadCovers() {
    return new Promise(function (resolve) {
      try {
        var x = new XMLHttpRequest();
        x.open("GET", "covers.json", true);
        x.onload = function () {
          try { COVERS = JSON.parse(x.responseText); COVER_KEYS = Object.keys(COVERS); } catch (e) { COVERS = null; }
          resolve();
        };
        x.onerror = function () { resolve(); };
        x.send();
      } catch (e) { resolve(); }
    });
  }

  function normTitle(t) {
    t = String(t || "").replace(/\s*[\(\[][^\)\]]*[\)\]]/g, "").toLowerCase().replace(/&/g, " and ").replace(/_/g, " ");
    var m = t.match(/^(.*), (the|a|an)( - .*)?$/);
    if (m) t = m[1] + (m[3] || "");
    t = t.replace(/^(the|a|an) /, "");
    return t.replace(/[^a-z0-9]/g, "");
  }

  function bigrams(s) { var o = {}; for (var i = 0; i < s.length - 1; i++) { var b = s.substr(i, 2); o[b] = (o[b] || 0) + 1; } return o; }
  function dice(a, b) {
    if (a.length < 2 || b.length < 2) return 0;
    var A = bigrams(a), B = bigrams(b), inter = 0, na = a.length - 1, nb = b.length - 1;
    for (var k in A) if (B[k]) inter += Math.min(A[k], B[k]);
    return 2 * inter / (na + nb);
  }

  // resultado da busca de capa guardado na TV (a busca por nome parecido é pesada com muitos jogos)
  var fcMemo = null, fcDirty = null;
  function findCover(title) {
    if (!COVERS) return null;
    if (!fcMemo) { try { fcMemo = JSON.parse(localStorage.getItem("playweb.fc") || "{}"); } catch (e) { fcMemo = {}; } }
    var mk = normTitle(title);
    if (mk in fcMemo) return fcMemo[mk] || null;
    var r = findCoverSlow(title);
    fcMemo[mk] = r || 0;
    clearTimeout(fcDirty);
    fcDirty = setTimeout(function () { try { localStorage.setItem("playweb.fc", JSON.stringify(fcMemo)); } catch (e) {} }, 1500);
    return r;
  }
  function findCoverSlow(title) {
    var k = normTitle(title);
    if (k.length < 3) return null;
    if (COVERS[k]) return COVERS[k];
    // começa igual (ex.: "legendofzelda" → "legendofzeldaalinktothepast"): pega o mais curto
    var pref = null;
    if (k.length >= 8) for (var i = 0; i < COVER_KEYS.length; i++) {
      var c = COVER_KEYS[i];
      if (c.indexOf(k) === 0 && (!pref || c.length < pref.length)) pref = c;
    }
    if (pref) return COVERS[pref];
    // nome parecido (erros de digitação, abreviações)
    var best = null, bs = 0;
    for (var j = 0; j < COVER_KEYS.length; j++) {
      var key = COVER_KEYS[j];
      if (key.charAt(0) !== k.charAt(0) || Math.abs(key.length - k.length) > 12) continue;
      var s = dice(k, key);
      if (s > bs) { bs = s; best = key; }
    }
    return bs >= 0.8 ? COVERS[best] : null;
  }


  function coverName(g) {
    var key = gameKey(g);
    if (coverCache[key] !== undefined) return coverCache[key];
    var saved = null;
    try { saved = localStorage.getItem("playweb.cover." + key); } catch (e) {}
    var name = saved || findCover(g.title || g.name);
    coverCache[key] = name || null;
    return coverCache[key];
  }

  function coverUrl(g) { var n = coverName(g); return n ? COVER_BASE + encodeURIComponent(n).replace(/%2C/g, ",") + ".png" : null; }

  function putCover(label, url) {
    if (!url || !label) return;
    var img = new Image();
    img.className = "cover";
    img.alt = "";
    img.onload = function () { label.classList.add("has-cover"); };
    img.onerror = function () { if (img.parentNode) img.parentNode.removeChild(img); };
    img.src = url;
    label.appendChild(img);
  }

  // ====================================================================
  // Painel do jogo (lado direito da lista)
  // ====================================================================
  var ACTION_INFO = {};
  var detKey = null;

  function showDetails(g) {
    if (!g) return;
    var key = g.action ? "action:" + g.action : gameKey(g);
    var lab = $("det-label");
    var cn = g.action ? null : coverName(g);
    var title = cn ? cleanTitle(cn).title : g.title;

    if (detKey !== key) {
      detKey = key;
      var old = lab.querySelector("img.cover"); if (old) lab.removeChild(old);
      lab.classList.remove("has-cover");
      lab.style.background = labelBg(g.action ? 250 : hashHue(g.title), g.action);
      setInitial($("det-initial"), g, g.action ? (g.icon || { ach: "★", open: "+" }[g.action] || "+") :
        (g.title.match(/[A-Za-z0-9]/) || ["?"])[0].toUpperCase());
      if (!g.action) putCover(lab, coverUrl(g));
    }
    $("det-title").textContent = title;

    var meta = [];
    if (!g.action) {
      if (g.region) meta.push({ J: "Japão", U: "EUA", USA: "EUA", E: "Europa", Europe: "Europa", Japan: "Japão", B: "Brasil", Brazil: "Brasil", W: "Mundo", World: "Mundo" }[g.region] || g.region);
      if (g.size) meta.push(fmtSize(g.size));
      meta.push(g.source === "usb" ? "Pen drive" : g.source === "pc" ? "PC" : g.source === "drive" ? "☁ Drive" : g.fromDrive ? "Drive ✓" : TV_LIKE ? "Na TV" : "Salvo");
      if (g.last) meta.push("▶ último jogado");
    }
    chips($("det-meta"), meta, "");
    $("det-desc").textContent = g.action ? (g.sideKey && SIDE_INFO[g.sideKey]) || (/^sec:/.test(g.action) ? SIDE_INFO[g.action.slice(4)] + "\n\n" + sectionCount(g.action.slice(4)) + " jogos nesta seção." : "") || ACTION_INFO[g.action] || "" : "";
    $("det-del").hidden = !canDelete(g);
    $("det-desc").hidden = !g.action;
    // jogo: ano · empresa · gênero · jogadores, e a história (Wikipédia)
    $("details").classList.toggle("game", !g.action);
    if (!g.action) {
      var inf = gameInfo(g, cn), pl = playersOf(g), parts = [];
      if (inf) { if (inf[0]) parts.push(inf[0]); if (inf[1]) parts.push(inf[1]); if (inf[2]) parts.push(inf[2]); }
      if (pl >= 2) parts.push("👥 " + pl + " jogadores");
      chips($("det-info"), parts, "hl");
      showStory(g, title);
    } else { $("det-info").textContent = ""; $("det-story").hidden = true; $("det-src").hidden = true; }

  }

  // etiquetas pequenas (ano, gênero, região, tamanho…)
  function chips(box, list, cls) {
    box.innerHTML = "";
    list.forEach(function (t) {
      if (!t) return;
      var sp = document.createElement("span");
      sp.className = "chip-i" + (cls ? " " + cls : "");
      sp.textContent = t;
      box.appendChild(sp);
    });
    box.hidden = !box.children.length;
  }

  // ---------- ano, empresa e gênero (libretro-database) ----------
  var GINFO = null;
  function loadGameInfo() {
    return baixar("gameinfo.json", "text").then(function (t) { try { GINFO = JSON.parse(t); } catch (e) {} }, function () {});
  }
  function gameInfo(g, cn) {
    if (!GINFO) return null;
    return (cn && GINFO[normTitle(cn)]) || GINFO[normTitle(g.title)] || null;
  }

  // ---------- história do jogo (resumo da Wikipédia, guardado na TV) ----------
  var STORY = null, storyTimer = null, storyBusy = false;
  function storyCache() {
    if (!STORY) { try { STORY = JSON.parse(localStorage.getItem("playweb.story") || "{}"); } catch (e) { STORY = {}; } }
    return STORY;
  }
  function storySave() { try { localStorage.setItem("playweb.story", JSON.stringify(STORY)); } catch (e) { STORY = {}; } }
  function showStory(g, title) {
    var k = normTitle(title), c = storyCache()[k], el = $("det-story"), src = $("det-src");
    clearTimeout(storyTimer);
    el.hidden = false;
    if (c && c.x) { el.textContent = c.x; src.hidden = false; src.textContent = "Wikipédia" + (c.l === "en" ? " (em inglês)" : ""); return; }
    src.hidden = true;
    if (c && Date.now() - c.at < 7 * 86400000) { el.hidden = true; return; }   // sem resumo: não ocupa espaço
    el.textContent = "Carregando a história do jogo…";
    // só busca se o foco ficar no jogo (não pesa ao passar rápido pela lista)
    var want = detKey;
    storyTimer = setTimeout(function () {
      fetchStory(title).then(function (r) {
        storyCache()[k] = r ? { x: r.x, l: r.l, t: r.t } : { at: Date.now() };
        storySave();
        if (detKey === want) showStory(g, title);
      });
    }, 650);
  }
  function wikiQuery(lang, q) {
    var url = "https://" + lang + ".wikipedia.org/w/api.php?action=query&format=json&origin=*&redirects=1&generator=search&gsrlimit=4" +
      "&prop=extracts&exintro=1&explaintext=1&exsentences=4&gsrsearch=" + encodeURIComponent(q);
    return baixar(url, "text").then(function (t) {
      var j = JSON.parse(t), pages = j.query && j.query.pages ? j.query.pages : {};
      return Object.keys(pages).map(function (id) { return pages[id]; }).sort(function (a, b) { return (a.index || 0) - (b.index || 0); });
    });
  }
  function fetchStory(title) {
    if (storyBusy) return Promise.resolve(null);
    storyBusy = true;
    var want = normTitle(title);
    function pick(list, lang) {
      var best = null, bs = 0;
      list.forEach(function (p) {
        var n = normTitle(String(p.title || "").replace(/\s*\((jogo eletrônico|videojogo|video game|[^)]*game)\)/i, ""));
        var sc = n === want ? 1 : n.indexOf(want) === 0 || want.indexOf(n) === 0 ? 0.85 : dice(n, want);
        if (sc > bs && p.extract && p.extract.length > 60) { bs = sc; best = p; }
      });
      if (!best || bs < 0.6) return null;
      var x = best.extract.replace(/\s+/g, " ").trim();
      if (x.length > 420) x = x.slice(0, 420).replace(/\s+\S*$/, "") + "…";
      return { x: x, l: lang, t: best.title };
    }
    return wikiQuery("pt", title + " jogo PlayStation").then(function (l) { return pick(l, "pt"); })
      .then(function (r) { return r || wikiQuery("en", title + " PlayStation video game").then(function (l) { return pick(l, "en"); }); })
      .then(function (r) { storyBusy = false; return r; }, function () { storyBusy = false; return null; });
  }

  // ====================================================================
  // Nome do jogador e saudação
  // ====================================================================
  function userName() { try { return (localStorage.getItem("playweb.name") || localStorage.getItem("snestv.name") || "").trim(); } catch (e) { return ""; } }
  function paintGreeting() {
    var n = userName();
    $("greet").textContent = n ? "Seja bem-vindo, " + n + "!" : "Seja bem-vindo!";
  }
  // telas com campo de texto: setas andam entre campo e botões; VERMELHO/VOLTAR = voltar
  function formKey(e, c, ids, onEnter, onBack) {
    var items = ids.map($).filter(function (el) { return el && !el.hidden && el.offsetParent !== null; });
    var a = document.activeElement, i = items.indexOf(a), onBtn = a && a.tagName === "BUTTON";
    if (c === K.BACK || c === K.ESC || c === 65385 || c === K.RED || (onBtn && c === K.BACKSPACE)) {
      e.preventDefault(); onBack(); return true;
    }
    if (c === K.DOWN || (onBtn && c === K.RIGHT)) {
      e.preventDefault();
      state.formNav = Date.now();
      var n = items[Math.min(items.length - 1, i + 1)];
      if (n) n.focus();
      return true;
    }
    if (c === K.UP || (onBtn && c === K.LEFT)) {
      e.preventDefault();
      state.formNav = Date.now();
      var pv = items[Math.max(0, i - 1)];
      if (pv) pv.focus();
      return true;
    }
    if (onBtn && (c === K.ENTER || c === 65376)) { e.preventDefault(); a.click(); return true; }
    return false;
  }
  $("name-ok").addEventListener("click", function () { saveName(); });
  $("name-back").addEventListener("click", function () { if (userName()) closeName(); });
  $("net-join-ok").addEventListener("click", function () { netJoin(); });
  $("net-join-back").addEventListener("click", function () { netEnd(); netShow("home"); });

  function openName() {
    state.view = "name";
    $("name-box").hidden = false;
    var i = $("name-input");
    i.value = userName();
    $("name-back").hidden = !userName();
    setTimeout(function () {
      try { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } catch (e) {}
    }, 80);
  }
  function closeName() {
    state.view = "launcher";              // antes do blur (o blur dispara "change")
    try { $("name-input").blur(); } catch (e) {}
    $("name-box").hidden = true;
    if (state.focus === -1 && !state.items) state.focus = 0;
    setFocus();
  }
  function saveName() {
    var v = $("name-input").value.replace(/\s+/g, " ").replace(/^\s+|\s+$/g, "").slice(0, 20);
    if (!v) { toast("Digite seu nome", 1800); return; }
    try { localStorage.setItem("playweb.name", v); } catch (e) {}
    paintGreeting();
    closeName();
    toast("Bom jogo, " + v + "!", 2200);
  }
  // quando o teclado da TV fecha com "Concluído", o campo dispara "change"
  $("name-input").addEventListener("change", function () {
    // saiu do campo com as setas (para ir aos botões): não salva sozinho
    if (Date.now() - (state.formNav || 0) < 500) return;
    if (state.view === "name" && $("name-input").value.replace(/\s/g, "")) saveName();
  });

  // ====================================================================
  // Jogar online: quem cria a partida roda o jogo e transmite imagem e som (WebRTC);
  // quem entra manda só os botões. Por isso o convidado não precisa do jogo nem de TV potente.
  // ====================================================================
  var NET = null;   // { role, peer, conn, call, code, game, rtt, started, guestPort }

  function netPeerLibs() { return window.Peer || window.peerjs ? Promise.resolve() : loadScript("lib/peerjs.min.js"); }
  function newPeer(id) { var P = window.Peer || window.peerjs.Peer, o = window.PLAYWEB_PEER || {}; return id ? new P(id, o) : new P(o); }
  function netSend(m) { try { if (NET && NET.conn && NET.conn.open) NET.conn.send(m); } catch (e) {} }
  function netSupported() {
    if (window.RTCPeerConnection || window.webkitRTCPeerConnection) return true;
    netStatus("O navegador deste aparelho não tem a conexão direta (WebRTC) que o jogo online usa.", "err");
    return false;
  }
  function netWatch(peer, what) {
    clearTimeout(NET.wd);
    var me = NET;
    me.wd = setTimeout(function () {
      if (NET !== me || me.opened) return;
      netStatus("Não consegui " + what + ". Confira a internet e aperte OK para tentar de novo. Em algumas redes de celular a conexão direta é bloqueada.", "err");
      me.failed = true;
    }, 20000);
  }

  // ---------------- telas ----------------
  function netShow(mode) {
    state.view = "net";
    state.netMode = mode;
    $("net").hidden = false;
    ["home", "pick", "host", "join"].forEach(function (m) { $("net-" + m).hidden = m !== mode; });
    if (mode === "home") { state.netBtn = state.netBtn || 0; paintNetBtns(); }
    if (mode === "pick") paintNetList();
    if (mode === "join") setTimeout(function () { try { $("net-code").focus(); } catch (e) {} }, 80);
  }
  function paintNetBtns() {
    var b = $("net-home").querySelectorAll(".net-btn");
    for (var i = 0; i < b.length; i++) b[i].classList.toggle("focused", i === state.netBtn);
  }
  window.addEventListener("error", function (ev) {
    if (state.view === "net" && state.netMode !== "home") netStatus("Erro: " + (ev.message || "desconhecido"), "err");
  });
  function netStatus(text, kind) { var el = $("net-st-" + state.netMode); if (el) { el.textContent = text; el.className = "phone-status " + (kind || ""); } }
  function openNet() { netShow("home"); }
  function closeNet(keep) {
    $("net").hidden = true;
    var live = NET && NET.live && !NET.started;
    state.view = "launcher";
    if (live) {
      // cancelou o convite feito durante o jogo: volta para o menu do jogo
      netEnd();
      state.view = "menu"; $("menu").hidden = false; padPrev = {};
      return;
    }
    padPrev = {};
    try { $("net-code").blur(); } catch (e) {}
    if (!keep) netEnd();
    $("net-banner").hidden = !state.netPick;
  }
  function netEnd() {
    if (NET) {
      clearInterval(NET.timer); clearTimeout(NET.wd);
      if (NET.role === "host" && NET.started) for (var b = 0; b < 24; b++) netInput(b, 0);
      try { if (NET.call) NET.call.close(); } catch (e) {}
      try { if (NET.conn) NET.conn.close(); } catch (e) {}
      try { if (NET.peer) NET.peer.destroy(); } catch (e) {}
    }
    NET = null;
  }

  // ---------------- anfitrião ----------------
  function netCreate() {
    if (!RODA) { needOther(); return; }
    if (!state.games || !state.games.length) { toast("Coloque um jogo na lista primeiro (pen drive ou celular)", 3500); return; }
    if (state.netIdx == null || state.netIdx >= state.games.length) {
      var f = state.items && state.items[state.focus];
      state.netIdx = Math.max(0, f && !f.action ? state.games.indexOf(f) : 0);
    }
    netShow("pick");
  }
  function paintNetList() {
    var ul = $("net-list");
    if (ul.children.length !== state.games.length) {
      ul.innerHTML = "";
      state.games.forEach(function (g) {
        var li = document.createElement("li"), cn = coverName(g);
        li.innerHTML = "<b></b><span></span>";
        li.querySelector("b").textContent = cn ? cleanTitle(cn).title : g.title;
        li.querySelector("span").textContent = [g.region, g.source === "usb" ? "Pen drive" : g.source === "pc" ? "PC" : "TV"].filter(Boolean).join(" · ");
        ul.appendChild(li);
      });
    }
    var lis = ul.children;
    for (var i = 0; i < lis.length; i++) lis[i].classList.toggle("focused", i === state.netIdx);
    var el = lis[state.netIdx], box = ul.parentNode;
    if (el) {
      if (el.offsetTop < box.scrollTop) box.scrollTop = el.offsetTop;
      else if (el.offsetTop + el.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = el.offsetTop + el.offsetHeight - box.clientHeight;
    }
  }
  function netPickMove(d) {
    var n = state.games.length;
    state.netIdx = (state.netIdx + d + n) % n;
    paintNetList();
  }

  // convidar no meio do jogo (continua de onde está)
  function netInvite() {
    if (online()) { toast("Você já está numa partida online", 2500); return; }
    $("menu").hidden = true;
    netHost(state.current, true);
  }
  // quem é o jogador 1? (útil quando a TV só recebe a imagem e você joga nela)
  function guestPort() { return store("playweb.netport") === "0" ? 0 : 1; }
  function netSwap() { store("playweb.netport", guestPort() ? "0" : "1"); if (NET) NET.guestPort = guestPort(); paintSwap(); }
  function paintSwap() { $("net-swap").innerHTML = "◀ A outra tela joga como: <b>Jogador " + (guestPort() + 1) + "</b> ▶"; }
  $("net-swap").addEventListener("click", netSwap);

  function netHost(g, live) {
    if (!RODA) { needOther(); return; }
    state.netPick = false;
    $("net-banner").hidden = true;
    netEnd();
    netShow("host");
    paintSwap();
    $("net-host-back").textContent = live ? "cancelar e voltar ao jogo" : "cancelar";
    $("net-game").textContent = g.title;
    var code = newCode();
    $("net-code-big").textContent = code;
    netStatus("Conectando ao servidor do jogo online…");
    NET = { role: "host", code: code, game: g, live: !!live, guestPort: guestPort() };
    state.netRetry = function () { netHost(g, live); };
    if (!netSupported()) return;
    var me = NET;
    netPeerLibs().then(function () {
      if (NET !== me) return;
      var peer = newPeer("playweb-net-" + code);
      me.peer = peer;
      netWatch(peer, "criar a partida");
      peer.on("open", function () {
        if (NET !== me) return;
        me.opened = true; clearTimeout(me.wd);
        netStatus("Pronto! Passe o código para o seu amigo.", "ok");
      });
      peer.on("disconnected", function () { setTimeout(function () { try { if (NET === me && !peer.destroyed) peer.reconnect(); } catch (e) {} }, 2000); });
      peer.on("error", function (e) {
        if (NET !== me || me.started) return;
        if (e.type === "unavailable-id") { netHost(g, live); return; }
        clearTimeout(me.wd); me.failed = true;
        netStatus("Sem conexão com o servidor do jogo online (" + e.type + "). Aperte OK para tentar de novo.", "err");
      });
      peer.on("connection", function (conn) {
        if (me.conn) { conn.on("open", function () { conn.send({ t: "full" }); setTimeout(function () { conn.close(); }, 600); }); return; }
        me.conn = conn;
        conn.on("data", netData);
        conn.on("close", function () { if (me.conn === conn) netLost(); });
      });
    })["catch"](function (e) {
      console.error(e);
      if (NET !== me) return;
      me.failed = true;
      netStatus("Não foi possível preparar a partida. Aperte OK para tentar de novo.", "err");
    });
  }

  // ---------------- convidado ----------------
  function netJoin() {
    var code = ($("net-code").value || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (code.length !== 6) { netStatus("O código tem 6 letras/números", "err"); try { $("net-code").focus(); } catch (e) {} return; }
    try { document.activeElement.blur(); } catch (e) {}
    netEnd();
    netStatus("Conectando ao servidor do jogo online…");
    NET = { role: "guest", code: code };
    if (!netSupported()) return;
    // o toque/OK de agora libera o som do vídeo que vai chegar
    var v = $("remoto"); try { v.play()["catch"](function () {}); } catch (e) {}
    var me = NET;
    netPeerLibs().then(function () {
      if (NET !== me) return;
      var peer = newPeer();
      me.peer = peer;
      netWatch(peer, "entrar na partida");
      peer.on("open", function () {
        if (NET !== me || me.conn) return;
        netStatus("Procurando a partida " + code + "…");
        var conn = peer.connect("playweb-net-" + code, { reliable: true, serialization: "json" });
        me.conn = conn;
        conn.on("open", function () {
          me.opened = true; clearTimeout(me.wd);
          conn.send({ t: "hello", name: userName() || "Amigo" });
          netStatus("Conectado! Esperando a imagem do jogo…", "ok");
        });
        conn.on("data", netData);
        conn.on("close", function () { if (me.conn === conn) netLost(); });
      });
      peer.on("call", function (call) {
        if (NET !== me) { call.close(); return; }
        me.call = call;
        call.answer();
        var got = false;
        call.on("stream", function (st) { if (!got) { got = true; netWatchVideo(st, call); } });
      });
      peer.on("error", function (e) {
        if (NET !== me || me.started) return;
        clearTimeout(me.wd);
        netStatus(e.type === "peer-unavailable" ? "Não achei a partida. Confira o código e se a outra tela está mostrando esse código." :
          "Sem conexão com o servidor do jogo online (" + e.type + ")", "err");
      });
    })["catch"](function (e) { console.error(e); if (NET === me) netStatus("Não foi possível conectar.", "err"); });
  }
  // o convidado vê o jogo como se rodasse aqui (mesmo filtro, mesmo menu)
  function netWatchVideo(st, call) {
    var v = $("remoto");
    try { call.peerConnection.getReceivers().forEach(function (r) { r.jitterBufferTarget = 0; r.playoutDelayHint = 0; }); } catch (e) {}
    v.muted = false;
    if ("srcObject" in v) v.srcObject = st; else v.src = URL.createObjectURL(st);
    v.hidden = false;
    state.remote = true;
    state.current = { title: NET.title || "Jogo online", name: "", size: 0 };
    $("launcher").hidden = true; $("game").hidden = false;
    $("game").classList.remove("light", "max");
    netStarted();
    var p = v.play();
    if (p && p["catch"]) p["catch"](function (e) {
      if (e && e.name !== "NotAllowedError") return;
      v.muted = true; try { v.play(); } catch (x) {}
      toast("Som bloqueado pelo navegador: toque na tela ou aperte um botão", 4000);
      var on = function () { v.muted = false; window.removeEventListener("pointerdown", on); window.removeEventListener("keydown", on, true); };
      window.addEventListener("pointerdown", on); window.addEventListener("keydown", on, true);
    });
  }

  // ---------------- mensagens ----------------
  // botões que chegam da outra pessoa: confere tudo antes de usar
  function netInput(b, v) {
    if (typeof b !== "number" || b % 1 || b < 0 || b > 23 || typeof v !== "number" || v !== v) return;
    v = b >= 16 ? Math.max(0, Math.min(32767, Math.round(v))) : v ? 1 : 0;
    var g = gm(); if (!g || !NET) return;
    try { g.functions.simulateInput(NET.guestPort, b, v); } catch (e) {}
  }
  function netData(d) {
    if (!d || !NET || typeof d !== "object") return;
    if (d.t === "ping") { netSend({ t: "pong", s: d.s }); return; }
    if (d.t === "pong") { NET.rtt = Math.max(1, Math.round(performance.now() - d.s)); return; }
    if (NET.role === "host") {
      if (d.t === "in") { if (NET.started) netInput(d.b, d.v); return; }
      if (d.t === "hello") {
        NET.friend = String(d.name || "Amigo").slice(0, 20);
        netSend({ t: "game", title: NET.game.title, host: userName() || "Amigo" });
        if (NET.live) netStream();
        else { netStatus(NET.friend + " conectou. Abrindo o jogo…", "ok"); $("net").hidden = true; startGame(NET.game); }
      }
      return;
    }
    if (d.t === "game") {
      NET.friend = String(d.host || "Amigo").slice(0, 20); NET.title = String(d.title || "").slice(0, 80);
      netStatus(NET.friend + " está abrindo " + NET.title + ". A imagem já vai chegar…", "ok");
    } else if (d.t === "full") { netEnd(); netStatus("Essa partida já tem dois jogadores.", "err"); }
  }

  // anfitrião: manda a imagem e o som do jogo
  function netStream() {
    if (!NET || NET.role !== "host" || !NET.conn || !NET.friend || NET.call || !gm()) return;
    var cv = emu().canvas, st = cv.captureStream(60), vt = st.getVideoTracks()[0];
    try { vt.contentHint = "motion"; } catch (e) {}
    try {
      var al = emu().Module.AL.currentCtx, out = al.audioCtx.createMediaStreamDestination();
      Object.keys(al.sources).forEach(function (k) { if (al.sources[k] && al.sources[k].gain) al.sources[k].gain.connect(out); });
      out.stream.getAudioTracks().forEach(function (t) { st.addTrack(t); });
    } catch (e) { console.warn("som online:", e); }
    var call = NET.peer.call(NET.conn.peer, st), pc = call.peerConnection, me = NET;
    NET.call = call;
    pc.addEventListener("connectionstatechange", function () {
      if (pc.connectionState === "failed" && NET === me) { toast("A conexão com " + me.friend + " caiu", 3500); return; }
      if (pc.connectionState !== "connected") return;
      var s = pc.getSenders().filter(function (x) { return x.track && x.track.kind === "video"; })[0];
      if (!s) return;
      var p = s.getParameters();
      if (!p.encodings || !p.encodings.length) return;
      p.encodings[0].maxBitrate = 4000000; p.encodings[0].maxFramerate = 60;
      p.encodings[0].scaleResolutionDownBy = Math.max(1, cv.height / 480);
      p.degradationPreference = "maintain-framerate";
      s.setParameters(p)["catch"](function () {});
    });
    if (NET.live) { E.play(); }
    netStarted();
    if (NET.live) E.play();
  }
  function netStarted() {
    NET.started = true;
    $("loading").hidden = true;
    $("net").hidden = true;
    state.view = "game";
    padPrev = {};
    armBackGuard();
    $("net-badge").hidden = false;
    var me = NET, host = NET.role === "host", mine = host ? (NET.guestPort ? 1 : 2) : 0;
    toast("Online com " + (NET.friend || "seu amigo") + (mine ? " — você é o Jogador " + mine : ""), 3500);
    Conquistas.unlock("online");
    fitPlayer(); startFps(); buildSideHelp(state.current); startAchTimer(); paintTouch();
    clearInterval(NET.timer);
    NET.timer = setInterval(function () {
      if (NET !== me || !me.conn) return;
      netSend({ t: "ping", s: performance.now() });
      $("net-badge").textContent = "ONLINE · " + (me.rtt ? me.rtt + " ms" : "…");
      paintPlayers();
    }, 1000);
  }
  function netLost() {
    if (!NET) return;
    var was = NET.started, who = NET.friend || "A outra tela", host = NET.role === "host";
    clearInterval(NET.timer);
    if (was && host) {
      // quem tem o jogo continua jogando
      netEnd();
      $("net-badge").hidden = true;
      toast(who + " saiu da partida. O jogo continua.", 4000);
      if (state.current) buildSideHelp(state.current);
    } else if (was) {
      NET.conn = null;
      toast(who + " encerrou a partida", 4000);
      setTimeout(function () { exitGame("Partida encerrada…"); }, 1500);
    } else { NET.conn = null; netStatus("A outra tela desconectou", "err"); }
  }

  // ====================================================================
  // Dicas de botões nas faixas pretas laterais (para quem está começando)
  // ====================================================================
  var GENERIC_HELP = [
    ["dpad", "Direcional"], ["B", "Normalmente pular ou confirmar"], ["A", "Normalmente voltar ou atacar"], ["Y", "Ação"], ["X", "Ação"],
    ["L", "Ombro esquerdo"], ["R", "Ombro direito"], ["L2", "Gatilho esquerdo"], ["R2", "Gatilho direito"], ["Start", "Começar / pausar"], ["Select", "Select"]];

  function sideOn() { var v = store("playweb.side"); return v === null ? perfil().lados : v !== "0"; }

  var PS_CHIP = { A: ["ps-o", "○"], B: ["ps-x", "✕"], X: ["ps-t", "△"], Y: ["ps-s", "□"] };
  function btnChip(b) {
    if (PS_CHIP[b]) return '<i class="chip round psc ' + PS_CHIP[b][0] + '">' + PS_CHIP[b][1] + "</i>";
    if (b === "dpad") return '<i class="chip dpad">✚</i>';
    return '<i class="chip pill">' + (b === "L" ? "L1" : b === "R" ? "R1" : b) + "</i>";
  }

  var REMOTE_ROWS = [
    ["OK ou azul", "B"], ["Vermelho", "A"], ["Amarelo", "Y"], ["Verde", "X"], ["1 e 3", "L1 / R1"], ["4 e 6", "L2 / R2"],
    ["5 ou ▶❚❚", "Start"], ["0", "Select"], ["Setas", "Direcional"], ["VOLTAR", "Menu do jogo"]
  ];
  var PC_ROWS = [
    ["Z", "B"], ["X", "A"], ["A", "Y"], ["S", "X"], ["Q", "L"], ["W", "R"], ["E", "L2"], ["R", "R2"], ["Enter", "Start"], ["Shift", "Select"], ["Setas", "Direcional"], ["Esc", "Menu do jogo"]
  ];
  var XBOX_ROWS = [
    ["A", "B"], ["B", "A"], ["X", "Y"], ["Y", "X"], ["LB", "L"], ["RB", "R"], ["LT", "L2"], ["RT", "R2"], ["☰ Menu", "Start"], ["⧉ Exibir", "Select"],
    ["Analógico", "Direcional"], ["Botão Xbox", "Menu do jogo"]
  ];
  var PS_ROWS = [
    ["OPTIONS", "Start"], ["SHARE", "Select"],
    ["Analógico", "Direcional"], ["Select + Start", "Menu do jogo"]
  ];
  var SNES_ROWS = [
    ["B", "B"], ["A", "A"], ["Y", "Y"], ["X", "X"], ["L", "L"], ["R", "R"], ["START", "Start"], ["SELECT", "Select"],
    ["Direcional", "Direcional"], ["Select + Start", "Menu do jogo"]
  ];
  var PADMODEL_NAMES = { auto: "automático", ps: "PlayStation", xbox: "Xbox", snes: "estilo SNES" };
  function padModel() { try { var v = localStorage.getItem("playweb.padmodel"); return PADMODEL_NAMES[v] ? v : "auto"; } catch (e) { return "auto"; } }

  function buildSideHelp(g) {
    if (!g) return;
    var h = { rows: GENERIC_HELP };
    var L = $("side-left"), R = $("side-right");
    var html = '<div id="side-players" class="side-players"></div><div class="side-h">Botões</div><div class="side-game"></div><ul class="side-list">';
    h.rows.forEach(function () { html += "<li><span></span><em></em></li>"; });
    html += "</ul>";
    L.innerHTML = html;
    L.querySelector(".side-game").textContent = g.title;
    var lis = L.querySelectorAll("li");
    h.rows.forEach(function (r, i) {
      lis[i].querySelector("span").innerHTML = btnChip(r[0]);
      lis[i].querySelector("em").textContent = r[1];
    });
    paintPlayers();

    var pads = connectedPads(), pt = pads.length ? padType(pads[0]) : (ctrl.skins && ctrl.conns[0] && ctrl.skins[0]) || null;
    if (pt === "generic") pt = "ps";
    if (padModel() !== "auto") pt = padModel();          // escolhido no menu do jogo
    var rows = pt === "xbox" ? XBOX_ROWS : pt === "ps" ? PS_ROWS : pt === "snes" ? SNES_ROWS : TV_LIKE ? REMOTE_ROWS : PC_ROWS;
    var head = pt === "xbox" ? "No controle Xbox" : pt === "ps" ? "No controle PlayStation" : pt === "snes" ? "No controle SNES" : TV_LIKE ? "No controle da TV" : "No teclado";
    var html2 = '<div class="side-h">' + head + '</div><ul class="side-list remote">';
    rows.forEach(function () { html2 += "<li><b></b><span></span></li>"; });
    html2 += '</ul><div class="side-note">' + (pt ? "O analógico esquerdo também anda. Select + Start juntos abrem o menu." :
      "Joystick: os botões ficam na posição do controle do PlayStation. Select + Start = menu.") + '</div>';
    R.innerHTML = html2;
    var lis2 = R.querySelectorAll("li");
    rows.forEach(function (r, i) {
      var b = lis2[i].querySelector("b");
      b.textContent = r[0];
      if (pt === "ps" && /^[✕○□△]$/.test(r[0])) b.className = "ps-sym ps-" + ({ "✕": "x", "○": "o", "□": "s", "△": "t" })[r[0]];
      if (pt === "xbox" && /^[ABXY]$/.test(r[0])) b.className = "xb-sym xb-" + r[0].toLowerCase();
      if (pt === "snes" && /^[ABXY]$/.test(r[0])) b.className = "xb-sym sn-" + r[0].toLowerCase();
      var span = lis2[i].querySelector("span");
      span.innerHTML = /^(A|B|X|Y|L|R|L2|R2|L1 \/ R1|L2 \/ R2|Start|Select)$/.test(r[1]) ? btnChip(r[1]) : r[1] === "Direcional" ? btnChip("dpad") : "";
      if (r[1] === "Direcional" || r[1] === "Menu do jogo" || r[1] === "Turbo") span.innerHTML += "<small>" + r[1] + "</small>";
    });
    fitPlayer();
  }

  // quem é cada jogador (topo da faixa esquerda) e, no jogo online, o ping
  var P_COLORS = ["p1", "p2", "p3", "p4"];
  function playerList() {
    var pads = connectedPads(), out = [];
    var me = online() ? (NET.role === "host" ? 1 - NET.guestPort : 1) : -1;
    for (var n = 0; n < MAXP; n++) {
      var who = [];
      if (me >= 0) {
        // online: este TV controla só o seu jogador; o outro é o amigo
        if (n === me) {
          who.push(pads[0] ? padName(pads[0]) : TV_LIKE ? "Controle da TV" : "Teclado");
          if (ctrl.conns[0]) who.push("Celular");
        } else if (n === 1 - me) who.push((NET.friend || "Amigo") + " (online)");
      } else {
        if (pads[n]) who.push(padName(pads[n]));
        if (ctrl.conns[n]) who.push("Celular" + (ctrl.skins && ctrl.skins[n] ? " (" + ({ snes: "SNES", xbox: "Xbox", ps: "PS" })[ctrl.skins[n]] + ")" : ""));
        if (n === 0 && !pads[0]) who.push(TV_LIKE ? "Controle da TV" : "Teclado");
      }
      if (who.length) out.push({ n: n, who: who.join(" + "), me: me < 0 ? n === 0 : n === me });
    }
    return out;
  }
  function pingClass(ms) { return ms <= 60 ? "good" : ms <= 120 ? "ok" : "bad"; }
  function paintPlayers() {
    var box = $("side-players");
    if (!box) return;
    var list = playerList().sort(function (a, b) { return (b.me ? 1 : 0) - (a.me ? 1 : 0) || a.n - b.n; }), html = "";
    list.forEach(function (p, i) {
      if (i === 0 || p.me) {
        html += '<div class="pl-main"><span class="pl-tag ' + P_COLORS[p.n] + '">Jogador ' + (p.n + 1) + '</span>' +
          (NET && NET.started && p.me ? '<span class="pl-you">você</span>' : "") + '<div class="pl-who"></div></div>';
      } else html += '<div class="pl-row"><span class="pl-dot ' + P_COLORS[p.n] + '">J' + (p.n + 1) + '</span><span class="pl-who"></span></div>';
    });
    // garante que o jogador desta TV aparece em destaque
    if (NET && NET.started) {
      var ms = NET.rtt || 0, cls = ms ? pingClass(ms) : "";
      html += '<div class="pl-net"><span class="pl-bars ' + cls + '"><i></i><i></i><i></i><i></i></span><b>ONLINE</b>' +
        '<span class="pl-ping">' + (ms ? "Ping " + ms + " ms" : "Medindo…") + '</span></div>';
    }
    box.innerHTML = html;
    var whos = box.querySelectorAll(".pl-who");
    list.forEach(function (p, i) { if (whos[i]) whos[i].textContent = p.who; });
  }

  // posiciona as faixas laterais ao lado da área do jogo
  function placeSides(gx, gw, vw) {
    var L = $("side-left"), R = $("side-right");
    if (!L) return;
    var side = gx - 24, show = sideOn() && side >= 170 && state.view !== "launcher";
    L.hidden = R.hidden = !show;
    if (!show) return;
    L.style.width = R.style.width = side - 16 + "px";
    L.style.left = "16px";
    R.style.left = (gx + gw + 24) + "px";
  }

  // ====================================================================
  // Google Drive
  // ====================================================================
  function driveFiles(g) {
    if (!Drive.valid()) return Promise.reject(new Error("drive-expirado"));
    function get(id, name, size, done) {
      return Drive.download({ id: id }, function (got) {
        if (state.view === "loading") $("loading-text").textContent = "Baixando do Google Drive… " + Math.min(99, Math.round((done + got) / g.size * 100)) + "%";
      }).then(function (b) { return { name: name, size: b.size, blob: b }; });
    }
    var job = get(g.driveId, g.name, g.size, 0).then(function (f) {
      if (isPack(g.name)) return expand([f]);
      if (extOf(g.name) !== "cue") return [f];
      return readAsText(f.blob).then(function (txt) {
        var out = [f], done = 0;
        return cueBins(txt).reduce(function (p, n) {
          return p.then(function () {
            var part = (g.parts || []).filter(function (x) { return x.name.toLowerCase() === n.toLowerCase(); })[0];
            if (!part) throw new Error("falta o arquivo " + n + " na mesma pasta do Drive");
            return get(part.id, part.name, part.size, done).then(function (b) { out.push(b); done += part.size; });
          });
        }, Promise.resolve()).then(function () { return out; });
      });
    });
    return job.then(function (files) {
      $("loading-text").textContent = "Guardando uma cópia…";
      // da próxima vez abre na hora, mesmo sem internet
      return romsPut({ name: g.name, size: g.size, files: files, from: "drive" }).then(function () { return files; }, function () { return files; });
    });
  }

  function driveState() {
    if (!Drive.configured()) return "config";
    return Drive.linked() ? (Drive.valid() ? "on" : "expired") : "off";
  }
  var DRIVE_BTNS = {
    here: "Entrar com o Google aqui",
    phone: "Entrar pelo celular (QR Code)",
    reload: "Procurar jogos de novo",
    logout: "Desconectar o Google Drive",
    back: "Voltar"
  };
  function openDrive() {
    state.view = "drive";
    state.driveBtn = 0;
    $("drive").hidden = false;
    paintDrive();
  }
  function closeDrive() {
    $("drive").hidden = true;
    state.view = "launcher";
    padPrev = {};
    renderGrid();
  }
  function driveButtons() {
    var st = driveState();
    if (st === "config") return ["back"];
    if (st === "off") return IS_TIZEN ? ["phone", "back"] : ["here", "phone", "back"];
    if (st === "expired") return (IS_TIZEN ? ["phone"] : ["here", "phone"]).concat(["logout", "back"]);
    return ["reload", "logout", "back"];
  }
  function paintDrive(msg, kind) {
    var st = driveState(), t = $("drive-text");
    if (st === "config") t.innerHTML = "O Google Drive ainda não foi configurado neste site. Falta o <b>ID do cliente do Google</b> (arquivo js/drive-config.js).";
    else if (st === "off") t.textContent = "Entre com a sua conta do Google. O PLAYWEB 32 só lê os arquivos (não apaga nem muda nada) e mostra na lista os jogos de PlayStation que estão no seu Drive. A tela do Google pode mostrar o nome SNES TV: é o mesmo cadastro.";
    else {
      var n = Drive.files().length;
      t.textContent = "Conectado como " + Drive.who() + " · " + n + (n === 1 ? " jogo encontrado" : " jogos encontrados") + ". " +
        (st === "on" ? "O acesso vale por mais " + Drive.minutesLeft() + " min (regra do Google para sites); jogos já baixados ficam no aparelho." :
          "O acesso de 1 hora acabou: entre de novo para baixar jogos novos. Os já baixados continuam funcionando.");
    }
    var ul = $("drive-btns"), keys = driveButtons();
    if (state.driveBtn >= keys.length) state.driveBtn = keys.length - 1;
    ul.innerHTML = "";
    keys.forEach(function (k, i) {
      var li = document.createElement("li");
      li.textContent = DRIVE_BTNS[k];
      li.setAttribute("data-k", k);
      if (i === state.driveBtn) li.className = "focused";
      li.addEventListener("click", function () { state.driveBtn = i; driveAction(); });
      ul.appendChild(li);
    });
    var s = $("drive-status");
    s.textContent = msg || "";
    s.className = "phone-status " + (kind || "");
  }
  function driveMove(d) {
    var n = driveButtons().length;
    state.driveBtn = (state.driveBtn + d + n) % n;
    paintDrive($("drive-status").textContent, $("drive-status").className.replace("phone-status", "").trim());
  }
  function driveAction() {
    var k = driveButtons()[state.driveBtn];
    if (k === "back") return closeDrive();
    if (k === "logout") { Drive.logout(); paintDrive("Google Drive desconectado.", "ok"); refresh(true); return; }
    if (k === "phone") { $("drive").hidden = true; state.phoneDrive = true; openPhone(); return; }
    if (k === "reload") {
      paintDrive("Procurando jogos no Drive…");
      Drive.list().then(function (l) { paintDrive(l.length + " jogos encontrados.", "ok"); refresh(true); },
        function (e) { paintDrive(driveErr(e), "err"); });
      return;
    }
    if (k === "here") {
      paintDrive("Abrindo o login do Google… (pode abrir uma janela nova)");
      Drive.loginHere().then(function (l) {
        state.driveBtn = 0;
        paintDrive("Pronto! " + l.length + " jogos encontrados no seu Drive.", "ok");
        refresh(true);
      }, function (e) { paintDrive(driveErr(e), "err"); });
    }
  }
  function driveErr(e) {
    var m = (e && e.message) || String(e);
    if (m === "expirado") return "O acesso ao Drive acabou (dura 1 hora). Entre de novo.";
    if (/popup|janela|blocked/i.test(m)) return "A TV bloqueou a janela do Google. Use \"Entrar pelo celular\".";
    return "Não deu certo: " + m;
  }
  // token mandado pelo celular (tela "Adicionar pelo celular")
  function driveFromPhone(d) {
    Drive.setToken(d.token, d.expires).then(function (l) {
      phoneStatus("Google Drive conectado ✓ — " + l.length + " jogos encontrados. Aperte VOLTAR.", "ok");
      toast("☁ Google Drive conectado: " + l.length + " jogos", 3000);
      refresh(true);
    }, function (e) { phoneStatus("Google Drive: " + driveErr(e), "err"); });
  }

  // ====================================================================
  // Início
  // ====================================================================
  // ---------------- celular e tablet: controle na tela ----------------
  function touchOn() { var v = store("playweb.touch"); return v === null ? TOUCH && !connectedPads().length : v === "1"; }
  function paintTouch() {
    var on = touchOn() && (state.view === "game" || state.view === "menu") && !abertura;
    $("touch").hidden = !on;
    $("game").classList.toggle("com-toque", on);
  }
  function setupTouch() {
    var t = $("touch"), btns = t.querySelectorAll("[data-b]");
    function tap(el, b) {
      var up = function () { el.classList.remove("on"); E.press(0, b, false); };
      el.addEventListener("pointerdown", function (e) {
        e.preventDefault(); try { el.setPointerCapture(e.pointerId); } catch (x) {}
        el.classList.add("on"); E.press(0, b, true); Conquistas.input();
      });
      el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
    }
    for (var i = 0; i < btns.length; i++) tap(btns[i], +btns[i].getAttribute("data-b"));
    var pad = $("t-dpad"), act = {};
    var DIRS = [[7], [7, 5], [5], [5, 6], [6], [6, 4], [4], [4, 7]];
    function move(e) {
      var r = pad.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5, now = {};
      if (Math.sqrt(x * x + y * y) > 0.1) DIRS[(Math.round(Math.atan2(y, x) / (Math.PI / 4)) + 8) % 8].forEach(function (b) { now[b] = 1; });
      for (var b = 4; b < 8; b++) if (!!now[b] !== !!act[b]) E.press(0, b, !!now[b]);
      act = now;
    }
    function end() { for (var b in act) E.press(0, +b, false); act = {}; }
    pad.addEventListener("pointerdown", function (e) { e.preventDefault(); try { pad.setPointerCapture(e.pointerId); } catch (x) {} move(e); Conquistas.input(); });
    pad.addEventListener("pointermove", function (e) { if (e.buttons || e.pressure) move(e); });
    pad.addEventListener("pointerup", end); pad.addEventListener("pointercancel", end);
    t.addEventListener("contextmenu", function (e) { e.preventDefault(); });
    $("t-menu").addEventListener("click", function () { if (state.view === "game" && !abertura) openMenu(); });
    // menus, janelas e botões também por toque/mouse
    var lis = $("menu-list").querySelectorAll("li");
    for (var m = 0; m < lis.length; m++) (function (li) {
      li.addEventListener("click", function () {
        var vis = menuItems();
        for (var n = 0; n < vis.length; n++) if (vis[n] === li) { state.menuFocus = n; paintMenu(); menuAction(); return; }
      });
    })(lis[m]);
    var nb = $("net-home").querySelectorAll(".net-btn");
    nb[0].addEventListener("click", function () { state.netBtn = 0; netCreate(); }); nb[1].addEventListener("click", function () { state.netBtn = 1; netShow("join"); });
    $("net-list").addEventListener("click", function (e) {
      var li = e.target; while (li && li.tagName !== "LI") li = li.parentNode;
      if (li) { state.netIdx = Array.prototype.indexOf.call($("net-list").children, li); netHost(state.games[state.netIdx]); }
    });
    var db = $("del").querySelectorAll(".net-btn");
    for (var q = 0; q < db.length; q++) (function (k) { db[k].addEventListener("click", function () { state.delBtn = k; confirmDel(); }); })(q);
    $("greet").addEventListener("click", openName);
    $("empty-open").hidden = IS_TIZEN;
    $("empty-open").addEventListener("click", function () { $("file-input").click(); });
    $("det-del").addEventListener("click", function () { state.zone = "grid"; removeFocused(); });
    $("det-play").addEventListener("click", function () { state.zone = "grid"; activate(); });
    // ✕ das janelas = VOLTAR
    var xs = document.querySelectorAll(".fechar");
    for (var z = 0; z < xs.length; z++) xs[z].addEventListener("click", function () { backKey(); });
    // qualquer toque acorda o som, se o navegador segurou
    window.addEventListener("pointerdown", function () { try { emu().Module.AL.currentCtx.audioCtx.resume(); } catch (e) {} });
  }
  function backKey() {
    if (state.view === "name") { if (userName()) closeName(); return; }
    var ev = document.createEvent("Event"); ev.initEvent("keydown", true, true);
    Object.defineProperty(ev, "keyCode", { get: function () { return K.BACK; } });
    window.dispatchEvent(ev);
  }
  function goFull() {
    var d = document.documentElement, x = document.exitFullscreen || document.webkitExitFullscreen;
    if (document.fullscreenElement || document.webkitFullscreenElement) { x.call(document); return; }
    var f = d.requestFullscreen || d.webkitRequestFullscreen;
    if (!f) { toast("Este navegador não tem tela cheia. Use \"Adicionar à tela de início\".", 3500); return; }
    var p = f.call(d);
    if (p && p.then) p.then(function () { if (TOUCH && screen.orientation && screen.orientation.lock) screen.orientation.lock("landscape")["catch"](function () {}); }, function () {});
  }

  function init() {
    registerTvKeys();
    Conquistas.onUnlock = showAch;
    if (window.Drive) Drive.looksPs1 = function (n) { return !!findCover(cleanTitle(n).title); };
    if (TOUCH) document.body.className += " is-touch";
    aplicaPerfil();
    loadCrtImg();
    setupTouch();
    paintGreeting();
    if (!userName()) setTimeout(openName, 300);
    showDeviceInfo();
    if (ctrlEnabled()) startCtrl();
    Promise.all([loadCovers(), loadPlayers(), loadGameInfo()]).then(function () { if (state.view === "launcher" && state.items) renderGrid(); });
    refresh(true);
    requestAnimationFrame(pollPads);

    if (IS_TIZEN) {
      // pen drive conectado/removido → atualiza sozinho
      try {
        tizen.filesystem.addStorageStateChangeListener(function (s) {
          if (state.view !== "launcher") return;
          toast(s.state === "MOUNTED" ? "Pen drive conectado" : "Pen drive removido", 1800);
          setTimeout(function () { refresh(true); }, 800);
        });
      } catch (e) {}
      document.addEventListener("visibilitychange", function () {
        if (!document.hidden && state.view === "launcher") refresh(true);
        if (document.hidden && state.view === "game") openMenu();
      });
    }
    window.addEventListener("resize", function () { state.firstRow = 0; setFocus(); });
  }

  init();
})();
