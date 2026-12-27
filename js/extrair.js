/*
 * Abre .7z e .zip num Worker (7-Zip em WebAssembly) e devolve só os arquivos de jogo.
 * O pacote é lido aos poucos, direto do arquivo, e o que sai vai para Blobs em pedaços:
 * assim um CD inteiro não precisa caber na memória duas vezes.
 */
/* global SevenZip, importScripts */
importScripts("../lib/7zz.umd.js");
self.onmessage = function (e) {
  var file = e.data, erros = [], pcs = -1;
  var out = {}, nomes = [];
  SevenZip({
    locateFile: function (f) { return "../lib/" + f; },
    print: function () {}, printErr: function (t) { erros.push(t); }
  }).then(function (sz) {
    var FS = sz.FS, total = 0, feito = 0;
    FS.mkdir("/in"); FS.mount(sz.WORKERFS, { blobs: [{ name: "a", data: file }] }, "/in");
    FS.mkdir("/out");

    // primeiro a lista: tamanho total (para a porcentagem) e se há algo que serve
    var lista = "";
    var p2 = SevenZip({ locateFile: function (f) { return "../lib/" + f; }, print: function (t) { lista += t + "\n"; }, printErr: function () {} }).then(function (l) {
      l.FS.mkdir("/in"); l.FS.mount(l.WORKERFS, { blobs: [{ name: "a", data: file }] }, "/in");
      try { l.callMain(["l", "-slt", "-p", "/in/a"]); } catch (x) { /* sai pelo exit */ }
    });
    return p2.then(function () {
      var SERVE = /\.(chd|pbp|iso|cue|bin|img)$/i, achou = 0, outros = [];
      lista.split(/\r?\n\r?\n/).forEach(function (b) {
        var n = (b.match(/^Path = (.*)$/m) || [])[1], s = +(b.match(/^Size = (\d+)$/m) || [])[1];
        if (!n || n === "/in/a" || !(s >= 0) || /^Folder = \+/m.test(b)) return;
        if (SERVE.test(n)) { achou++; total += s; } else outros.push(n.split(/[\\/]/).pop());
        if (/^Encrypted = \+/m.test(b)) erros.senha = true;
      });
      if (erros.senha) throw new Error("o pacote tem senha");
      if (!achou) throw new Error(outros.some(function (n) { return /\.ecm$/i.test(n); }) ? "o jogo está em .ecm, que não é aceito" :
        outros.length ? "não há .cue, .bin, .chd, .pbp ou .iso dentro do pacote" : "o pacote está corrompido ou incompleto");

      // grava a saída direto em Blobs
      var open0 = FS.open;
      FS.open = function (path, flags, mode) {
        var st = open0.apply(FS, arguments);
        if (typeof path !== "string" || path.indexOf("/out/") !== 0 || !(st.flags & 3) || !SERVE.test(path)) return st;
        var rec = out[path] || (out[path] = { parts: [], buf: [], n: 0, size: 0 });
        if (nomes.indexOf(path) < 0) nomes.push(path);
        var ops = {}, k;
        for (k in st.stream_ops) ops[k] = st.stream_ops[k];
        ops.write = function (s, b, off, len, pos) {
          if (pos !== rec.size) throw new Error("escrita fora de ordem");
          rec.buf.push(new Uint8Array(b.subarray(off, off + len)));
          rec.n += len; rec.size += len; feito += len;
          if (rec.n > 16777216) { rec.parts.push(new Blob(rec.buf)); rec.buf = []; rec.n = 0; }
          var pc = Math.min(99, Math.floor(feito / Math.max(1, total) * 100));
          if (pc !== pcs) { pcs = pc; self.postMessage({ pc: pc }); }
          return len;
        };
        st.stream_ops = ops;
        return st;
      };
      var code = 0;
      try {
        var r = sz.callMain(["x", "/in/a", "-o/out", "-y", "-p", "-r", "*.cue", "*.bin", "*.img", "*.chd", "*.pbp", "*.iso"]);
        if (typeof r === "number") code = r;
      } catch (x) { if (x && typeof x.status === "number") code = x.status; else throw x; }
      if (code > 1) throw new Error("o pacote está corrompido ou incompleto");
      var files = nomes.map(function (p) {
        var rec = out[p];
        return { name: p.split("/").pop(), size: rec.size, blob: new Blob(rec.parts.concat(rec.buf)) };
      });
      self.postMessage({ files: files });
    });
  })["catch"](function (x) {
    self.postMessage({ err: /memory|allocation/i.test(String(x && x.message)) ? "faltou memória para abrir o pacote neste aparelho" : (x && x.message) || String(x) });
  });
};
