import { pumpMotion } from "./sim/newcomen";
import { enabled } from "./sim/thermal";
import {
  electric,
  turbine,
  combustionEngine,
  type Machine,
  type Params,
} from "./sim/catalog";
import type { Result } from "./sim/common";
export class Sound {
  pulseKey = "";
  ctx = new AudioContext();
  pulse = this.ctx.createOscillator();
  pulseGain = this.ctx.createGain();
  exhaust = this.ctx.createBiquadFilter();
  output = this.ctx.createGain();
  harmonics = this.ctx.createGain();
  tones: OscillatorNode[] = [];
  noise = this.ctx.createGain();
  chuff = this.ctx.createOscillator();
  chuffLevel = this.ctx.createGain();
  filter = this.ctx.createBiquadFilter();
  constructor() {
    const c = this.ctx;
    this.output.gain.value = 0;
    this.output.connect(c.destination);
    this.harmonics.connect(this.output);
    this.exhaust.type = "lowpass";
    this.exhaust.Q.value = 2.3;
    this.pulseGain.gain.value = 0;
    this.pulse
      .connect(this.exhaust)
      .connect(this.pulseGain)
      .connect(this.output);
    this.pulse.start();
    const buffer = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const hiss = c.createBufferSource();
    hiss.buffer = buffer;
    hiss.loop = true;
    hiss.connect(this.filter).connect(this.noise).connect(this.output);
    hiss.start();
    // Amplitude-modulate the hiss with the non-constant part of a
    // raised cosine to the fourth power. The gain supplies the mean.
    const coefficients = new Float32Array([
      0,
      56 / 128,
      28 / 128,
      8 / 128,
      1 / 128,
    ]);
    this.chuff.setPeriodicWave(
      c.createPeriodicWave(coefficients, new Float32Array(5), {
        disableNormalization: true,
      }),
    );
    this.chuffLevel.gain.value = 0;
    this.chuff.connect(this.chuffLevel).connect(this.noise.gain);
    this.chuff.start();
    for (let i = 0; i < 6; i++) {
      const o = c.createOscillator(),
        gain = c.createGain();
      gain.gain.value = 0.38 / (1 + i * 0.62);
      o.connect(gain).connect(this.harmonics);
      o.start();
      this.tones.push(o);
    }
  }
  update(m: Machine, p: Params, r: Result, play: boolean, angle = 0) {
    const c = this.ctx,
      t = c.currentTime,
      jet = turbine(m),
      e = electric(m);
    const steam = r.steam,
      reciprocating = steam && steam.stages.length > 0;
    const pump = steam?.mine && pumpMotion(steam.mine, angle);
    const beats = reciprocating ? (2 * m.n * r.rpm) / 60 : 0;
    const amplitude = reciprocating
      ? (steam.closed ? 0.76 : 2.86) * Math.min(1, Math.sqrt(steam.mass / 0.32))
      : 0;
    this.chuff.frequency.setTargetAtTime(beats, t, 0.033);
    this.chuffLevel.gain.setTargetAtTime(amplitude, t, 0.013);
    const hz =
      (r.rpm / 60) *
      (steam
        ? reciprocating
          ? 2 * m.n
          : 12
        : jet
          ? 3
          : e
            ? p.pairs || 1
            : m.kind === "stirling"
              ? 1
              : m.n / (m.kind === "rotary" ? 1 : 2));
    // Fourier coefficients of the enabled exhaust pulses in one firing sequence.
    const key = m.id + "-" + (p.cut || 0);
    if (combustionEngine(m) && key !== this.pulseKey) {
      const re = new Float32Array(129),
        im = new Float32Array(129);
      m.order.forEach((id, j) => {
        if (!enabled(p, id - 1)) return;
        for (let k = 1; k < re.length; k++) {
          const phase = 2 * Math.PI * k * (j / m.n + 0.75);
          const decay = Math.exp(-k / (4 * m.n));
          re[k] += decay * Math.cos(phase);
          im[k] += decay * Math.sin(phase);
        }
      });
      if (re.some((x) => !!x))
        this.pulse.setPeriodicWave(c.createPeriodicWave(re, im));
      this.pulseKey = key;
    }
    this.pulse.frequency.setTargetAtTime(
      r.rpm / (m.kind === "rotary" ? 60 : 120),
      t,
      0.027,
    );
    this.pulseGain.gain.setTargetAtTime(
      combustionEngine(m) && r.fuel ? 1.38 : 0,
      t,
      0.022,
    );
    this.exhaust.frequency.setTargetAtTime(
      290 + (p.throttle || 0) * 4,
      t,
      0.05,
    );
    this.harmonics.gain.setTargetAtTime(
      combustionEngine(m) ? 0 : steam ? 0.28 : 1,
      t,
      0.01,
    );
    this.tones.forEach((o, i) =>
      o.frequency.setTargetAtTime(
        combustionEngine(m) ? 0 : Math.min(12000, hz * (i === 5 ? 0.5 : i + 1)),
        t,
        0.035,
      ),
    );
    this.noise.gain.setTargetAtTime(
      pump
        ? pump.spray
          ? 0.96
          : pump.rise
            ? 0.46
            : 0.17 + 0.14 * Math.sin(Math.PI * pump.part)
        : steam
          ? reciprocating
            ? 0.074 + (35 / 128) * amplitude
            : 0.41
          : jet
            ? 1.4
            : e
              ? 0.045
              : 0.48,
      t,
      0.05,
    );
    this.filter.frequency.setTargetAtTime(
      pump
        ? pump.spray
          ? 2610
          : pump.rise
            ? 1400
            : 620
        : steam
          ? reciprocating
            ? 1090 + Math.min(hz * 56, 1630)
            : 2270
          : jet
            ? 1250 + p.throttle * 35
            : 150 + hz * 4,
      t,
      0.04,
    );
    this.output.gain.setTargetAtTime(
      play && (r.rpm || r.fuel || pump)
        ? (jet || e ? 0.055 : 0.145) * (0.32 + (p.throttle ?? 60) / 150)
        : 0,
      t,
      0.035,
    );
  }
  mute() {
    this.output.gain.setTargetAtTime(0, this.ctx.currentTime, 0.01);
  }
  close() {
    void this.ctx.close();
  }
}
