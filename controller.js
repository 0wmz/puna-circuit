// Puna Circuit | Armor S3
// A weighted route to each scoring area is shared by the whole team.
// The two fast vehicles separate early. The pair at the central point
// approaches on different lines, leaving space for each other's shots.
globalThis.controller = (() => {
  'use strict';
  const FP = 65536;
  const RAD = Math.PI / 2048;
  const { abs, min, max, floor, round, hypot, sin, cos, atan2, sqrt } = Math;
  const delta = (to, from) => ((round(to - from) + 6144) & 4095) - 2048;
  const angle = (dx, dy) => atan2(dy, dx) / RAD;
  const clamp = (v, a, b) => min(b, max(a, v));
  const dist = (a, b) => hypot(a.x - b.x, a.y - b.y) / FP;
  let terrain, height, W, H, rules, side, goals, spawn, opposite, cost, plan;
  let center, near, far, fields;
  const packed = (x, y) => floor(y) * W + floor(x);

  function draft() {
    return ['mbt', 'mbt', 'scout', 'scout'];
  }

  // Dial's shortest-path queue. Buckets are indexed by integer travel
  // cost, so visiting the map doesn't require sorting a list of tiles.
  function distanceField(goal) {
    const size = W * H, d = new Uint32Array(size).fill(0x3fffffff);
    const buckets = [], offsets = [1, W, -1, -W];
    const gx = goal.x / FP, gy = goal.y / FP, start = packed(gx, gy);
    const seed = i => {
      if (cost[i] && d[i]) { d[i] = 0; buckets[0].push(i); }
    };
    buckets.push([]);
    seed(start);
    if (!buckets[0].length) {
      for (let r = 1; r <= 5 && !buckets[0].length; r++) {
        for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) seed(start + a * W + b);
      }
    }
    for (let time = 0; time < buckets.length; time++) {
      const bucket = buckets[time];
      if (!bucket) continue;
      for (let k = 0; k < bucket.length; k++) {
        const i = bucket[k];
        if (time !== d[i]) continue;
        const x = i % W;
        for (let j = 0; j < 4; j++) {
          if ((j === 0 && x === W - 1) || (j === 2 && x === 0)) continue;
          const z = i + offsets[j];
          if (!cost[z] || d[z] <= time) continue;
          const climb = min(11, max(0, height[i] - height[z]) >> 1);
          const candidate = time + cost[z] + climb;
          if (candidate >= d[z]) continue;
          d[z] = candidate;
          (buckets[candidate] || (buckets[candidate] = [])).push(z);
        }
      }
      buckets[time] = null;
    }
    return d;
  }

  function hello(h) {
    rules = h.rules;
    side = h.side;
    W = h.map.width;
    H = h.map.height;
    terrain = h.map.terrain;
    height = h.map.heights;
    goals = h.objectives;
    spawn = h.map.spawns[side];
    opposite = h.map.spawns[1 - side];
    cost = new Uint8Array(W * H);
    for (let i = 0; i < cost.length; i++) {
      const v = rules.terrainSpeed[terrain[i]];
      if (v > 0) cost[i] = round(8 * FP / v);
    }
    center = goals.reduce((best, p, i) => p.weight > goals[best].weight ? i : best, 0);
    fields = goals.map(distanceField);
    const home = packed(spawn[0], spawn[1]);
    const wings = goals.map((_, i) => i).filter(i => i !== center);
    wings.sort((a, b) => fields[a][home] - fields[b][home]);
    near = wings[0] ?? center;
    far = wings[1] ?? center;
    plan = {};
    const list = h.units;
    const byLane = list.filter(u => u.kind !== 'scout').sort((a, b) => a.y - b.y);
    const fast = list.filter(u => u.kind === 'scout').sort((a, b) => a.y - b.y);
    const left = goals[near].y < goals[far].y ? near : far;
    for (const u of list) {
      let goal = center;
      if (u === fast[0]) goal = left;
      if (u === fast[1]) goal = left === near ? far : near;
      plan[u.id] = { goal, lane: u === byLane[0] ? -1 : 1, stuck: 0, reverse: 0, aim: 0 };
    }
  }

  function clear(x, y, tx, ty) {
    const dx = tx - x, dy = ty - y, count = Math.ceil(3 * max(abs(dx), abs(dy)));
    let prev = packed(x, y);
    for (let i = 1; i <= count; i++) {
      const k = packed(x + dx * i / count, y + dy * i / count);
      if (!cost[k]) return false;
      if (abs(k - prev) > 1 && abs(k - prev) !== W) {
        if (!cost[prev + (k % W - prev % W)] || !cost[k - (k % W - prev % W)]) return false;
      }
      prev = k;
    }
    return true;
  }

  function waypoint(u, p) {
    const x = u.x / FP, y = u.y / FP, goal = goals[p.goal];
    const d = fields[p.goal], gx = goal.x / FP, gy = goal.y / FP;
    let i = packed(x, y), tx = gx, ty = gy;
    if (dist(u, goal) < 10 && clear(x, y, gx, gy)) return [gx, gy];
    const offsets = p.lane < 0 ? [-W, -1, 1, W] : [W, 1, -1, -W];
    for (let n = 0; n < 8; n++) {
      let next = i;
      for (const step of offsets) {
        const k = i + step;
        if (d[k] < d[next] && abs(k % W - i % W) <= 1) next = k;
      }
      if (next === i) break;
      const nx = next % W + 0.5, ny = floor(next / W) + 0.5;
      if (n > 0 && !clear(x, y, nx, ny)) break;
      tx = nx; ty = ny;
      i = next;
    }
    return [tx, ty];
  }

  function steer(order, u, heading, gas) {
    const turn = delta(heading, u.heading);
    order.steer = round(FP * clamp(turn / rules.units[u.kind].turnRate, -1, 1));
    order.throttle = round(FP * gas * clamp((885 - abs(turn)) / 526, 0, 1));
  }

  function travel(o, u, p, order, enemy) {
    const g = goals[p.goal], r = g.radius / FP;
    const gap = dist(g, u), x = u.x / FP, y = u.y / FP;
    const threat = o.incoming.find(s => dist(u, s) < 3.7 && s.ticks > 2);
    const hold = gap < r - (u.kind === 'mbt' ? 1.65 : 2.3);
    if (threat) {
      const away = angle(u.x - threat.x, u.y - threat.y);
      steer(order, u, abs(delta(away, u.heading)) > 780 ? u.heading : away, 1);
      return;
    }
    if (hold) {
      const face = enemy || { x: opposite[0] * FP, y: opposite[1] * FP };
      steer(order, u, angle(face.x - u.x, face.y - u.y), 0);
      p.stuck = p.reverse = 0;
      return;
    }
    if (u.blocked) p.stuck++; else p.stuck = max(0, p.stuck - 1);
    if (p.stuck >= 8) {
      p.reverse = 14; p.stuck = 0; p.lane *= -1;
    }
    if (p.reverse > 0) {
      order.throttle = -FP;
      order.steer = p.lane * FP;
      p.reverse--;
      return;
    }
    let [tx, ty] = waypoint(u, p);
    let heading = angle(tx - x, ty - y);
    let gas = gap < r + 1.2 ? 0.55 : 1;
    for (const v of o.units) {
      if (v.id === u.id || !v.alive || dist(u, v) > 3.6) continue;
      const a = delta(angle(v.x - u.x, v.y - u.y), heading);
      if (abs(a) > 740) continue;
      const sign = abs(a) > 40 ? -Math.sign(a) : p.lane;
      const offset = heading + sign * (740 - abs(a)) * 0.82;
      if (clear(x, y, x + 2 * cos(offset * RAD), y + 2 * sin(offset * RAD))) heading = offset;
      else if (v.speed > 0 && u.id > v.id) gas = 0.25;
    }
    steer(order, u, heading, gas);
  }

  function target(o, u, p) {
    const spec = rules.units[u.kind], gun = spec.gun;
    let best = -Infinity, choice;
    for (const e of o.contacts) {
      const d = dist(u, e);
      if (e.kind === 'drone' && !gun.antiAir) continue;
      const seen = e.seenBy.includes(u.id);
      const health = e.hpFrac / FP, align = abs(delta(angle(e.x - u.x, e.y - u.y), u.turret));
      const score = (seen ? 70 : 0) + (d * FP < gun.maxRange ? 50 : 0) - d * 1.75
        + (e.kind === 'mbt' ? 15 : e.kind === 'missile' ? 13 : 0)
        + (p.aim === e.id ? 8 : 0) + 30 * (1 - health) - align / 70;
      if (score > best) { best = score; choice = e; }
    }
    if (choice) p.aim = choice.id;
    return choice;
  }

  function safeLine(o, u, aimX, aimY) {
    const dx = aimX - u.x, dy = aimY - u.y, len = dx * dx + dy * dy;
    if (len < 1) return false;
    for (const v of o.units) {
      if (!v.alive || v.id === u.id || v.kind === 'drone') continue;
      const t = ((v.x - u.x) * dx + (v.y - u.y) * dy) / len;
      if (t <= 0 || t > 1.03) continue;
      const margin = rules.units[v.kind].radius + FP * 0.28;
      if (hypot(u.x + t * dx - v.x, u.y + t * dy - v.y) < margin) return false;
    }
    return true;
  }

  function attack(o, u, e, order) {
    if (!e) {
      order.aimAt = [opposite[0] * FP, opposite[1] * FP];
      return;
    }
    const gun = rules.units[u.kind].gun;
    const d = dist(u, e) * FP;
    const lead = d / gun.shellSpeed * e.speed;
    const ax = clamp(round(e.x + cos(e.heading * RAD) * lead), 0, W * FP - 1);
    const ay = clamp(round(e.y + sin(e.heading * RAD) * lead), 0, H * FP - 1);
    order.aimAt = [ax, ay];
    if (u.reload > 0 || u.ammo === 0 || d > gun.maxRange || d < gun.minRange) return;
    if (!e.seenBy.includes(u.id) && d > gun.maxRange * 0.93) return;
    const off = abs(delta(angle(ax - u.x, ay - u.y), u.turret));
    if (off > gun.aimTolerance || !safeLine(o, u, ax, ay)) return;
    order.fire = [ax, ay];
  }

  function tick(o) {
    const units = [];
    for (const u of o.units) {
      if (!u.alive) continue;
      const p = plan[u.id], order = { id: u.id };
      const e = target(o, u, p);
      if (o.canMove) travel(o, u, p, order, e);
      attack(o, u, e, order);
      units.push(order);
    }
    return { units };
  }
  return { draft, hello, tick };
})();
