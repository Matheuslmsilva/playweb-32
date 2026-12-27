/*
 * PLAYWEB 32: tela de abertura original (Canvas 2D + Web Audio).
 * GPL-3.0. Não usa marcas, logos ou sons de terceiros.
 *
 * Desenha em 320x240 e o CSS amplia com pixels nítidos, como a imagem do console.
 * Uso: const a = TelaAbertura.tocar(canvas, { duracao: 4200, mudo: false });
 *      a.pular();  await a.fim;
 */
"use strict";
var __read = (this && this.__read) || function (o, n) {
    var m = typeof Symbol === "function" && o[Symbol.iterator];
    if (!m) return o;
    var i = m.call(o), r, ar = [], e;
    try {
        while ((n === void 0 || n-- > 0) && !(r = i.next()).done) ar.push(r.value);
    }
    catch (error) { e = { error: error }; }
    finally {
        try {
            if (r && !r.done && (m = i["return"])) m.call(i);
        }
        finally { if (e) throw e.error; }
    }
    return ar;
};
var __spreadArray = (this && this.__spreadArray) || function (to, from, pack) {
    if (pack || arguments.length === 2) for (var i = 0, l = from.length, ar; i < l; i++) {
        if (ar || !(i in from)) {
            if (!ar) ar = Array.prototype.slice.call(from, 0, i);
            ar[i] = from[i];
        }
    }
    return to.concat(ar || Array.prototype.slice.call(from));
};
var __values = (this && this.__values) || function(o) {
    var s = typeof Symbol === "function" && Symbol.iterator, m = s && o[s], i = 0;
    if (m) return m.call(o);
    if (o && typeof o.length === "number") return {
        next: function () {
            if (o && i >= o.length) o = void 0;
            return { value: o && o[i++], done: !o };
        }
    };
    throw new TypeError(s ? "Object is not iterable." : "Symbol.iterator is not defined.");
};
window.TelaAbertura = (function () {
    var L = 320, A = 240;
    /* Letras do nome em grade 5x7. */
    var LETRAS = {
        P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
        L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
        A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
        Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
        W: ["10001", "10001", "10001", "10101", "10101", "11011", "10001"],
        E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
        B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
        3: ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
        2: ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
    };
    var NOME = "PLAYWEB 32";
    var limitar = function (v, a, b) {
        if (a === void 0) { a = 0; }
        if (b === void 0) { b = 1; }
        return Math.min(b, Math.max(a, v));
    };
    var suave = function (t) { return 1 - Math.pow(1 - limitar(t), 3); };
    /* Fundo com degradê reduzido a 15 bits e pontilhado, como numa GPU da época. */
    function criarFundo() {
        var c = document.createElement("canvas");
        c.width = L;
        c.height = A;
        var g = c.getContext("2d");
        var img = g.createImageData(L, A);
        var bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
        for (var y = 0; y < A; y++)
            for (var x = 0; x < L; x++) {
                var d = Math.hypot((x - 160) / 190, (y - 100) / 130);
                var f = limitar(1 - d);
                var p = (bayer[(y & 3) * 4 + (x & 3)] / 16 - 0.5) * 8;
                var i = (y * L + x) * 4;
                img.data[i] = Math.round((7 + 20 * f + p) / 8) * 8;
                img.data[i + 1] = Math.round((9 + 34 * f + p) / 8) * 8;
                img.data[i + 2] = Math.round((15 + 66 * f + p) / 8) * 8;
                img.data[i + 3] = 255;
            }
        g.putImageData(img, 0, 0);
        return c;
    }
    /* Meio prisma triangular entre as alturas y0 e y1, com sombreamento por face. */
    function meioPrisma(g, y0, y1, giro, dy, cor) {
        var R = 46, inclina = 0.42;
        var ponto = function (k, y) {
            var a = giro + (k * Math.PI * 2) / 3;
            var x = Math.cos(a) * R, z = Math.sin(a) * R;
            var Y = y * Math.cos(inclina) - z * Math.sin(inclina);
            var Z = y * Math.sin(inclina) + z * Math.cos(inclina);
            var f = 260 / (260 + Z);
            return [160 + x * f, 98 + (Y + dy) * f];
        };
        var face = function (pts, luz) {
            var area = 0;
            pts.forEach(function (p, i) { var q = pts[(i + 1) % pts.length]; area += p[0] * q[1] - q[0] * p[1]; });
            if (area <= 0)
                return; // face de costas
            g.fillStyle = "rgb(".concat(cor.map(function (c) { return Math.round(limitar(c * luz, 0, 255)); }).join(","), ")");
            g.beginPath();
            pts.forEach(function (p, i) { return g[i ? "lineTo" : "moveTo"](Math.round(p[0]), Math.round(p[1])); });
            g.fill();
        };
        for (var k = 0; k < 3; k++) {
            var meio = giro + ((k + 0.5) * Math.PI * 2) / 3;
            face([ponto(k, y1), ponto(k, y0), ponto(k + 1, y0), ponto(k + 1, y1)], 0.62 + 0.45 * Math.cos(meio - 2.4 + Math.PI));
        }
        var topo = [0, 1, 2].map(function (k) { return ponto(k, y0); });
        face(topo, 1.3);
        face(topo.reverse(), 1.3);
    }
    function escrever(g, t) {
        var e = 4, larg = NOME.length * 6 * e - e, x0 = Math.round((L - larg) / 2), y0 = 178;
        __spreadArray([], __read(NOME), false).forEach(function (letra, i) {
            var m = LETRAS[letra];
            var v = limitar((t - i * 0.045) / 0.18);
            if (!m || v <= 0)
                return;
            g.fillStyle = i > 7 ? "#ffb057" : "#e9edf6";
            g.globalAlpha = v;
            m.forEach(function (lin, y) { return __spreadArray([], __read(lin), false).forEach(function (b, x) {
                if (b === "1")
                    g.fillRect(x0 + (i * 6 + x) * e, y0 + y * e, e, e);
            }); });
        });
        g.globalAlpha = 1;
    }
    /* Encaixe grave, acorde aberto e três sinos, tudo sintetizado. */
    function somDaAbertura(encaixe) {
        var e_1, _a, e_2, _b;
        var _c;
        var Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx)
            return null;
        var ctx = new Ctx();
        (_c = ctx.resume) === null || _c === void 0 ? void 0 : _c.call(ctx);
        var t0 = ctx.currentTime + 0.05, te = t0 + encaixe;
        var saida = ctx.createGain();
        saida.gain.value = 0.55;
        var limite = ctx.createDynamicsCompressor();
        saida.connect(limite).connect(ctx.destination);
        var hz = function (m) { return 440 * Math.pow(2, (m - 69) / 12); };
        var nota = function (tipo, f, ini, ataque, fim, vol, destino, desafina) {
            if (desafina === void 0) { desafina = 0; }
            var o = ctx.createOscillator(), g = ctx.createGain();
            o.type = tipo;
            o.frequency.value = f;
            o.detune.value = desafina;
            g.gain.setValueAtTime(0.0001, ini);
            g.gain.exponentialRampToValueAtTime(vol, ini + ataque);
            g.gain.exponentialRampToValueAtTime(0.0001, fim);
            o.connect(g).connect(destino);
            o.start(ini);
            o.stop(fim + 0.05);
            return o;
        };
        // vento crescente até o encaixe
        var ruido = ctx.createBufferSource(), dados = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
        var d = dados.getChannelData(0);
        for (var i = 0; i < d.length; i++)
            d[i] = Math.random() * 2 - 1;
        var banda = ctx.createBiquadFilter(), gr = ctx.createGain();
        banda.type = "bandpass";
        banda.Q.value = 1.4;
        banda.frequency.setValueAtTime(180, t0);
        banda.frequency.exponentialRampToValueAtTime(1500, te);
        gr.gain.setValueAtTime(0.0001, t0);
        gr.gain.exponentialRampToValueAtTime(0.16, te - 0.03);
        gr.gain.exponentialRampToValueAtTime(0.0001, te + 0.35);
        ruido.buffer = dados;
        ruido.connect(banda).connect(gr).connect(saida);
        ruido.start(t0);
        ruido.stop(te + 0.4);
        // encaixe
        nota("sine", 120, te, 0.01, te + 0.9, 0.7, saida).frequency.exponentialRampToValueAtTime(48, te + 0.35);
        // acorde
        var corte = ctx.createBiquadFilter();
        corte.type = "lowpass";
        corte.Q.value = 2;
        corte.frequency.setValueAtTime(350, te);
        corte.frequency.exponentialRampToValueAtTime(2600, te + 0.7);
        corte.frequency.exponentialRampToValueAtTime(420, te + 3);
        corte.connect(saida);
        try {
            for (var _d = __values([38, 45, 50, 54, 59, 64]), _e = _d.next(); !_e.done; _e = _d.next()) {
                var m = _e.value;
                try {
                    for (var _f = (e_2 = void 0, __values([-7, 7])), _g = _f.next(); !_g.done; _g = _f.next()) {
                        var des = _g.value;
                        nota("sawtooth", hz(m), te, 0.12, te + 3.1, 0.075, corte, des);
                    }
                }
                catch (e_2_1) { e_2 = { error: e_2_1 }; }
                finally {
                    try {
                        if (_g && !_g.done && (_b = _f.return)) _b.call(_f);
                    }
                    finally { if (e_2) throw e_2.error; }
                }
            }
        }
        catch (e_1_1) { e_1 = { error: e_1_1 }; }
        finally {
            try {
                if (_e && !_e.done && (_a = _d.return)) _a.call(_d);
            }
            finally { if (e_1) throw e_1.error; }
        }
        [78, 83, 90].forEach(function (m, i) { return nota("sine", hz(m), te + 0.55 + i * 0.13, 0.01, te + 2.6, 0.09, saida); });
        return {
            parar: function (ms) {
                saida.gain.setTargetAtTime(0, ctx.currentTime, ms / 3000);
                setTimeout(function () { return ctx.close().catch(function () { }); }, ms + 200);
            },
        };
    }
    function tocar(canvas, _a) {
        var _b = _a === void 0 ? {} : _a, _c = _b.duracao, duracao = _c === void 0 ? 4200 : _c, _d = _b.mudo, mudo = _d === void 0 ? false : _d;
        var g = canvas.getContext("2d");
        var fundo = criarFundo();
        var parado = matchMedia("(prefers-reduced-motion: reduce)").matches;
        var encaixe = 1.35;
        var som = null;
        try {
            som = mudo ? null : somDaAbertura(encaixe);
        }
        catch (e) {
            console.warn("Som da abertura:", e);
        }
        var terminar, vivo = true;
        var fim = new Promise(function (ok) { terminar = ok; });
        var encerrar = function (ms) {
            if (!vivo)
                return;
            vivo = false;
            som === null || som === void 0 ? void 0 : som.parar(ms);
            removeEventListener("keydown", tecla, true);
            canvas.removeEventListener("pointerdown", pular);
            terminar();
        };
        var pular = function () { return encerrar(150); };
        var tecla = function (e) { if (!e.repeat) {
            e.preventDefault();
            e.stopImmediatePropagation();
            pular();
        } };
        // Ignora o que já estava apertado (o botão ou tecla que ligou o console).
        var apertados = function () {
            var _a;
            return __spreadArray([], __read((((_a = navigator.getGamepads) === null || _a === void 0 ? void 0 : _a.call(navigator)) || [])), false).filter(Boolean)
                .flatMap(function (p) { return p.buttons.map(function (b, i) { return (b.pressed ? "".concat(p.index, ":").concat(i) : ""); }).filter(Boolean); });
        };
        var antes = new Set(apertados());
        setTimeout(function () {
            if (!vivo)
                return;
            addEventListener("keydown", tecla, true);
            canvas.addEventListener("pointerdown", pular);
        }, 120);
        var inicio = performance.now();
        (function quadro(agora) {
            if (!vivo)
                return;
            var ms = agora - inicio, s = parado ? 3 : Math.max(0, ms / 1000);
            if (ms >= duracao)
                return encerrar(600);
            var agoraApertados = apertados();
            if (agoraApertados.some(function (b) { return !antes.has(b); }))
                return pular();
            antes = new Set(agoraApertados);
            var p = suave(s / encaixe);
            var depois = Math.max(0, s - encaixe);
            var golpe = depois > 0 ? Math.exp(-depois * 7) : 0;
            g.globalAlpha = 1;
            g.drawImage(fundo, 0, 0);
            // feixes que saem da emenda depois do encaixe
            if (depois > 0) {
                var abre_1 = suave(depois / 0.7);
                ["#e8782a", "#ffb057", "#e9edf6", "#6fb4ff", "#2f7bd6"].forEach(function (c, i) {
                    var y = 98 + (i - 2) * 3;
                    g.globalAlpha = 0.75 * limitar(1.4 - depois * 0.45);
                    g.fillStyle = c;
                    g.fillRect(Math.round(160 - 160 * abre_1), y, Math.round(320 * abre_1), 1);
                });
                g.globalAlpha = 1;
            }
            // metade azul embaixo, metade laranja em cima; giram em sentidos opostos e travam juntas
            var giroFinal = 0.5 + depois * 0.55;
            var folga = (1 - p) * 120;
            meioPrisma(g, 0, 44, giroFinal - (1 - p) * 5, folga, [58, 132, 224]);
            meioPrisma(g, -44, 0, giroFinal + (1 - p) * 5, -folga, [240, 136, 48]);
            if (golpe > 0.02) {
                g.globalAlpha = golpe * 0.6;
                g.fillStyle = "#fff";
                g.fillRect(0, 0, L, A);
                g.globalAlpha = 1;
            }
            escrever(g, s - encaixe - 0.35);
            var some = limitar((ms - (duracao - 450)) / 450);
            if (some > 0) {
                g.globalAlpha = some;
                g.fillStyle = "#000";
                g.fillRect(0, 0, L, A);
                g.globalAlpha = 1;
            }
            requestAnimationFrame(quadro);
        })(inicio);
        return { fim: fim, pular: pular, get ativa() { return vivo; } };
    }
    return { tocar: tocar };
})();
