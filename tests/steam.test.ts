import test from "node:test";
import assert from "node:assert/strict";
import {
  machines,
  steamEngine,
  controls,
  defaults,
  getMachine,
} from "../src/sim/catalog";
import { flywheel, wheelAngle } from "../src/sim/flywheel";
import { rpmRad, rad } from "../src/sim/common";
import { steam, steamTable, steamTrace, heatingTable } from "../src/sim/steam";
import { initial, advance, retune } from "../src/sim/bench";
import { beamMotion, beamSize, crosshead } from "../src/sim/steamMotion";
import { pumpMotion, pumpTrace, pumpStroke } from "../src/sim/newcomen";
import { sample } from "../src/sim/recorder";
const near = (a: number, b: number, eps = 1e-8) =>
  assert.ok(Math.abs(a - b) <= eps * Math.max(1, Math.abs(b)), a + " vs " + b);
for (const m of machines.filter(steamEngine)) {
  test(
    m.name + " energy balance closes at rest, full speed and control corners",
    () => {
      const p = defaults(m);
      const keys = controls(m)[0].items;
      for (let bits = 0; bits < 2 ** keys.length; bits++) {
        const q = { ...p };
        keys.forEach((v, j) => (q[v.key] = bits & (1 << j) ? v.max : v.min));
        for (const rpm of [0, m.limit * 0.3, m.limit * 0.9, m.limit * 1.2]) {
          const r = steam(m, q, rpm);
          const s = r.steam!;
          assert.ok(s.mass >= 0 && s.boiler >= 0 && s.pumpPower >= 0);
          near(s.boiler + s.pumpPower, s.loss + s.rejected + r.power);
          near(s.net, s.boiler - s.rejected - s.loss);
          near(r.input, r.power + r.heat);
          assert.ok(r.efficiency >= 0 && r.efficiency < 1);
          assert.ok(s.rejected >= 0 && s.loss >= -1e-8);
          assert.ok(s.inlet.T >= s.boiling && s.inlet.P > s.outlet.P);
          for (const stage of s.stages) {
            assert.ok(stage.inlet.P > stage.outlet.P);
            assert.ok(stage.release.P >= stage.outlet.P - 1e-6);
            assert.ok(stage.work > 0 && stage.work <= stage.available);
            assert.ok(stage.outlet.s >= stage.inlet.s - 0.001);
          }
        }
      }
    },
  );
  if (m.kind === "newcomen") continue;
  test(
    m.name +
      " reaches its loaded operating range and preserves wall energy when edited",
    () => {
      const p = defaults(m);
      let f = initial(m, p);
      for (let i = 0; i < 100; i++) f = advance(m, p, f, 0.05, 0.02);
      assert.ok(f.r.rpm > m.limit * 0.3 && f.r.rpm < m.limit);
      const changed = retune(m, { ...p, superheat: p.superheat + 5 }, f);
      near(changed.body.temp, f.body.temp);
      near(changed.r.steam!.inlet.T - f.r.steam!.inlet.T, 5);
      assert.ok(sample(changed, p).steam_kg_s! > 0);
    },
  );
  if (m.kind === "steamTurbine") continue;
  test(
    m.name +
      " indicator area agrees with independent flow work and all stages pass the same mass",
    () => {
      const p = defaults(m);
      const r = steam(m, p, m.limit / 2),
        s = r.steam!;
      const strokeMass = (s.mass * 30) / r.rpm;
      for (const [idx, stage] of s.stages.entries()) {
        near((stage.swept * p.cutoff) / 100 / stage.inlet.v, strokeMass);
        if (idx) {
          const prev = s.stages[idx - 1];
          assert.ok(stage.swept > prev.swept);
          assert.equal(prev.outlet, stage.inlet);
        }
        for (const c of [stage.head, stage.rear]) {
          let W = 0;
          for (let i = 0; i < 360; i++) {
            const a = c[i],
              b = c[i + 1];
            W += ((b.volume - a.volume) * (a.pressure + b.pressure)) / 2;
            near(stage.head[i].volume + stage.rear[i].volume, stage.swept);
          }
          near(W, stage.available * strokeMass, 0.0003);
        }
        const trace = steamTrace(m, p, r.rpm, r.torque, idx);
        near(trace.reduce((a, v) => a + v.torque, 0) / 360, r.torque);
        let period = 0,
          work = 0;
        for (const [i, a] of trace.entries()) {
          const b = trace[(i + 1) % trace.length];
          assert.equal(a.continuous_turn, 1);
          const sector = (a.torque + b.torque) / 2;
          const dt = (2 * rad) / ((a.rpm + b.rpm) * rpmRad);
          work += sector * rad;
          period += dt;
          near(a.power * 1000, a.torque * a.rpm * rpmRad);
          const dK = (p.inertia / 2) * rpmRad ** 2 * (b.rpm ** 2 - a.rpm ** 2);
          near(dK, (sector - r.torque) * rad);
          near(dK, b.net_work_J - a.net_work_J);
        }
        near(period, 60 / r.rpm);
        near(work / period, r.power);
      }
      const table = steamTable(s);
      assert.equal(table.length, 3 + m.n);
      assert.ok(table.every((a) => a.flow_kg_s === s.mass));
    },
  );
}
test("cut-off alters steam use, release state and output while held at the same shaft speed", () => {
  const m = getMachine("steam"),
    p = defaults(m);
  const a = steam(m, p, 200);
  p.cutoff = 70;
  const b = steam(m, p, 200);
  assert.ok(b.steam!.mass > a.steam!.mass && b.torque > a.torque);
  assert.ok(b.steam!.stages[0].release.P > a.steam!.stages[0].release.P);
  assert.ok(b.efficiency < a.efficiency);
  assert.equal(b.steam!.closed, false);
});
test("beam pins, crossheads and links maintain fixed lengths throughout a turn", () => {
  const { span, pivot, r, axle, link, rod } = beamSize;
  for (let i = 0; i < 720; i++) {
    const { x, y, dx, dy, slide, travel } = beamMotion(i / 2);
    near(Math.hypot(x - span, y - axle), r);
    near(Math.hypot(dx, dy), span);
    near(Math.hypot(x - dx, y - pivot - dy), rod);
    near(Math.hypot(span - dx, pivot - dy - slide), link);
    assert.ok(travel >= -1e-9 && travel <= 1 + 1e-9);
    for (const [r, L] of [
      [0.5, 1.95],
      [0.367, 1.134],
    ]) {
      const c = crosshead(i / 2, r, L);
      near(Math.hypot(c.pin - c.along, c.side), L);
      assert.ok(c.travel >= -1e-9 && c.travel <= 1 + 1e-9);
    }
  }
});

test("water heating separates sensible, latent and superheat energy and gives a boiling plateau", () => {
  for (const m of machines.filter(steamEngine)) {
    const p = defaults(m),
      f = initial(m, p),
      s = f.r.steam!;
    const { sensible, latent, superheat, total, rows } = heatingTable(s);
    near(sensible + latent + superheat, total);
    near(total * s.mass, s.boiler);
    near(rows[0].temperature_C, s.pump.T - 273.15);
    near(rows.at(-1)!.temperature_C, s.inlet.T - 273.15);
    near(rows.at(-1)!.vapor_mass_pct, 100);
    for (const [i, row] of rows.entries()) {
      assert.ok(row.vapor_volume_pct >= row.vapor_mass_pct - 1e-8);
      if (i)
        assert.ok(row.temperature_C + 0.000001 >= rows[i - 1].temperature_C);
      if (row.vapor_mass_pct > 0.00001 && row.vapor_mass_pct < 99.99999) {
        near(row.temperature_C, s.boiling - 273.15);
        near(
          row.vapor_mass_pct,
          ((row.energy_kJ_kg * 1000 - sensible) / latent) * 100,
        );
      }
    }
  }
});
test("a larger flywheel reduces speed ripple without changing the required work", () => {
  const torque = Array.from(
    { length: 360 },
    (_, i) => 2400 + 1200 * Math.cos(2 * i * rad),
  );
  const a = flywheel(torque, 110, 90),
    b = flywheel(torque, 110, 180);
  const span = (s: number[]) => Math.max(...s) - Math.min(...s);
  assert.ok(a.continuous && b.continuous);
  near(a.swing, b.swing);
  near(a.swing, 1200, 0.0002);
  assert.ok(span(b.speed) < span(a.speed) * 0.51);
  const stopped = flywheel(torque, 0, 90);
  assert.ok(!stopped.continuous && stopped.speed.every((v) => v === 0));
  const slow = flywheel(torque, 0.1, 90);
  assert.ok(!slow.continuous && slow.speed.every((v) => v === 0.1));
  const flat = flywheel(
    torque.map(() => 2300),
    240,
    180,
  );
  assert.ok(flat.continuous);
  near(flat.swing, 0);
  near(flat.speed[30], 240);
});
test("wheel motion honors speed in each sector and is independent of animation frame size", () => {
  const torques = Array.from(
    { length: 360 },
    (_, i) => 750 + 720 * Math.sin(2 * i * rad),
  );
  const w = flywheel(torques, 70, 90);
  for (const start of [0, 88.51, 120.99, 359.999]) {
    near(wheelAngle(w, start, 360), start, 1e-7);
    const a = wheelAngle(w, start, 93.8);
    near(wheelAngle(w, a, 602.3), wheelAngle(w, start, 696.1));
  }
  for (let i = 0; i < 360; i++) {
    const elapsed = (2 * w.rpm) / (w.speed[i] + w.speed[(i + 1) % 360]);
    const actual = wheelAngle(w, i, elapsed);
    near(Math.cos(actual * rad), Math.cos((i + 1) * rad));
    near(Math.sin(actual * rad), Math.sin((i + 1) * rad));
  }
  const m = getMachine("beam"),
    p = defaults(m),
    f = initial(m, p);
  const a = advance(m, p, f, 0.000001, 1);
  const speed = (a.angle - (f.angle % 360)) / (6 * 0.000001);
  near(speed, steamTrace(m, p, f.r.rpm, f.r.torque)[78].rpm, 0.0001);
  near(a.r.rpm, advance(m, p, f, 0.000001, 0.25).r.rpm);
});
test("atmospheric pump closes work, hydraulic lift, steam, injection and drain balances", () => {
  const m = getMachine("newcomen");
  const p = defaults(m);
  for (const backP of [10, 25, 65])
    for (const ambient of [5, 40])
      for (const material of [0, 1, 2]) {
        const q = { ...p, backP, ambient, material };
        const f = initial(m, q),
          s = f.r.steam!,
          a = s.mine!;
        near(f.r.rpm, 0);
        near(f.r.torque, 0);
        near(f.load, 0);
        near(s.mass, ((a.charge + a.extra) * a.rate) / 60);
        near(
          s.mass * s.inlet.h + (a.injection * s.feed.h * a.rate) / 60,
          s.indicated + (s.mass + (a.injection * a.rate) / 60) * s.outlet.h,
        );
        near(a.hydraulic, (a.delivery / s.feed.v) * 9.80665 * p.lift);
        near(a.force, (a.air - a.cold) * a.area);
        near(a.force * pumpStroke, a.work);
        const rows = pumpTrace(a);
        let integral = 0,
          water = 0;
        for (const [i, r] of rows.entries()) {
          const next = rows[(i + 1) % 360];
          integral +=
            0.5 *
            (r.pressure_kPa + next.pressure_kPa) *
            (next.volume_L - r.volume_L);
          water += r.delivery_L_s / (6 * a.rate);
          near(r.piston_m + r.pump_m, pumpStroke);
          assert.ok(r.saturation_C >= ambient && r.force_kN >= -1e-7);
        }
        near(integral, a.work);
        near(water, a.delivery * 1000, 0.00005);
        near(steamTable(s)[3].flow_kg_s, s.mass + (a.injection * a.rate) / 60);
        near(advance(m, q, f, 60 / a.rate, 1).angle, f.angle);
        assert.equal(pumpMotion(a, 160).spray, true);
        assert.ok(sample(f, q).instant_L_s! > 0);
      }
});
test("wall reheating costs steam while more lift trades flow for head", () => {
  const m = getMachine("newcomen"),
    p = defaults(m);
  const a = initial(m, p),
    b = retune(m, { ...p, skin: 0 }, a),
    c = retune(m, { ...p, lift: 2 * p.lift }, a);
  near(a.r.power, b.r.power);
  near(a.r.power, c.r.power);
  near(a.r.steam!.mine!.delivery, 2 * c.r.steam!.mine!.delivery);
  assert.ok(a.r.steam!.mass > b.r.steam!.mass);
  assert.ok(a.r.efficiency < b.r.efficiency);
});
