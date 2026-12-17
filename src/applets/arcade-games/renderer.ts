import { blip } from "../sound";

export type Key = "left" | "right" | "up" | "down" | "action";
export type Ctx = CanvasRenderingContext2D;
export const tau = Math.PI * 2;
export const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
export const aqua = "#42f2ff",
  pink = "#ff4886",
  gold = "#ffdc63",
  green = "#4dffad";
export const palette = [pink, "#ff884d", gold, green, aqua, "#bb87ff", "#ff6be6"];
export function dot(c: Ctx, x: number, y: number, r: number, color: string) {
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y, r, 0, tau);
  c.fill();
}
export function tile(c: Ctx, x: number, y: number, w: number, h: number, color: string) {
  c.fillStyle = color;
  c.fillRect(x, y, w, h);
  c.fillStyle = "#ffffff90";
  c.fillRect(x, y, w, 3);
  c.fillRect(x, y + 3, 3, h - 6);
  c.fillStyle = "#130a405e";
  c.fillRect(x, y + h - 4, w, 4);
  c.fillRect(x + w - 3, y + 3, 3, h - 7);
  c.fillStyle = "#ffffff2b";
  c.fillRect(x + 5, y + 5, w - 10, Math.max(2, h / 2 - 5));
}
export function sprite(c: Ctx, x: number, y: number, size: number, art: string[], colors: string[]) {
  art.forEach((row, j) =>
    [...row].forEach((n, i) => {
      if (n !== " ") {
        c.fillStyle = colors[Number(n)];
        c.fillRect(
          Math.round(x + (i - row.length / 2) * size),
          Math.round(y + (j - art.length / 2) * size),
          size,
          size,
        );
      }
    }),
  );
}
export function sky(c: Ctx, top: string, bottom: string) {
  const gradient = c.createLinearGradient(0, 0, 0, 520);
  gradient.addColorStop(0, top);
  gradient.addColorStop(1, bottom);
  c.fillStyle = gradient;
  c.fillRect(0, 0, 520, 520);
}
export function stars(c: Ctx, t: number) {
  for (let i = 0; i < 95; i++) {
    const x = (i * 317) % 520,
      y = (i * i * 137 + t * (7 + (i % 9))) % 520;
    c.globalAlpha = 0.42 + 0.3 * Math.sin(t * 2 + i);
    c.fillStyle = i % 5 ? "#bfc6ff" : aqua;
    c.fillRect(x, y, i % 7 ? 1.5 : 3, 2);
    if (i % 11 === 0) {
      c.fillRect(x - 2, y, 6, 1);
      c.fillRect(x, y - 2, 1, 6);
    }
  }
  c.globalAlpha = 1;
}
export function grid(c: Ctx, t: number, color: string) {
  c.strokeStyle = color;
  c.lineWidth = 1;
  c.beginPath();
  for (let i = -8; i <= 8; i++) {
    c.moveTo(260 + i * 29, 255);
    c.lineTo(260 + i * 108, 520);
  }
  for (let i = 0; i < 13; i++) {
    const y = 255 + ((i + (t % 1)) / 13) ** 2 * 265;
    c.moveTo(0, y);
    c.lineTo(520, y);
  }
  c.stroke();
}
export function city(c: Ctx, t: number, day = false) {
  sky(c, day ? "#48308d" : "#09072a", day ? "#ffb657" : "#702572");
  stars(c, t);
  dot(c, 360, 195, 84, day ? "#ffe8ad" : "#fd6c96");
  for (let i = 0; i < 7; i++) {
    c.fillStyle = day ? "#fc9883" : "#5c225b";
    c.fillRect(274, 188 + i * 12, 171, 2 + i);
  }
  for (let layer = 1; layer < 4; layer++)
    for (let i = 0; i < 19; i++) {
      const x = ((i * 30 + 570 - ((t * layer * 7) % 570)) % 570) - 30;
      const y = 180 + layer * 56 + Math.floor(50 * Math.sin(i * 17 + layer * 4));
      c.fillStyle = day
        ? ["", "#b75494", "#63337e", "#32195e"][layer]
        : ["", "#452474", "#281b51", "#111130"][layer];
      c.fillRect(x, y, 31, 520 - y);
      c.fillRect(x + 9, y - 10, 12, 10);
      c.fillStyle = day ? "#ffa67580" : "#8295ff77";
      for (let k = 0; k < 9; k++)
        if ((i * 7 + k) % 3) c.fillRect(x + 5 + (k % 3) * 7, y + 9 + Math.floor(k / 3) * 10, 4, 5);
    }
}
export abstract class Run {
  time = 0;
  score = 0;
  over = false;
  won = false;
  keys = new Set<Key>();
  particles: { x: number; y: number; vx: number; vy: number; life: number; color: string }[] = [];
  constructor(public reduced = false) {}
  abstract step(dt: number): void;
  abstract draw(ctx: Ctx): void;
  press(_key: Key) {}
  point(_x: number, _y: number) {}
  axis(a: Key, b: Key) {
    return Number(this.keys.has(b)) - Number(this.keys.has(a));
  }
  burst(x: number, y: number, color = gold, count = 14) {
    if (this.reduced) return;
    for (let i = 0; i < count; i++) {
      const a = (i * tau) / count,
        s = 55 + Math.random() * 110;
      this.particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.38, color });
    }
  }
  award(n: number, x: number, y: number, color = gold) {
    this.score += n;
    this.burst(x, y, color);
    blip("point");
  }
  update(dt: number) {
    if (this.over) return;
    this.time += dt;
    this.particles = this.particles.filter((p) => (p.life -= dt) > 0);
    for (const p of this.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 200 * dt;
    }
    this.step(dt);
  }
  render(c: Ctx) {
    c.save();
    this.draw(c);
    for (const p of this.particles) {
      c.globalAlpha = p.life / 0.38;
      c.fillStyle = p.color;
      c.fillRect(p.x, p.y, 4, 4);
    }
    c.restore();
  }
}
