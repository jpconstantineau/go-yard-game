export const audioSettings = {
  Machinery: 42,
  Ambience: 26,
  Alerts: 52,
  Music: 0,
};
export type Mix = typeof audioSettings;
export class Sound {
  ctx = new AudioContext();
  buses = [0, 1, 2, 3].map(() => this.ctx.createGain());
  noise: AudioBuffer;
  constructor() {
    const a = this.ctx;
    this.buses.forEach((g) => g.connect(a.destination));
    this.noise = a.createBuffer(1, a.sampleRate * 3, a.sampleRate);
    const b = this.noise.getChannelData(0);
    for (let i = 0; i < b.length; i++) b[i] = Math.random() * 2 - 1;
    for (const f of [38, 40, 76, 83, 113]) {
      this.tone(f, 0, 0.022, 0, "triangle");
    }
    for (const f of [110, 164.81, 220.35, 277.18, 329.63])
      this.tone(f, 0, 0.022, 3);
    this.hiss(300, 0, 0.14, 1);
    this.hiss(95, 0, 0.34, 0);
    const unlock = () => {
      void a.resume();
    };
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    unlock();
  }
  set(mix: Mix, muted: boolean) {
    Object.values(mix).forEach((v, i) =>
      this.buses[i].gain.setTargetAtTime(
        muted ? 0 : v / 100,
        this.ctx.currentTime,
        0.06,
      ),
    );
  }
  pipe(
    src: AudioNode,
    duration: number,
    vol: number,
    bus: number,
    pan: number,
  ) {
    const a = this.ctx,
      g = a.createGain(),
      p = a.createStereoPanner();
    p.pan.value = pan;
    src.connect(g);
    g.connect(p);
    p.connect(this.buses[bus]);
    g.gain.value = vol;
    if (duration) {
      g.gain.setValueAtTime(0.0001, a.currentTime);
      g.gain.exponentialRampToValueAtTime(
        vol,
        a.currentTime + Math.min(duration * 0.18, 0.065),
      );
      g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + duration);
    }
  }
  tone(
    hz: number,
    duration: number,
    vol: number,
    bus: number,
    wave: OscillatorType = "sine",
    pan = 0,
  ) {
    const o = this.ctx.createOscillator();
    o.type = wave;
    o.frequency.value = hz;
    this.pipe(o, duration, vol, bus, pan);
    o.start();
    if (duration) o.stop(this.ctx.currentTime + duration);
  }
  hiss(freq: number, duration: number, vol: number, bus: number, pan = 0) {
    const s = this.ctx.createBufferSource(),
      f = this.ctx.createBiquadFilter();
    s.buffer = this.noise;
    s.loop = true;
    f.type = "bandpass";
    f.frequency.value = freq;
    s.connect(f);
    this.pipe(f, duration, vol, bus, pan);
    s.start();
    if (duration) s.stop(this.ctx.currentTime + duration);
  }
  play(name: string, pan = 0) {
    switch (name) {
      case "horn":
        for (const f of [277, 329, 392, 440])
          this.tone(f, 2.2, 0.065, 0, "sawtooth", pan);
        this.hiss(1535, 1.2, 0.32, 0, pan);
        break;
      case "alert":
        this.tone(162, 0.7, 0.3, 2, "triangle");
        this.tone(157, 0.7, 0.2, 2);
        break;
      case "level":
        for (const n of [440, 550, 660]) this.tone(n, 1.5, 0.15, 2);
        break;
      case "switch":
        this.hiss(3000, 0.24, 0.42, 0, pan);
        this.tone(550, 0.1, 0.07, 0, "triangle", pan);
        break;
      case "release":
        this.hiss(2300, 1.4, 0.22, 0, pan);
        this.tone(1260, 0.85, 0.02, 0, "sine", pan);
        break;
      case "wheel":
        this.hiss(670, 0.12, 0.3, 0, pan);
        this.tone(114, 0.1, 0.14, 0, "sine", pan);
        break;
      case "couple":
        this.hiss(870, 0.44, 0.65, 0, pan);
        this.tone(93, 0.46, 0.47, 0, "triangle", pan);
        this.tone(1080, 0.55, 0.05, 0, "sine", pan);
    }
  }
}
