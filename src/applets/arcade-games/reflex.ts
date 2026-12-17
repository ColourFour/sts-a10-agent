import { blip } from "../sound";
import { isSuperHexagonCollision, type SuperHexagonWall } from "../classic-games/superHexagonMath";
import {
  Run,
  type Ctx,
  type Key,
  aqua,
  clamp,
  dot,
  gold,
  green,
  grid,
  palette,
  pink,
  sky,
  stars,
  tau,
  tile,
} from "./renderer";

const dirs = { up: [0, -1], down: [0, 1], right: [1, 0], left: [-1, 0] };
export class Snake extends Run {
  body = [208, 207, 206];
  food = 214;
  dir = dirs.right;
  queue: number[][] = [];
  tick = 0;
  press(k: Key) {
    if (k === "action" || this.queue.length === 2) return;
    const prev = this.queue.at(-1) ?? this.dir;
    if (dirs[k][0] * prev[0] + dirs[k][1] * prev[1] === 0) this.queue.push(dirs[k]);
  }
  step(dt: number) {
    this.tick += dt;
    const speed = Math.max(0.072, 0.158 - this.score * 0.00038);
    if (this.tick < speed) return;
    this.tick -= speed;
    this.dir = this.queue.shift() ?? this.dir;
    const x = (this.body[0] % 20) + this.dir[0],
      y = Math.floor(this.body[0] / 20) + this.dir[1];
    const head = x + y * 20,
      eat = head === this.food;
    if (x < 0 || x >= 20 || y < 0 || y >= 20 || this.body.slice(0, eat ? undefined : -1).includes(head)) {
      this.over = true;
      return;
    }
    this.body.unshift(head);
    if (!eat) {
      this.body.pop();
      return;
    }
    this.award(10, 32 + x * 24, 32 + y * 24);
    const free = Array.from({ length: 400 }, (_, i) => i).filter((id) => !this.body.includes(id));
    if (!free.length) {
      this.over = this.won = true;
      return;
    }
    this.food = free[Math.floor(Math.random() * free.length)];
  }
  draw(c: Ctx) {
    sky(c, "#041521", "#092d2b");
    c.lineWidth = 2;
    c.strokeStyle = green;
    c.strokeRect(19, 19, 482, 482);
    c.fillStyle = "#061724";
    for (let i = 0; i < 400; i++) c.fillRect(21 + (i % 20) * 24, 21 + Math.floor(i / 20) * 24, 22, 22);
    const fx = 32 + (this.food % 20) * 24,
      fy = 32 + Math.floor(this.food / 20) * 24;
    c.shadowColor = gold;
    c.shadowBlur = 16;
    dot(c, fx, fy, 8 + Math.sin(this.time * 6), gold);
    dot(c, fx - 2, fy - 2, 3, "#fff");
    c.shadowBlur = 0;
    this.body.forEach((id, i) => {
      const x = 32 + (id % 20) * 24,
        y = 32 + Math.floor(id / 20) * 24;
      tile(c, x - 11, y - 11, 22, 22, i === 0 ? "#dcff86" : i % 2 ? green : "#12d9aa");
      if (!i)
        for (const s of [-1, 1])
          dot(
            c,
            x + this.dir[0] * 4 + s * this.dir[1] * 5,
            y + this.dir[1] * 4 + s * this.dir[0] * 5,
            2.8,
            "#090832",
          );
    });
  }
}
export class Orbit extends Run {
  angle = -Math.PI / 2;
  walls: SuperHexagonWall[] = [];
  wait = 0;
  step(dt: number) {
    this.angle += this.axis("left", "right") * dt * 4.5;
    this.wait -= dt;
    if (this.wait <= 0) {
      const previous = this.walls.at(-1);
      const rotation = previous ? previous.rotation + (Math.random() - 0.5) * 3 : Math.random() * tau;
      this.walls.push({ radius: 260, gap: 0, rotation });
      this.wait = Math.max(0.82, 1.27 - this.time * 0.019);
    }
    for (const w of this.walls) w.radius -= dt * Math.min(202, 77 + this.time * 3);
    this.walls = this.walls.filter((w) => w.radius > 23);
    this.score = Math.floor(this.time * 10);
    this.over = isSuperHexagonCollision({ playerAngle: this.angle, walls: this.walls });
  }
  draw(c: Ctx) {
    sky(c, "#120626", "#241140");
    c.translate(260, 260);
    c.rotate(this.reduced ? 0 : this.time * 0.35);
    for (let i = 0; i < 12; i++) {
      c.rotate(tau / 12);
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(400, 0);
      c.lineTo(346, 200);
      c.closePath();
      c.fillStyle = i % 2 ? "#361654" : "#241139";
      c.fill();
    }
    for (let r = 24; r < 270; r += 34) {
      c.strokeStyle = "#ad6dd133";
      c.lineWidth = 1;
      c.beginPath();
      c.arc(0, 0, r, 0, tau);
      c.stroke();
    }
    for (const wall of this.walls) {
      c.beginPath();
      c.arc(0, 0, wall.radius, wall.rotation + tau / 6, wall.rotation + tau);
      c.strokeStyle = pink;
      c.shadowColor = pink;
      c.shadowBlur = 15;
      c.lineWidth = 12;
      c.stroke();
      c.lineWidth = 2;
      c.strokeStyle = "#ffcef0";
      c.stroke();
    }
    c.rotate(this.angle);
    c.shadowColor = aqua;
    c.fillStyle = this.over ? gold : aqua;
    c.beginPath();
    c.moveTo(54, 0);
    c.lineTo(34, -5.5);
    c.lineTo(34, 5.5);
    c.closePath();
    c.fill();
    dot(c, 0, 0, 15, "#0e0c25");
  }
}

const shapes = [
  ["1111"],
  ["11", "11"],
  ["010", "111"],
  ["100", "111"],
  ["001", "111"],
  ["011", "110"],
  ["110", "011"],
];
function piece(i: number) {
  return { rows: shapes[i], color: palette[i] };
}
export class Blocks extends Run {
  rows = Array.from({ length: 20 }, () => Array<string>(10).fill(""));
  bag: number[] = [];
  active = this.deal();
  next = this.deal();
  x = 3;
  y = 0;
  tick = 0;
  repeat = 0;
  lines = 0;
  deal() {
    if (!this.bag.length) {
      this.bag = shapes.map((_, i) => i);
      for (let i = 6; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [this.bag[i], this.bag[j]] = [this.bag[j], this.bag[i]];
      }
    }
    return piece(this.bag.pop()!);
  }
  fits(x: number, y: number, rows = this.active.rows) {
    return rows.every((row, j) => [...row].every((n, i) => n === "0" || this.rows[y + j]?.[x + i] === ""));
  }
  bottom() {
    let y = this.y;
    while (this.fits(this.x, y + 1)) y++;
    return y;
  }
  lock() {
    this.active.rows.forEach((row, j) =>
      [...row].forEach((n, i) => {
        if (n === "1") this.rows[this.y + j][this.x + i] = this.active.color;
      }),
    );
    this.rows = this.rows.filter((r) => !r.every(Boolean));
    const cleared = 20 - this.rows.length;
    this.lines += cleared;
    if (cleared) this.award(100 * cleared ** 2, 260, 24 * this.y + 26);
    else blip("bounce");
    while (this.rows.length < 20) this.rows.unshift(Array<string>(10).fill(""));
    this.active = this.next;
    this.next = this.deal();
    this.x = 3;
    this.y = this.tick = 0;
    if (!this.fits(this.x, 0)) this.over = true;
  }
  press(k: Key) {
    if (k === "up") {
      const rotated = [...this.active.rows[0]].map((_, i) =>
        this.active.rows
          .map((r) => r[i])
          .reverse()
          .join(""),
      );
      for (const n of [0, 1, -1, 2, -2])
        if (this.fits(this.x + n, this.y, rotated)) {
          this.x += n;
          this.active = { ...this.active, rows: rotated };
          blip("tap");
          break;
        }
    } else if (k === "action") {
      this.y = this.bottom();
      this.lock();
    } else if (k === "down") {
      if (this.fits(this.x, this.y + 1)) this.y++;
    } else {
      const x = this.x + (k === "left" ? -1 : 1);
      if (this.fits(x, this.y)) this.x = x;
      this.repeat = 0.17;
    }
  }
  step(dt: number) {
    const move = this.axis("left", "right");
    if ((this.repeat -= dt) <= 0 && move) {
      this.press(move < 0 ? "left" : "right");
      this.repeat = 0.067;
    }
    this.tick += dt;
    if (this.tick > (this.keys.has("down") ? 0.048 : Math.max(0.13, 0.68 - 0.018 * this.lines))) {
      this.tick = 0;
      if (this.fits(this.x, this.y + 1)) this.y++;
      else this.lock();
    }
  }
  draw(c: Ctx) {
    sky(c, "#100e33", "#321049");
    stars(c, this.reduced ? 0 : this.time);
    grid(c, this.time, "#935df255");
    c.strokeStyle = aqua;
    c.lineWidth = 2;
    c.strokeRect(138, 18, 244, 484);
    this.rows.forEach((row, y) =>
      row.forEach((n, x) => {
        if (n) tile(c, 141 + x * 24, 21 + y * 24, 22, 22, n);
        else {
          c.fillStyle = "#090922";
          c.fillRect(140 + x * 24, 20 + y * 24, 23, 23);
        }
      }),
    );
    c.font = "bold 19px monospace";
    c.fillStyle = aqua;
    c.fillText("NEXT", 412, 65);
    c.fillText("LINES", 36, 65);
    c.fillStyle = "white";
    c.fillText(String(this.lines), 48, 96);
    const preview = this.next;
    preview.rows.forEach((r, j) =>
      [...r].forEach((n, i) => {
        if (n === "1") tile(c, 441 - 11 * r.length + i * 22, 86 + j * 22, 20, 20, preview.color);
      }),
    );
    const ghost = this.bottom();
    this.active.rows.forEach((r, j) =>
      [...r].forEach((n, i) => {
        if (n === "0") return;
        const x = 141 + 24 * (this.x + i);
        c.strokeStyle = this.active.color;
        c.globalAlpha = 0.55;
        c.strokeRect(x + 1, 22 + (ghost + j) * 24, 20, 20);
        c.globalAlpha = 1;
        tile(c, x, 21 + (this.y + j) * 24, 22, 22, this.active.color);
      }),
    );
  }
}

export class Rally extends Run {
  paddle = 260;
  x = 260;
  y = 405;
  vx = 185;
  vy = -250;
  trail: number[][] = [];
  targets = this.field();
  field() {
    return Array.from({ length: 40 }, (_, i) => ({
      x: 64 + (i % 8) * 56,
      y: 56 + Math.floor(i / 8) * 32,
      row: Math.floor(i / 8),
    }));
  }
  constructor(public mode: "bubble" | "wall" | "brick") {
    super();
    if (mode === "wall") {
      this.x = 80;
      this.y = 260;
      this.vx = 247;
      this.vy = 163;
    }
  }
  point(x: number, y: number) {
    this.paddle = clamp(this.mode === "wall" ? y : x, 52, 468);
  }
  step(dt: number) {
    const wall = this.mode === "wall",
      bubble = this.mode === "bubble";
    const shift = (wall ? this.axis("up", "down") : this.axis("left", "right")) * dt * 395;
    this.paddle = clamp(this.paddle + shift, 52, 468);
    this.trail.unshift([this.x, this.y]);
    this.trail.length = Math.min(this.trail.length, 13);
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    if ((this.y < 10 && this.vy < 0) || (wall && this.y > 510 && this.vy > 0)) {
      this.vy *= -1;
      blip("bounce");
    }
    if ((this.x > 510 && this.vx > 0) || (!wall && this.x < 10 && this.vx < 0)) {
      this.vx *= -1;
      blip("bounce");
    }
    const depth = wall ? 520 - this.x : this.y,
      offset = (wall ? this.y : this.x) - this.paddle;
    if (depth >= 458 && depth <= 479 && Math.abs(offset) <= 59 && (wall ? this.vx < 0 : this.vy > 0)) {
      const angle = clamp(offset / 53, -1, 1) * 1.04;
      const speed = Math.min(570, Math.hypot(this.vx, this.vy) + (wall ? 24 : 6));
      const along = speed * Math.sin(angle),
        away = speed * Math.cos(angle);
      this.vx = wall ? away : along;
      this.vy = wall ? along : -away;
      if (wall) this.award(1, this.x, this.y);
      else {
        this.burst(this.x, this.y, aqua, 6);
        blip("bounce");
      }
    }
    if (depth > 530) {
      this.over = true;
      return;
    }
    if (wall) return;
    for (const [i, target] of this.targets.entries()) {
      const dx = this.x - target.x,
        dy = this.y - target.y;
      if (bubble ? Math.hypot(dx, dy) > 22 : Math.abs(dx) > 33 || Math.abs(dy) > 19) continue;
      this.targets.splice(i, 1);
      if (!bubble) {
        if (Math.abs(dx) - 24 > Math.abs(dy) - 10) this.vx = Math.sign(dx) * Math.abs(this.vx);
        else this.vy = (dy > 0 ? 1 : -1) * Math.abs(this.vy);
      }
      this.award(bubble ? 20 : 25, target.x, target.y, palette[target.row]);
      if (!this.targets.length) {
        this.score += bubble ? 200 : 250;
        if (bubble) this.targets = this.field();
        else this.over = this.won = true;
      }
      break;
    }
  }
  draw(c: Ctx) {
    const wall = this.mode === "wall",
      bubble = this.mode === "bubble";
    const t = this.reduced ? 0 : this.time;
    sky(c, bubble ? "#14396b" : "#180c34", bubble ? "#087e9e" : wall ? "#561572" : "#392345");
    stars(c, t);
    if (!bubble) grid(c, t, wall ? "#ff71ee61" : "#37ebff40");
    if (wall) {
      tile(c, 38, this.paddle - 52, 14, 104, aqua);
      c.fillStyle = pink;
      c.fillRect(513, 0, 7, 520);
    } else {
      for (const { x, y, row } of this.targets) {
        if (bubble) {
          const color = palette[(row + Math.floor(x / 56)) % 7];
          dot(c, x, y, 13, color);
          dot(c, x, y, 11, "#243160a1");
          dot(c, x - 4, y - 5, 3, "white");
          dot(c, x + 5, y + 6, 1.6, color);
        } else tile(c, x - 24, y - 10, 48, 20, palette[row]);
      }
      tile(c, this.paddle - 52, 468, 104, 14, pink);
      tile(c, this.paddle - 32, 467, 64, 15, "#fafaff");
    }
    this.trail.forEach(([x, y], i) => dot(c, x, y, 9 - i * 0.67, "#ffe38750"));
    c.shadowBlur = 14;
    c.shadowColor = gold;
    dot(c, this.x, this.y, 10, gold);
    dot(c, this.x - 1, this.y - 1, 7, "white");
  }
}
