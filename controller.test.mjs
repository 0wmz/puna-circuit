import assert from 'node:assert/strict';
import test from 'node:test';
import './controller.js';

const bot = globalThis.controller;
const F = 65536;
const point = (x, y, weight) => ({ x: x * F, y: y * F, weight, radius: 3 * F });
const gun = (speed, range, antiAir) => ({
  shellSpeed: speed * F, minRange: 0, maxRange: range * F, antiAir, aimTolerance: 14,
});

function setup() {
  const width = 48, height = 44;
  const map = {
    width, height, terrain: Array(width * height).fill(0),
    heights: Array(width * height).fill(10), spawns: [[5, 22], [42, 22]],
  };
  const rules = {
    terrainSpeed: { 0: F, 5: Math.round(F * 1.6), 8: 0 },
    units: {
      mbt: { gun: gun(3, 30, false), radius: F * 0.6, turnRate: 34 },
      scout: { gun: gun(2, 18, true), radius: F * 0.45, turnRate: 102 },
    },
  };
  const units = bot.draft().map((kind, i) => ({
    id: i + 1, kind, alive: true, x: (5.5 + 2 * (i >> 1)) * F, y: (20.5 + 4 * (i % 2)) * F,
    turret: 0, heading: 0, speed: 0, blocked: false, reload: 0, ammo: 5,
  }));
  const objectives = [point(24, 22, 4), point(12, 7, 2), point(36, 37, 2)];
  const h = { map, rules, objectives, side: 0, units };
  const o = { units, objectives, contacts: [], incoming: [], tick: 40, canMove: true };
  return { h, o, start: () => bot.hello(h), orders: () => bot.tick(o).units };
}

function contact(unit, kind = 'mbt') {
  return { id: 10, x: unit.x + F * 12, y: unit.y, hpFrac: F, kind, heading: 0, speed: 0, seenBy: [unit.id] };
}

test('the two scouts depart for opposite flanks', () => {
  const {start, orders} = setup();
  start();
  const [, , north, south] = orders();
  assert.ok(north.steer < 0 && south.steer > 0);
});

test('a friendly hull in the line of fire prevents a shot', () => {
  const { o, start, orders } = setup();
  o.contacts.push(contact(o.units[0]));
  start();
  assert.equal(orders()[0].fire, undefined);
  o.units[2].alive = false;
  const [first] = orders();
  assert.deepEqual(first.fire, [o.contacts[0].x, o.contacts[0].y]);
  o.units[0].reload = 12;
  assert.equal(orders()[0].fire, undefined);
});

test('anti-air capability and positive lead are applied per unit', () => {
  const { o, start, orders } = setup();
  start();
  const e = contact(o.units[2], 'drone');
  e.speed = F / 4;
  e.seenBy = [1, 3];
  o.contacts.push(e);
  const [tank, , scout] = orders();
  assert.equal(tank.fire, undefined);
  assert.ok(scout.fire[0] > e.x);
});

test('a wall with a gap deflects the route away from a straight drive', () => {
  const { h, o, start, orders } = setup();
  o.units.splice(1);
  for (let y = 0; y < 30; y++) h.map.terrain[y * h.map.width + 6] = 8;
  start();
  const [tank] = orders();
  assert.ok(tank.steer > 0);
  assert.equal(tank.throttle, 0);
});

test('orders are finite fixed-point integers on repeat initialization', () => {
  const {o, start, orders} = setup();
  start();
  const first = orders();
  for (const {steer, throttle} of first) {
    for (const x of [steer, throttle]) assert.ok(Number.isInteger(x) && Math.abs(x) <= F);
  }
  start();
  assert.deepEqual(orders(), first);
  o.canMove = false;
  assert.ok(orders().every(x => x.throttle === undefined));
});
