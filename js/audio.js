// All sound is made here with WebAudio: engine, splashes, chimes and a small steel-pan tune. No files.
// Nothing plays before the first tap (phones block it), so call audio.start() from a tap or key press.
const audio = (() => {
  let ctx, master, music, engine, noise, tuneTimer, nextNote = 0, step = 0;
  const on = { sound: true, music: true };
  // The tune: notes (semitones from C5, null = rest) over two bars each of C, F, G, C. Written for this game.
  const LEAD = [7, null, 4, 7, null, 9, 7, null, 4, null, 0, 4, null, 7, 4, null, 9, null, 5, 9, null, 12, 9, null, 5, null, 0, 5, null, 9, 5, null,
    11, null, 7, 11, null, 14, 11, null, 7, null, 2, 7, null, 11, 9, null, 7, null, 4, 0, null, 4, 7, null, 12, null, null, 7, 4, null, 0, null];
  const ROOT = [0, 0, 5, 5, 7, 7, 0, 0];
  // The night tune: a low synth run over A minor, F, C, G. Plays on the maps in NIGHT.
  const NIGHT = ['ice', 'volcano', 'storm', 'neon'], ARP = [0, 12, 7, 12, 3, 12, 7, 10], LOW = [-3, -3, -7, -7, 0, 0, -5, -5];
  let night = false;
  const hz = n => 523.25 * 2 ** (n / 12);

  function tone(freq, secs, { type = 'sine', gain = 0.2, to = freq, at = ctx.currentTime, out = master } = {}) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, at);
    o.frequency.exponentialRampToValueAtTime(to, at + secs);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(gain, at + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, at + secs);
    o.connect(g).connect(out);
    o.start(at);
    o.stop(at + secs + 0.02);
  }
  function hiss(secs, freq, gain, at = ctx.currentTime, out = master) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noise;
    f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.6;
    g.gain.setValueAtTime(gain, at);
    g.gain.exponentialRampToValueAtTime(0.001, at + secs);
    s.connect(f).connect(g).connect(out);
    s.start(at, Math.random());
    s.stop(at + secs);
  }
  const pan = (n, at) => { tone(hz(n), 0.45, { gain: 0.11, at, out: music }); tone(hz(n) * 2.01, 0.2, { gain: 0.045, at, out: music }); };
  function schedule() {
    if (ctx.state !== 'running') return;
    if (nextNote < ctx.currentTime) nextNote = ctx.currentTime + 0.05;
    while (nextNote < ctx.currentTime + 0.3) {
      const i = step % LEAD.length, root = ROOT[Math.floor(i / 8)];
      if (night) {
        const low = LOW[Math.floor(i / 8)], third = low === -3 ? 3 : 4, n = ARP[i % 8] === 3 ? third : ARP[i % 8];
        tone(hz(low - 24), 0.2, { type: 'sawtooth', gain: 0.1, at: nextNote, out: music });
        tone(hz(low + n - 12), 0.26, { type: 'square', gain: 0.035, at: nextNote, out: music });
        if (i % 4 === 0) tone(120, 0.16, { gain: 0.4, to: 42, at: nextNote, out: music });
        if (i % 8 === 4) hiss(0.16, 1900, 0.2, nextNote, music);
        if (i % 2) hiss(0.04, 8000, 0.07, nextNote, music);
        nextNote += 60 / 128 / 2;
        step++;
        continue;
      }
      if (LEAD[i] !== null) pan(LEAD[i], nextNote);
      if (i % 8 === 0 || i % 8 === 3 || i % 8 === 6) tone(hz(root - 36), 0.22, { type: 'triangle', gain: 0.2, at: nextNote, out: music });
      if (i % 2) hiss(0.05, 7000, 0.06, nextNote, music);
      nextNote += 60 / 116 / 2;
      step++;
    }
  }
  const level = () => { if (ctx) { master.gain.value = on.sound ? 0.8 : 0; music.gain.value = on.music ? 0.5 : 0; } };
  const guard = fn => (...a) => { if (ctx && ctx.state === 'running') fn(...a); };

  return {
    set(sound, tune) { on.sound = sound; on.music = tune; level(); },
    start() {
      if (ctx) { if (ctx.state !== 'running') ctx.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain(); master.connect(ctx.destination);
      music = ctx.createGain(); music.connect(ctx.destination);
      noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      // Engine: two detuned saws through a low-pass, plus rushing water.
      const f = ctx.createBiquadFilter(), g = ctx.createGain(), a = ctx.createOscillator(), b = ctx.createOscillator();
      a.type = 'sawtooth'; b.type = 'square'; f.type = 'lowpass'; g.gain.value = 0;
      a.connect(f); b.connect(f); f.connect(g).connect(master);
      a.start(); b.start();
      const w = ctx.createBufferSource(), wf = ctx.createBiquadFilter(), wg = ctx.createGain();
      w.buffer = noise; w.loop = true; wf.type = 'bandpass'; wf.frequency.value = 900; wf.Q.value = 0.4; wg.gain.value = 0;
      w.connect(wf).connect(wg).connect(master);
      w.start();
      engine = { a, b, f, g, wg };
      level();
      tuneTimer = tuneTimer || setInterval(schedule, 100);
    },
    mood(map) { const was = night; night = NIGHT.includes(map); if (was !== night) step = 0; },
    suspend() { ctx?.suspend(); },
    resume() { ctx?.resume(); },
    // Called every frame while racing; quiet = menus.
    engine: guard((speed, boosting, air, quiet) => {
      const t = ctx.currentTime, hzNow = 42 + speed * 1.9 + (air ? 25 : 0) + (boosting ? 18 : 0);
      engine.a.frequency.setTargetAtTime(hzNow, t, 0.06);
      engine.b.frequency.setTargetAtTime(hzNow * 0.503, t, 0.06);
      engine.f.frequency.setTargetAtTime(260 + speed * 14 + (boosting ? 700 : 0), t, 0.08);
      engine.g.gain.setTargetAtTime(quiet ? 0 : 0.1 + (boosting ? 0.05 : 0), t, 0.08);
      engine.wg.gain.setTargetAtTime(quiet || air ? 0 : Math.min(0.16, speed * 0.003), t, 0.08);
    }),
    play: guard((name, hard = 10) => {
      if (name === 'can') { tone(880, 0.12, { gain: 0.22 }); tone(1320, 0.25, { gain: 0.22, at: ctx.currentTime + 0.07 }); }
      if (name === 'big') [784, 988, 1175, 1568].forEach((f, i) => tone(f, 0.25, { gain: 0.2, at: ctx.currentTime + i * 0.06 }));
      if (name === 'boost') { hiss(0.9, 1600, 0.7); tone(130, 0.7, { type: 'sawtooth', gain: 0.2, to: 520 }); tone(95, 0.4, { gain: 0.6, to: 38 }); }
      if (name === 'jump') tone(300, 0.35, { gain: 0.16, to: 720 });
      if (name === 'land') { hiss(0.5, 700, Math.min(0.9, hard / 16)); tone(110, 0.25, { gain: 0.4, to: 45 }); }
      if (name === 'bump') { hiss(0.15, 300, 0.7); tone(140, 0.15, { type: 'square', gain: 0.16, to: 60 }); }
      if (name === 'zap') { hiss(0.35, 3200, 0.8); tone(900, 0.35, { type: 'sawtooth', gain: 0.22, to: 70 }); tone(90, 0.4, { gain: 0.6, to: 35 }); }
      if (name === 'geyser') { hiss(1.1, 1100, 0.9); tone(160, 0.6, { gain: 0.3, to: 640 }); }
      if (name === 'pull') { hiss(0.9, 420, 0.8); tone(380, 0.8, { gain: 0.16, to: 90 }); }
      if (name === 'aground') hiss(0.7, 2500, 0.45);
      if (name === 'secret') [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.4, { type: 'triangle', gain: 0.22, at: ctx.currentTime + i * 0.09 }));
      if (name === 'count') tone(440, 0.2, { type: 'triangle', gain: 0.35 });
      if (name === 'go') tone(880, 0.55, { type: 'triangle', gain: 0.4 });
      if (name === 'lap') [659, 880].forEach((f, i) => tone(f, 0.3, { type: 'triangle', gain: 0.28, at: ctx.currentTime + i * 0.12 }));
      if (name === 'finish') [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, 0.45, { type: 'triangle', gain: 0.28, at: ctx.currentTime + i * 0.13 }));
    }),
  };
})();
