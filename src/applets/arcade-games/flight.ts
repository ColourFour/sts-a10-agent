import { blip } from "../sound";
import {
  Run,
  type Ctx,
  type Key,
  aqua,
  city,
  clamp,
  dot,
  gold,
  green,
  pink,
  sky,
  sprite,
  stars,
  tau,
  tile,
} from "./renderer";

export class Wing extends Run {
  y = 250;
  velocity = -260;
  gates = [{ x: 430, y: 240, passed: false }];
  press(k: Key) {
    if (k === "action" || k === "up") {
      this.velocity = -325;
      blip("tap");
    }
  }
  step(dt: number) {
    this.velocity += 960 * dt;
    this.y += this.velocity * dt;
    for (const gate of this.gates) {
      gate.x -= dt * Math.min(278, 162 + this.score * 4);
      if (gate.x < 94 && gate.x + 54 > 66 && Math.abs(this.y - gate.y) > 67) this.over = true;
      if (!gate.passed && gate.x + 54 < 66) {
        gate.passed = true;
        this.award(1, 86, this.y);
      }
    }
    if (this.y < 14 || this.y > 506) this.over = true;
    if (this.gates[0].x < -60) this.gates.shift();
    const prev = this.gates.at(-1)!;
    if (prev.x < 300)
      this.gates.push({ x: 550, y: clamp(prev.y + Math.random() * 290 - 145, 117, 403), passed: false });
  }
  draw(c: Ctx) {
    city(c, this.reduced ? 0 : this.time, true);
    for (const gate of this.gates) {
      for (const sign of [-1, 1]) {
        const y = gate.y + sign * 81;
        tile(c, gate.x + 4, sign < 0 ? 0 : y, 46, sign < 0 ? y : 520 - y, "#321953");
        c.fillStyle = "#29def0";
        c.fillRect(gate.x + 9, sign < 0 ? 0 : y, 4, sign < 0 ? y : 520 - y);
        tile(c, gate.x, sign < 0 ? y - 16 : y, 54, 16, aqua);
      }
    }
    c.save();
    c.translate(80, this.y);
    c.rotate(clamp(this.velocity / 730, -0.45, 0.65));
    sprite(
      c,
      0,
      0,
      3,
      [
        "    1111   ",
        "   133331  ",
        "  13333031 ",
        "1113333031 ",
        " 1222333322",
        "  1224441  ",
        "   14441   ",
        "    111    ",
      ],
      ["#17073d", "#53205c", "#ff782e", gold, "#fff"],
    );
    sprite(c, -10, Math.sin(this.time * 19) * 5, 3, ["11111", "12221", " 111 "], ["", "#ff7247", "#fff6db"]);
    c.restore();
  }
}

type Shot = { x: number; y: number; vx: number; vy: number };
const ship = [
  "      1      ",
  "      1      ",
  "     131     ",
  "     131     ",
  "  2  121  2  ",
  "  2 12221 2  ",
  "  111222111  ",
  " 11311111311 ",
  "11332   23311",
  "2  3     3  2",
];
export class Drift extends Run {
  x = 260;
  y = 260;
  vx = 0;
  vy = 0;
  angle = -Math.PI / 2;
  cool = 0;
  spawn = 1.4;
  rocks = [
    { x: 262, y: 66, vx: 0, vy: 39, r: 22 },
    { x: 39, y: 368, vx: 47, vy: -13, r: 28 },
    { x: 480, y: 392, vx: -36, vy: 15, r: 18 },
  ];
  shots: Shot[] = [];
  press(k: Key) {
    if (k === "action") this.fire();
  }
  fire() {
    if (this.cool > 0) return;
    this.shots.push({ x: this.x, y: this.y, vx: 440 * Math.cos(this.angle), vy: 440 * Math.sin(this.angle) });
    blip("fire");
    this.cool = 0.155;
  }
  step(dt: number) {
    this.angle += this.axis("left", "right") * dt * 4.45;
    if (this.keys.has("up")) {
      this.vx += Math.cos(this.angle) * 245 * dt;
      this.vy += Math.sin(this.angle) * 245 * dt;
    }
    const friction = Math.min(Math.pow(0.993, dt * 120), 255 / Math.hypot(this.vx, this.vy));
    this.vx *= friction;
    this.vy *= friction;
    this.x = (this.x + this.vx * dt + 520) % 520;
    this.y = (this.y + this.vy * dt + 520) % 520;
    this.cool -= dt;
    this.spawn -= dt;
    if (this.keys.has("action")) this.fire();
    if (this.spawn <= 0) {
      const a = Math.random() * tau;
      const x = 260 + Math.cos(a) * 398,
        y = 260 + Math.sin(a) * 398;
      const heading = Math.atan2(this.y - y, this.x - x) + (Math.random() - 0.5) * 0.65;
      const speed = 69 + Math.random() * 43 + Math.min(70, this.time);
      this.rocks.push({
        x,
        y,
        r: 14 + Math.random() * 18,
        vx: speed * Math.cos(heading),
        vy: speed * Math.sin(heading),
      });
      this.spawn = Math.max(0.48, 1.55 - this.time * 0.02);
    }
    for (const shot of this.shots) {
      shot.x += shot.vx * dt;
      shot.y += shot.vy * dt;
    }
    this.shots = this.shots.filter((s) => s.x > 0 && s.x < 520 && s.y > 0 && s.y < 520);
    this.rocks = this.rocks.filter((r) => {
      r.x += r.vx * dt;
      r.y += r.vy * dt;
      const hit = this.shots.findIndex((s) => Math.hypot(r.x - s.x, r.y - s.y) < r.r + 3);
      if (hit >= 0) {
        this.shots.splice(hit, 1);
        this.award(Math.max(10, Math.round(40 - r.r)), r.x, r.y, pink);
        return false;
      }
      if (Math.hypot(this.x - r.x, this.y - r.y) < r.r + 10) this.over = true;
      return Math.hypot(r.x - 260, r.y - 260) < 404;
    });
  }
  draw(c: Ctx) {
    sky(c, "#100e32", "#391453");
    stars(c, this.reduced ? 0 : this.time);
    c.save();
    c.globalAlpha = 0.54;
    dot(c, 461, 61, 104, "#a946b0");
    dot(c, 476, 48, 98, "#482564");
    c.strokeStyle = "#e588fa";
    c.lineWidth = 5;
    c.beginPath();
    c.ellipse(461, 61, 158, 23, -0.4, 0, tau);
    c.stroke();
    c.restore();
    for (const rock of this.rocks) {
      c.save();
      c.translate(rock.x, rock.y);
      c.rotate(this.time * 0.48 + rock.r);
      c.beginPath();
      for (let i = 0; i < 12; i++) {
        const a = (i * tau) / 12,
          r = rock.r * (0.94 + 0.09 * Math.cos(i * 37));
        c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      c.closePath();
      c.fillStyle = "#755674";
      c.strokeStyle = "#ffba9f";
      c.lineWidth = 2;
      c.fill();
      c.stroke();
      dot(c, -rock.r * 0.32, 2, rock.r * 0.38, "#443559");
      dot(c, rock.r * 0.3, -rock.r * 0.4, rock.r * 0.17, "#ad7786");
      c.restore();
    }
    for (const s of this.shots) {
      dot(c, s.x, s.y, 6, "#3bffff65");
      dot(c, s.x, s.y, 3, "#efffff");
    }
    c.save();
    c.translate(this.x, this.y);
    c.rotate(this.angle + Math.PI / 2);
    if (this.keys.has("up")) {
      dot(c, 0, 10, 6, "#00baff");
      dot(c, 0, 16, 3, aqua);
    }
    sprite(c, 0, 0, 3, ship, ["", "#f1f4ff", pink, aqua]);
    c.restore();
  }
}

export class Invaders extends Run {
  x = 260;
  wave = 1;
  dir = 1;
  cool = 0;
  enemyWait = 2;
  fleet = this.squad();
  shots: Shot[] = [];
  squad() {
    return Array.from({ length: 32 }, (_, i) => ({
      x: 55 + 53 * (i % 8),
      y: 55 + 41 * Math.floor(i / 8),
      row: Math.floor(i / 8),
    }));
  }
  point(x: number) {
    this.x = clamp(x, 22, 498);
  }
  press(k: Key) {
    if (k === "action") this.fire();
  }
  fire() {
    if (this.cool > 0) return;
    this.shots.push({ x: this.x, y: 460, vx: 0, vy: -470 });
    blip("fire");
    this.cool = 0.23;
  }
  step(dt: number) {
    this.point(this.x + this.axis("left", "right") * dt * 310);
    this.cool -= dt;
    this.enemyWait -= dt;
    if (this.keys.has("action")) this.fire();
    if (this.enemyWait <= 0) {
      const target = this.fleet[Math.floor(Math.random() * this.fleet.length)];
      this.shots.push({ x: target.x, y: target.y, vx: 0, vy: Math.min(285, 150 + this.wave * 10) });
      this.enemyWait = Math.max(0.54, 1.55 - 0.14 * this.wave);
    }
    const dx = this.dir * dt * (46 + this.wave * 8 + (32 - this.fleet.length) * 3);
    const turn = this.fleet.some((f) => f.x + dx > 500 || f.x + dx < 20);
    if (turn) this.dir *= -1;
    for (const f of this.fleet) {
      if (turn) f.y += 15;
      else f.x += dx;
      if (f.y >= 451) this.over = true;
    }
    this.shots = this.shots.filter((s) => {
      s.y += s.vy * dt;
      if (s.vy < 0) {
        const hit = this.fleet.findIndex((f) => Math.abs(s.x - f.x) < 19 && Math.abs(s.y - f.y) < 14);
        if (hit >= 0) {
          this.fleet.splice(hit, 1);
          this.award(15, s.x, s.y, aqua);
          return false;
        }
      } else if (Math.abs(s.y - 475) < 14 && Math.abs(s.x - this.x) < 17) this.over = true;
      return s.y >= 0 && s.y < 520;
    });
    if (!this.fleet.length && !this.over) {
      this.award(250, 260, 260);
      this.wave++;
      this.fleet = this.squad();
      this.shots = [];
      this.enemyWait = 2;
    }
  }
  draw(c: Ctx) {
    city(c, this.reduced ? 0 : this.time);
    c.fillStyle = "#0b05219c";
    c.fillRect(0, 0, 520, 520);
    c.font = "bold 14px monospace";
    c.fillStyle = "#f0dcff";
    c.fillText("WAVE " + this.wave, 15, 24);
    for (const f of this.fleet) {
      const flap = Math.sin(this.time * 8 + f.row) > 0;
      sprite(
        c,
        f.x,
        f.y,
        3,
        [
          "  1     1  ",
          "   11111   ",
          " 112111211 ",
          "11100100111",
          "11111111111",
          "1  11111  1",
          flap ? "  11   11  " : " 1       1 ",
        ],
        ["#180730", [pink, gold, green, aqua][f.row], "#fff"],
      );
    }
    for (const s of this.shots) {
      c.fillStyle = s.vy < 0 ? aqua : pink;
      c.fillRect(s.x - 3, s.y - 8, 6, 16);
      c.fillStyle = "white";
      c.fillRect(s.x - 1, s.y - 6, 2, 12);
    }
    sprite(c, this.x, 475, 3, ship, ["", "white", aqua, pink]);
  }
}
