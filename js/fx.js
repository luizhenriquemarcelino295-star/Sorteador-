// Efeitos visuais em canvas: confetes/partículas de celebração e poeira dourada ambiente.
const COLORS = ['#fff07a', '#ffd23a', '#f8b800', '#f78f00', '#ffffff', '#8ea3dc', '#5a73b3', '#ffe55c'];
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

class Confetti {
  constructor(canvas) {
    this.c = canvas;
    this.ctx = canvas.getContext('2d');
    this.parts = [];
    this.running = false;
    this.rainUntil = 0;
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this.c.width = this.w * this.dpr;
    this.c.height = this.h * this.dpr;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  make(x, y, angle, speed, kind) {
    const s = Math.max(0.6, Math.min(1.5, this.w / 1400));
    return {
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      g: 0.16 + Math.random() * 0.1,
      drag: 0.985 - Math.random() * 0.01,
      rot: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 0.3,
      tilt: Math.random() * Math.PI * 2,
      vt: 0.05 + Math.random() * 0.1,
      w: (6 + Math.random() * 8) * s,
      h: (8 + Math.random() * 12) * s,
      color: COLORS[(Math.random() * COLORS.length) | 0],
      kind: kind || (Math.random() < 0.18 ? 'circle' : Math.random() < 0.25 ? 'spark' : 'rect'),
      life: 1,
      decay: kind === 'spark' ? 0.012 + Math.random() * 0.01 : 0,
    };
  }

  /** Explosão a partir de um ponto (coordenadas relativas 0..1). */
  burst({ x = 0.5, y = 0.5, count = 160, spread = Math.PI * 2, direction = -Math.PI / 2, power = 1 } = {}) {
    if (reduced) count = Math.min(count, 30);
    const px = x * this.w, py = y * this.h;
    for (let i = 0; i < count; i++) {
      const a = direction + (Math.random() - 0.5) * spread;
      const sp = (6 + Math.random() * 14) * power * Math.max(0.7, this.h / 1000);
      this.parts.push(this.make(px, py, a, sp));
    }
    this.start();
  }

  /** Canhões laterais. */
  cannons(power = 1) {
    this.burst({ x: 0, y: 0.85, count: 140, spread: 0.7, direction: -Math.PI / 3.2, power: 1.25 * power });
    this.burst({ x: 1, y: 0.85, count: 140, spread: 0.7, direction: -Math.PI + Math.PI / 3.2, power: 1.25 * power });
  }

  /** Chuva contínua de confetes por alguns segundos. */
  rain(ms = 4000) {
    this.rainUntil = performance.now() + (reduced ? 800 : ms);
    this.start();
  }

  /** Faíscas douradas que sobem (iluminação). */
  sparkle({ x = 0.5, y = 0.5, count = 60 } = {}) {
    const px = x * this.w, py = y * this.h;
    for (let i = 0; i < count; i++) {
      const p = this.make(px + (Math.random() - 0.5) * this.w * 0.5, py + (Math.random() - 0.5) * 120, -Math.PI / 2 + (Math.random() - 0.5) * 1.2, 2 + Math.random() * 6, 'spark');
      p.g = 0.02;
      this.parts.push(p);
    }
    this.start();
  }

  clear() { this.parts = []; this.rainUntil = 0; }

  start() {
    if (this.running) return;
    this.running = true;
    const loop = () => {
      const now = performance.now();
      if (now < this.rainUntil && this.parts.length < 700) {
        for (let i = 0; i < 4; i++) {
          const p = this.make(Math.random() * this.w, -20, Math.PI / 2, 1 + Math.random() * 3);
          p.vx = (Math.random() - 0.5) * 2;
          p.g = 0.05 + Math.random() * 0.05;
          this.parts.push(p);
        }
      }
      const ctx = this.ctx;
      ctx.clearRect(0, 0, this.w, this.h);
      const alive = [];
      for (const p of this.parts) {
        p.vx *= p.drag; p.vy = p.vy * p.drag + p.g;
        p.x += p.vx + Math.sin(p.tilt) * 0.6; p.y += p.vy;
        p.rot += p.vr; p.tilt += p.vt;
        if (p.decay) p.life -= p.decay;
        if (p.y > this.h + 40 || p.life <= 0) continue;
        alive.push(p);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
        if (p.kind === 'spark') {
          ctx.globalCompositeOperation = 'lighter';
          const r = p.w * 0.9;
          const grd = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
          grd.addColorStop(0, 'rgba(255,248,200,1)');
          grd.addColorStop(0.35, 'rgba(255,200,60,.8)');
          grd.addColorStop(1, 'rgba(248,184,0,0)');
          ctx.fillStyle = grd;
          ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
        } else {
          ctx.fillStyle = p.color;
          const sy = Math.cos(p.tilt);
          if (p.kind === 'circle') { ctx.beginPath(); ctx.ellipse(0, 0, p.w / 2, (p.w / 2) * Math.abs(sy), 0, 0, Math.PI * 2); ctx.fill(); }
          else ctx.fillRect(-p.w / 2, (-p.h / 2) * sy, p.w, p.h * sy);
        }
        ctx.restore();
      }
      this.parts = alive;
      if (this.parts.length || now < this.rainUntil) requestAnimationFrame(loop);
      else { this.running = false; ctx.clearRect(0, 0, this.w, this.h); }
    };
    requestAnimationFrame(loop);
  }
}

/** Poeira dourada flutuando ao fundo (leve, ~70 partículas). */
function startDust(canvas) {
  if (reduced) return;
  const ctx = canvas.getContext('2d');
  let w, h, dpr, parts = [];
  const resize = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    w = window.innerWidth; h = window.innerHeight;
    canvas.width = w * dpr; canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = Math.round(Math.min(90, (w * h) / 22000));
    parts = Array.from({ length: n }, () => ({
      x: Math.random() * w, y: Math.random() * h,
      r: 0.6 + Math.random() * 1.8, vy: -(0.08 + Math.random() * 0.3), vx: (Math.random() - 0.5) * 0.15,
      a: 0.15 + Math.random() * 0.55, tw: Math.random() * Math.PI * 2, gold: Math.random() < 0.7,
    }));
  };
  resize();
  window.addEventListener('resize', resize);
  const loop = () => {
    if (document.hidden) return requestAnimationFrame(loop);
    ctx.clearRect(0, 0, w, h);
    for (const p of parts) {
      p.x += p.vx; p.y += p.vy; p.tw += 0.02;
      if (p.y < -10) { p.y = h + 10; p.x = Math.random() * w; }
      ctx.globalAlpha = p.a * (0.6 + Math.sin(p.tw) * 0.4);
      ctx.fillStyle = p.gold ? '#ffd23a' : '#a9b8e6';
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

export let confetti;
export function initFx() {
  confetti = new Confetti(document.getElementById('fx'));
  startDust(document.getElementById('dust'));
}
