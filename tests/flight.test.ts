import test from "node:test";
import assert from "node:assert/strict";
import {
  machines,
  getMachine,
  defaults,
  controls,
  type Params,
} from "../src/sim/catalog";
import { flight, atmosphere, disk } from "../src/sim/flight";
import { advance, initial, sweep } from "../src/sim/bench";
test("ISA, static momentum limit, propulsive efficiency", () => {
  const { rho } = atmosphere(0, 0);
  assert.ok(Math.abs(rho - 1.225) < 0.001);
  const F = disk(1e5, rho, 0, 2);
  assert.ok(Math.abs(F ** 3 / (2 * rho * Math.PI * 1e10) - 1) < 1e-8);
  assert.ok(disk(1e5, rho, 80, 2) * 80 < 1e5);
});
test("ramjet has no static thrust and positive supersonic thrust", () => {
  const m = getMachine("ram"),
    p = defaults(m);
  assert.equal(flight(m, { ...p, mach: 0 }).thrust, 0);
  assert.ok(flight(m, p).thrust > 0);
});
for (const m of machines)
  test(m.id + " operates and sweeps across control limits", () => {
    const p = defaults(m);
    const { r } = advance(m, p, initial(m, p), 0.5, 0.02);
    if (r.space?.type === "gas")
      assert.ok(r.space.cp > r.space.cv && r.space.cv > 0);
    else if (r.space?.type === "sail") assert.ok(r.thrust > 0 && r.input > 0);
    else {
      assert.ok(r.power > 0, m.id + " power " + r.power);
      assert.ok(r.efficiency > 0 && r.efficiency < 1);
    }
    for (const edge of ["min", "max"] as const) {
      const q = { ...p };
      for (const row of controls(m))
        for (const c of row.items) q[c.key] = c[edge];
      for (const point of sweep(m, q))
        assert.ok(Object.values(point).every(Number.isFinite));
    }
  });
import { Recorder } from "../src/sim/recorder";
test("history is monotonic, bounded in simulated time and resettable", () => {
  const m = getMachine("i4"),
    p = defaults(m),
    frame = initial(m, p),
    log = new Recorder();
  for (let i = 0; i < 9000; i++) {
    frame.time = i / 100;
    log.add(frame, p);
  }
  assert.ok(log.rows.length <= 1201 && log.rows.length >= 1199);
  assert.ok(log.rows[0].time_s >= 29.9);
  log.reset(initial(m, p), p);
  assert.equal(log.rows.length, 1);
  assert.equal(log.rows[0].time_s, 0);
});
test("the turbofan turbine pays for all compressor and bypass work", () => {
  const fan = getMachine("fan"),
    r = flight(fan, defaults(fan));
  const value = (n: string) => r.details.find(([s]) => s === n)![1];
  assert.ok(
    Math.abs(value("Core turbine") * 0.99 - value("Compressor + fan")) < 1e-8,
  );
  assert.ok(value("Bypass thrust") > 0);
});
test("free turbine and nozzle conserve stagnation enthalpy", () => {
  const m = getMachine("tp"),
    r = flight(m, defaults(m));
  const value = (n: string) => r.details.find(([s]) => s === n)![1];
  const stages = r.stations!,
    free = stages.at(-2)!,
    exit = stages.at(-1)!;
  assert.ok(free.pressure > exit.pressure);
  assert.ok(
    Math.abs(
      value("Gas heat capacity") * (free.temp - exit.temp) -
        0.5 * value("Core jet speed") ** 2,
    ) < 1e-8,
  );
});

test("high ram recovery at low heat release cannot create energy", () => {
  const m = getMachine("ram");
  for (const throttle of [1, 2, 10, 50, 100])
    for (const mach of [1, 2, 3, 3.5]) {
      const r = flight(m, {
        ...defaults(m),
        throttle,
        mach,
        recovery: 100,
        tit: 1200,
        alt: 0,
      });
      assert.ok(r.power <= r.input);
      const value = (n: string) => r.details.find(([s]) => s === n)![1];
      const h4 = value("Gas heat capacity") * value("Burner exit");
      const h3 = 3.5 * 287.05 * value("Compressor exit");
      const mass = value("Core air flow");
      assert.ok(
        Math.abs((mass + r.fuel) * h4 - mass * h3 - r.input * 0.99) < 1e-5,
      );
    }
});

test("static turbofan meters idle fuel, unloads the fan and balances both nozzles", () => {
  const m = getMachine("fan"),
    p: Params = { ...defaults(m), alt: 0, mach: 0 };
  const run = (throttle: number) => flight(m, { ...p, throttle });
  assert.equal(run(0).fuel, 0);
  assert.equal(run(0).thrust, 0);
  let previous = 0;
  for (let throttle = 1; throttle <= 100; throttle++) {
    const r = run(throttle);
    assert.ok(
      r.thrust > previous,
      `static ${throttle}%: ${r.thrust} vs ${previous}`,
    );
    previous = r.thrust;
    assert.equal(r.power, 0);
    assert.ok(r.input > 0);
    const at = (s: string) => r.stations!.find((row) => row.label === s)!;
    const d = (s: string) => r.details.find(([label]) => s === label)![1];
    const stream = r.stream!;
    assert.ok(
      at("Core turbine").pressure > 101325 && at("Fan").pressure > 101325,
    );
    assert.ok(at("Burner").temp <= p.tit);
    assert.ok(
      Math.abs(d("Core turbine") * 0.99 - d("Compressor + fan")) < 1e-7,
    );
    assert.ok(
      Math.abs(
        stream.out * stream.velocity! +
          stream.bypass! * stream.bypassVelocity! -
          r.thrust,
      ) < 1e-7,
    );
    assert.ok(
      Math.abs(
        stream.out * stream.gasCp! * at("Burner").temp -
          stream.air * 3.5 * 287.05 * at("Compressor").temp -
          r.input * 0.99,
      ) < 1e-5,
    );
    if (throttle < 95)
      assert.ok(Math.abs(stream.velocity! - stream.bypassVelocity!) < 1e-5);
  }
  assert.equal(run(100).thrust.toFixed(0), "149752");
  const cruise = flight(m, defaults(m));
  assert.equal(cruise.thrust.toFixed(0), "27098");
  const impossible = flight(m, {
    ...p,
    bypass: 14,
    recovery: 65,
    tit: 1150,
    etaT: 70,
    etaC: 65,
  });
  assert.equal(impossible.rpm, 0);
  assert.equal(impossible.thrust, 0);
  assert.equal(impossible.fuel, 0);
  assert.match(impossible.warning, /Insufficient/);
});
