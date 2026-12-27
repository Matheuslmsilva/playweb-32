/*
 * PLAYWEB 32: tela de abertura original (Canvas 2D + Web Audio).
 * GPL-3.0. Não usa marcas, logos ou sons de terceiros.
 *
 * Desenha em 320x240 e o CSS amplia com pixels nítidos, como a imagem do console.
 * Uso: const a = TelaAbertura.tocar(canvas, { duracao: 4200, mudo: false });
 *      a.pular();  await a.fim;
 */
"use strict";

window.TelaAbertura = (function () {
  const L = 320, A = 240;

  /* Letras do nome em grade 5x7. */
  const LETRAS = {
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
  const NOME = "PLAYWEB 32";

  const limitar = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const suave = (t) => 1 - Math.pow(1 - limitar(t), 3);

  /* Fundo com degradê reduzido a 15 bits e pontilhado, como numa GPU da época. */
  function criarFundo() {
    const c = document.createElement("canvas");
    c.width = L; c.height = A;
    const g = c.getContext("2d");
    const img = g.createImageData(L, A);
    const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
    for (let y = 0; y < A; y++) for (let x = 0; x < L; x++) {
      const d = Math.hypot((x - 160) / 190, (y - 100) / 130);
      const f = limitar(1 - d);
      const p = (bayer[(y & 3) * 4 + (x & 3)] / 16 - 0.5) * 8;
      const i = (y * L + x) * 4;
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
    const R = 46, inclina = 0.42;
    const ponto = (k, y) => {
      const a = giro + (k * Math.PI * 2) / 3;
      const x = Math.cos(a) * R, z = Math.sin(a) * R;
      const Y = y * Math.cos(inclina) - z * Math.sin(inclina);
      const Z = y * Math.sin(inclina) + z * Math.cos(inclina);
      const f = 260 / (260 + Z);
      return [160 + x * f, 98 + (Y + dy) * f];
    };
    const face = (pts, luz) => {
      let area = 0;
      pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; area += p[0] * q[1] - q[0] * p[1]; });
      if (area <= 0) return; // face de costas
      g.fillStyle = `rgb(${cor.map((c) => Math.round(limitar(c * luz, 0, 255))).join(",")})`;
      g.beginPath();
      pts.forEach((p, i) => g[i ? "lineTo" : "moveTo"](Math.round(p[0]), Math.round(p[1])));
      g.fill();
    };
    for (let k = 0; k < 3; k++) {
      const meio = giro + ((k + 0.5) * Math.PI * 2) / 3;
      face([ponto(k, y1), ponto(k, y0), ponto(k + 1, y0), ponto(k + 1, y1)], 0.62 + 0.45 * Math.cos(meio - 2.4 + Math.PI));
    }
    const topo = [0, 1, 2].map((k) => ponto(k, y0));
    face(topo, 1.3);
    face(topo.reverse(), 1.3);
  }

  function escrever(g, t) {
    const e = 4, larg = NOME.length * 6 * e - e, x0 = Math.round((L - larg) / 2), y0 = 178;
    [...NOME].forEach((letra, i) => {
      const m = LETRAS[letra];
      const v = limitar((t - i * 0.045) / 0.18);
      if (!m || v <= 0) return;
      g.fillStyle = i > 7 ? "#ffb057" : "#e9edf6";
      g.globalAlpha = v;
      m.forEach((lin, y) => [...lin].forEach((b, x) => {
        if (b === "1") g.fillRect(x0 + (i * 6 + x) * e, y0 + y * e, e, e);
      }));
    });
    g.globalAlpha = 1;
  }

  /* Encaixe grave, acorde aberto e três sinos, tudo sintetizado. */
  function somDaAbertura(encaixe) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    const ctx = new Ctx();
    ctx.resume?.();
    const t0 = ctx.currentTime + 0.05, te = t0 + encaixe;
    const saida = ctx.createGain();
    saida.gain.value = 0.55;
    const limite = ctx.createDynamicsCompressor();
    saida.connect(limite).connect(ctx.destination);
    const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
    const nota = (tipo, f, ini, ataque, fim, vol, destino, desafina = 0) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = tipo; o.frequency.value = f; o.detune.value = desafina;
      g.gain.setValueAtTime(0.0001, ini);
      g.gain.exponentialRampToValueAtTime(vol, ini + ataque);
      g.gain.exponentialRampToValueAtTime(0.0001, fim);
      o.connect(g).connect(destino);
      o.start(ini); o.stop(fim + 0.05);
      return o;
    };
    // vento crescente até o encaixe
    const ruido = ctx.createBufferSource(), dados = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = dados.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const banda = ctx.createBiquadFilter(), gr = ctx.createGain();
    banda.type = "bandpass"; banda.Q.value = 1.4;
    banda.frequency.setValueAtTime(180, t0);
    banda.frequency.exponentialRampToValueAtTime(1500, te);
    gr.gain.setValueAtTime(0.0001, t0);
    gr.gain.exponentialRampToValueAtTime(0.16, te - 0.03);
    gr.gain.exponentialRampToValueAtTime(0.0001, te + 0.35);
    ruido.buffer = dados;
    ruido.connect(banda).connect(gr).connect(saida);
    ruido.start(t0); ruido.stop(te + 0.4);
    // encaixe
    nota("sine", 120, te, 0.01, te + 0.9, 0.7, saida).frequency.exponentialRampToValueAtTime(48, te + 0.35);
    // acorde
    const corte = ctx.createBiquadFilter();
    corte.type = "lowpass"; corte.Q.value = 2;
    corte.frequency.setValueAtTime(350, te);
    corte.frequency.exponentialRampToValueAtTime(2600, te + 0.7);
    corte.frequency.exponentialRampToValueAtTime(420, te + 3);
    corte.connect(saida);
    for (const m of [38, 45, 50, 54, 59, 64]) for (const des of [-7, 7]) {
      nota("sawtooth", hz(m), te, 0.12, te + 3.1, 0.075, corte, des);
    }
    [78, 83, 90].forEach((m, i) => nota("sine", hz(m), te + 0.55 + i * 0.13, 0.01, te + 2.6, 0.09, saida));
    return {
      parar(ms) {
        saida.gain.setTargetAtTime(0, ctx.currentTime, ms / 3000);
        setTimeout(() => ctx.close().catch(() => {}), ms + 200);
      },
    };
  }

  function tocar(canvas, { duracao = 4200, mudo = false } = {}) {
    const g = canvas.getContext("2d");
    const fundo = criarFundo();
    const parado = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const encaixe = 1.35;
    let som = null;
    try { som = mudo ? null : somDaAbertura(encaixe); } catch (e) { console.warn("Som da abertura:", e); }

    let terminar, vivo = true;
    const fim = new Promise((ok) => { terminar = ok; });
    const encerrar = (ms) => {
      if (!vivo) return;
      vivo = false;
      som?.parar(ms);
      removeEventListener("keydown", tecla, true);
      canvas.removeEventListener("pointerdown", pular);
      terminar();
    };
    const pular = () => encerrar(150);
    const tecla = (e) => { if (!e.repeat) { e.preventDefault(); e.stopImmediatePropagation(); pular(); } };

    // Ignora o que já estava apertado (o botão ou tecla que ligou o console).
    const apertados = () => [...(navigator.getGamepads?.() || [])].filter(Boolean)
      .flatMap((p) => p.buttons.map((b, i) => (b.pressed ? `${p.index}:${i}` : "")).filter(Boolean));
    let antes = new Set(apertados());

    setTimeout(() => {
      if (!vivo) return;
      addEventListener("keydown", tecla, true);
      canvas.addEventListener("pointerdown", pular);
    }, 120);

    const inicio = performance.now();
    (function quadro(agora) {
      if (!vivo) return;
      const ms = agora - inicio, s = parado ? 3 : Math.max(0, ms / 1000);
      if (ms >= duracao) return encerrar(600);
      const agoraApertados = apertados();
      if (agoraApertados.some((b) => !antes.has(b))) return pular();
      antes = new Set(agoraApertados);

      const p = suave(s / encaixe);
      const depois = Math.max(0, s - encaixe);
      const golpe = depois > 0 ? Math.exp(-depois * 7) : 0;

      g.globalAlpha = 1;
      g.drawImage(fundo, 0, 0);

      // feixes que saem da emenda depois do encaixe
      if (depois > 0) {
        const abre = suave(depois / 0.7);
        ["#e8782a", "#ffb057", "#e9edf6", "#6fb4ff", "#2f7bd6"].forEach((c, i) => {
          const y = 98 + (i - 2) * 3;
          g.globalAlpha = 0.75 * limitar(1.4 - depois * 0.45);
          g.fillStyle = c;
          g.fillRect(Math.round(160 - 160 * abre), y, Math.round(320 * abre), 1);
        });
        g.globalAlpha = 1;
      }

      // metade azul embaixo, metade laranja em cima; giram em sentidos opostos e travam juntas
      const giroFinal = 0.5 + depois * 0.55;
      const folga = (1 - p) * 120;
      meioPrisma(g, 0, 44, giroFinal - (1 - p) * 5, folga, [58, 132, 224]);
      meioPrisma(g, -44, 0, giroFinal + (1 - p) * 5, -folga, [240, 136, 48]);

      if (golpe > 0.02) { g.globalAlpha = golpe * 0.6; g.fillStyle = "#fff"; g.fillRect(0, 0, L, A); g.globalAlpha = 1; }
      escrever(g, s - encaixe - 0.35);

      const some = limitar((ms - (duracao - 450)) / 450);
      if (some > 0) { g.globalAlpha = some; g.fillStyle = "#000"; g.fillRect(0, 0, L, A); g.globalAlpha = 1; }
      requestAnimationFrame(quadro);
    })(inicio);

    return { fim, pular, get ativa() { return vivo; } };
  }

  return { tocar };
})();
