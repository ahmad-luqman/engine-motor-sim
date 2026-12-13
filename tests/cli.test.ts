import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { strict as assert } from "node:assert";
import { test } from "node:test";
function run(...args: string[]) {
  return spawnSync(
    process.execPath,
    ["--import", "tsx", "scripts/bench.ts", ...args],
    { encoding: "utf8" },
  );
}
test("headless bench uses the requested operating point and refuses unknown keys", () => {
  const { stdout, status } = run("point", "i4", "rpm=3300", "throttle=80");
  assert.equal(status, 0);
  const point = JSON.parse(stdout);
  assert.equal(point.rpm, 3300);
  assert.equal(point.parameters.throttle, 80);
  assert.equal(run("point", "i4", "typo=1").status, 1);
});
test("sweep and chamber CSV have stable sampling and no log lines", () => {
  const sweep = run("sweep", "fan").stdout.trim().split("\n");
  assert.equal(sweep.length, 122);
  assert.equal(sweep[0], "x,torque,power,efficiency,fuel,thrust,rpm");
  assert.equal(run("cycle", "r2").stdout.trim().split("\n").length, 1081);
});
test("headless flow, field and material exports use the browser tables", () => {
  const table = (...args: string[]) => {
    const res = run(...args);
    assert.equal(res.status, 0, res.stderr);
    const [header, ...data] = res.stdout.trim().split("\n");
    return { header, data };
  };
  const ports = table("flow", "r2", "chamber=6", "rpm=3600");
  assert.equal(ports.data.length, 1081);
  assert.equal(ports.data[0].split(",")[1], "6");
  const fan = table("flow", "fan", "mach=0.78");
  assert.match(fan.data.at(-1)!, /Bypass exit,Static/);
  const field = table("field", "pmsm", "phase=90", "depth=100", "gap=1");
  assert.equal(field.data.length, 360);
  assert.ok(Math.abs(+field.data[23].split(",")[1] - 51) < 1e-9);
  assert.ok(Math.abs(+field.data[23].split(",")[3]) < 1e-9);
  const soak = table("soak", "i4", "seconds=45", "rpm=3600");
  assert.equal(soak.data.length, 543);
  assert.ok(soak.header.includes("cell16_C"));
  assert.equal(soak.data.at(-1)!.split(",")[1], "45");
  assert.match(table("soak", "dc").header, /resistance_ohm,torque_Nm/);
  for (const args of [
    ["soak", "i4", "seconds=0"],
    ["flow", "dc"],
    ["field", "fan"],
    ["field", "bldc", "depth=-1"],
    ["flow", "r2", "chamber=7"],
  ]) {
    assert.equal(run(...args).status, 1);
  }
});
test("space CSV exports only relevant channels and separates molecule speeds from forces", () => {
  const sweep = run("sweep", "liquid").stdout.trim().split("\n");
  assert.equal(sweep.length, 122);
  assert.match(sweep[0], /^sample_K,gas_index,Cp_J_molK/);
  assert.doesNotMatch(sweep[0], /rpm|torque|thrust/);
  const ions = run("run", "ion").stdout.trim().split("\n");
  assert.match(ions[0], /force_mN/);
  assert.equal(ions.length, 102);
  assert.equal(
    run("molecules", "hybrid").stdout.trim().split("\n").length,
    202,
  );
  assert.equal(run("flow", "sail").status, 1);
  assert.equal(run("point", "resistojet", "rpm=0").status, 1);
  assert.equal(run("molecules", "jet").status, 1);
});
test("steam path, individual cylinder indicators and compact point output", () => {
  const stages = run("flow", "marine").stdout.trim().split("\n");
  assert.equal(stages.length, 7);
  assert.match(stages[0], /enthalpy_kJ_kg/);
  const indicator = run("cycle", "marine", "stage=3").stdout.trim().split("\n");
  assert.equal(indicator.length, 361);
  assert.match(indicator[0], /rear_bar/);
  assert.equal(run("cycle", "marine", "stage=4").status, 1);
  const point = JSON.parse(run("point", "beam").stdout);
  assert.equal(point.steam.closed, true);
  assert.ok(!("head" in point.steam.stages[0]));
});
test("boiling exports water properties at the chosen pressure", () => {
  const { status, stdout, stderr } = run("boiling", "beam");
  assert.equal(status, 0, stderr);
  const rows = stdout.trim().split("\n");
  assert.equal(rows.length, 202);
  assert.match(
    rows[0],
    /energy_kJ_kg,temperature_C,vapor_mass_pct,vapor_volume_pct/,
  );
  assert.deepEqual(rows[1].split(",").slice(2, 4), ["0", "0"]);
  assert.deepEqual(rows.at(-1)!.split(",").slice(2, 4).map(Number), [100, 100]);
  assert.equal(run("boiling", "ion").status, 1);
});
test("Newcomen exports use strokes, delivery and lift instead of a fictitious shaft", () => {
  const trial = run("cycle", "newcomen", "rate=12");
  assert.equal(trial.status, 0, trial.stderr);
  assert.equal(trial.stdout.trim().split("\n").length, 361);
  assert.match(trial.stdout, /Water injection/);
  assert.match(trial.stdout, /Pump lift/);
  for (const command of ["sweep", "run"]) {
    const sample = run(command, "newcomen");
    assert.equal(sample.status, 0, sample.stderr);
    assert.match(sample.stdout, /cycles_min,delivery_L_s/);
    assert.doesNotMatch(sample.stdout, /rpm|torque/);
  }
  assert.equal(run("point", "newcomen", "rpm=10").status, 1);
});

test("controls show every coded choice without truncating the list", () => {
  const list = run("controls", "i4");
  assert.equal(list.status, 0);
  assert.doesNotMatch(list.stdout, /undefined|more item/);
  assert.match(list.stdout, /3=Hydrogen/);
});

test("the CLI opens and exports the same two-cut link as the browser", () => {
  const link = run(
    "link",
    "i4",
    "cut=3",
    "compare=i4",
    "b.cut=9",
    "rpm=3600",
    "angle=405",
  ).stdout.trim();
  assert.match(link, /^#i4\?v=1&d=1&cut=3/);
  const report = JSON.parse(
    run("compare", "https://example.org/subpath/" + link).stdout,
  );
  assert.deepEqual(report.matchedSweepPoints, { matched: 121, total: 121 });
  assert.equal(report.results[0].cursor.x, 405);
  assert.equal(report.results[0].mean_Nm.toFixed(2), "40.81");
  assert.equal(report.results[1].power_kW.toFixed(2), "15.38");
  const rows = run("cycle", link).stdout.trim().split("\n");
  assert.equal(rows.length, 721);
  assert.match(rows[0], /A_torque_Nm,B_torque_Nm/);
  assert.equal(
    run("sweep", "i4", "cut=3").stdout,
    run("sweep", "i4", "cut=9").stdout,
  );
  assert.equal(
    Number(run("orders", link).stdout.split("\n")[1].split(",")[2]).toFixed(2),
    "89.39",
  );
  assert.equal(JSON.parse(run("point", link).stdout).rpm, 3600);
  const runData = run("run", link).stdout.trim().split("\n");
  const rpm = runData.shift()!.split(",").indexOf("rpm");
  assert.ok(runData.every((row) => +row.split(",")[rpm] === 3600));
  assert.equal(run("point", "i4", "boost=1.2").status, 0);
  assert.match(run("point", "i4", "boost=120").stderr, /0–1.5 bar/);
  assert.equal(run("link", "prop", "rpm=2600").status, 1);
  assert.equal(run("point", "i4", "cut=1", "cut=2").status, 1);
});

test("balance exports transverse forces, couples and a separate shaft torque", () => {
  const rows = run("balance", "i4", "rpm=3600").stdout.trim().split("\n");
  assert.equal(rows.length, 721);
  assert.match(rows[0], /primary_My_Nm.*torque_Nm,rpm/);
  assert.equal(run("balance", "prop").status, 1);
});

test("a full-throttle road command takes percent grade and the same locked gear as a replay link", () => {
  const road = run("road", "i4", "ratio=8", "grade=4");
  assert.equal(road.status, 0, road.stderr);
  const [header, ...rows] = road.stdout.trim().split("\n");
  const last = rows.at(-1)!.split(",").map(Number);
  const value = (key: string) => last[header.split(",").indexOf(key)];
  assert.equal(value("fuel_g").toFixed(2), "28.32");
  assert.equal(value("time_s").toFixed(2), "6.04");
  const link = run(
    "link",
    "i4",
    "lab=road",
    "ratio=8",
    "grade=4",
  ).stdout.trim();
  assert.equal(run("road", link).stdout, road.stdout);
  assert.match(run("road", "i4", "grade=17", "ratio=3").stderr, /wheel force/);
  assert.match(run("road", "i4", "ratio=13").stderr, /rated shaft speed/);
  assert.equal(run("road", "prop").status, 1);
});

test("road CSV accepts either side of a pinned comparison and derives shaft speed from the gear", () => {
  const link = run(
    "link",
    "i4",
    "lab=road",
    "ratio=8",
    "grade=4",
    "ref.ratio=5",
    "ref.throttle=100",
    "ref.grade=4",
    "ref.wall=175",
    "ref.edits=2:95:600",
  );
  assert.equal(link.status, 0, link.stderr);
  const b = run("road", link.stdout.trim(), "side=B");
  assert.equal(b.status, 0, b.stderr);
  assert.equal(
    b.stdout,
    run("road", "i4", "ratio=5", "grade=4", "wall=175", "edits=2:95:600")
      .stdout,
  );
  const alternate = run("road", "i4", "side=B");
  assert.equal(alternate.status, 0, alternate.stderr);
  assert.equal(
    alternate.stdout,
    run("road", "#i4?v=1&d=1&throttle=100&rpm=3600", "ratio=8").stdout,
  );
  assert.equal(run("road", "i4", "rpm=3600").status, 1);
  assert.equal(run("road", "i4", "side=C").status, 1);
});

test("a drive cursor in a map link restores the exact cruise point from the CSV", () => {
  const link =
    "#i4?v=1&d=1&lab=map&ratio=5&grade=4&trip=300&wall=175&throttle=100&at=60";
  const journey = run("road", link);
  assert.equal(journey.status, 0, journey.stderr);
  const [keys, ...rows] = journey.stdout.trim().split("\n");
  const end = rows.at(-1)!.split(",").map(Number);
  const column = (key: string) => end[keys.split(",").indexOf(key)];
  const selected = run("point", link);
  assert.equal(selected.status, 0, selected.stderr);
  const point = JSON.parse(selected.stdout);
  assert.equal(point.rpm, column("rpm"));
  assert.equal(point.parameters.throttle, column("throttle_pct"));
  assert.equal(point.torque, column("torque_Nm"));
  assert.ok(Math.abs(point.component.temp - column("crown_C")) < 1e-9);
  assert.equal(run("point", link.replace("ratio=5", "ratio=14")).status, 1);
});

test("each operating map exports the same cells as individual CLI points", () => {
  for (const [id, index, ...conditions] of [
    ["i4", 60 + 13 * 121],
    ["fan", 61 + 12 * 121],
    ["marine", 60 + 10 * 121],
    ["pmsm", 60 + 10 * 121, "winding=90"],
  ] as const) {
    const map = run("map", id, ...conditions);
    assert.equal(map.status, 0, map.stderr);
    const [header, ...rows] = map.stdout.trim().split("\n");
    assert.equal(rows.length, 2541);
    const values = rows[index].split(",");
    const value = (key: string) =>
      Number(values[header.split(",").indexOf(key)]);
    const link = run(
      "link",
      id,
      "lab=map",
      "cell=" + index,
      ...conditions,
    ).stdout.trim();
    const point = JSON.parse(run("point", link).stdout);
    if (id === "fan") {
      assert.equal(point.thrust, value("thrust_N"));
      assert.equal(point.parameters.mach, value("mach"));
      assert.equal(point.parameters.alt, value("altitude_m"));
    } else if (id === "marine") {
      assert.equal(point.steam.net / 1000, value("net_kW"));
      assert.equal(point.steam.mass, value("steam_kg_s"));
    } else if (id === "pmsm") {
      assert.equal(point.component.temp, value("winding_C"));
      assert.equal(point.efficiency * 100, value("efficiency_pct"));
    } else {
      assert.equal((point.fuel * 3.6e9) / point.power, value("bsfc_g_kWh"));
      assert.equal(rows.filter((row) => row.split(",")[3] === "").length, 273);
    }
  }
  assert.equal(run("map", "prop").status, 1);
});

test("validate compares supplied observations against held-out operating speeds", () => {
  const dir = mkdtempSync(join(tmpdir(), "torquelab-csv-"));
  try {
    const path = join(dir, "data.csv");
    writeFileSync(
      path,
      [
        "machine,rpm,throttle_pct,power_kW,conditions,source,split",
        "i4,2400,65,24,25 °C,Synthetic,fit",
        "i4,3600,65,39,25 °C,Synthetic,test",
      ].join("\n"),
    );
    const file = "measurements=" + path;
    const res = run("validate", "i4", file, "metric=power_kW");
    assert.equal(res.status, 0, res.stderr);
    const report = JSON.parse(res.stdout);
    const expected = JSON.parse(run("point", "i4", "rpm=3600").stdout);
    assert.equal(report.rows[1].prediction, expected.power / 1000);
    assert.equal(report.test, 1);
    assert.equal(report.unit, "kW");
    assert.match(run("validate", "i4", file).stderr, /columns/);
    assert.match(run("validate", "i4", "metric=bad", file).stderr, /Choose/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("drive compares field weakening with the q-axis baseline at the requested winding temperature", () => {
  const runDrive = run("drive", "pmsm", "winding=95");
  assert.equal(runDrive.status, 0, runDrive.stderr);
  const [head, ...table] = runDrive.stdout.trim().split("\n");
  assert.equal(table.length, 121);
  const row = table[96].split(",").map(Number);
  const col = (k: string) => row[head.split(",").indexOf(k)];
  const rpm = col("rpm");
  const pm = JSON.parse(
    run("point", "pmsm", "weakening=1", "winding=95", "rpm=" + rpm).stdout,
  );
  assert.equal(col("id_A"), pm.field.drive.id_A);
  assert.equal(col("iq_A"), pm.field.drive.iq_A);
  assert.equal(col("torque_Nm"), pm.torque);
  assert.equal(col("winding_W"), pm.heat);
  assert.equal(col("qOnly_controlled"), 0);
  assert.equal(run("drive", "bldc").status, 1);
});

test("map links without explicit cells open the same nearest sample as the inspector", () => {
  const fan = JSON.parse(run("point", "#fan?v=1&d=1&lab=map").stdout);
  assert.equal(fan.parameters.mach, (0.95 * 99) / 120);
  assert.equal(fan.parameters.alt, 10400);
  const marine = JSON.parse(run("point", "#marine?v=1&d=1&lab=map").stdout);
  assert.equal(marine.parameters.cutoff, 53);
});
