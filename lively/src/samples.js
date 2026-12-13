/* Procedural sample clips and synthesized audio.
   Every motion is periodic in LOOP seconds, so the samples loop seamlessly
   like a real Live Photo; nothing here is downloaded. */

export const LOOP = 3;

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const TAU = Math.PI * 2;
const wrap = (v, size) => ((v % size) + size) % size;

/* ------------------------------------------------------- golden hour */

function paintGolden(ctx, w, h, t) {
  const ph = (t % LOOP) / LOOP;

  const wave = ph * TAU;
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.62);
  sky.addColorStop(0, '#4b5389');
  sky.addColorStop(0.38, '#bc7d96');
  sky.addColorStop(0.72, '#ff9f75');
  sky.addColorStop(1, '#ffe5a8');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h * 0.62);

  const sx = w * 0.66;
  const sy = h * 0.465 + Math.sin(wave) * h * 0.003;
  const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, w * 0.56);
  glow.addColorStop(0, '#ffe083');
  glow.addColorStop(0.25, '#ffc277bb');
  glow.addColorStop(1, '#ffab6a00');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h * 0.62);
  ctx.fillStyle = '#fff5cf';
  ctx.beginPath();
  ctx.arc(sx, sy, w * 0.092, 0, TAU);
  ctx.fill();

  // Slivers of high cloud, with a slow displacement that closes the loop.
  const mist = rng(127);
  for (let i = 0; i < 32; i++) {
    const x = (mist() + 0.017 * Math.sin(wave + i)) * w;
    const y = (0.08 + mist() * 0.43) * h;
    const width = (0.03 + mist() * 0.22) * w;
    ctx.fillStyle = `rgba(255,220,195,${0.08 + mist() * 0.25})`;
    ctx.beginPath();
    ctx.ellipse(x, y, width, (0.0007 + mist() * 0.003) * h, -0.025, 0, TAU);
    ctx.fill();
  }

  // birds gliding across, wing flap periodic
  ctx.strokeStyle = '#3B2A48';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const bird = (bx, by, s, phase) => {
    const r = w * 0.022 * s;
    const flap = Math.sin((ph * 4 + phase) * TAU) * r * 0.55;
    ctx.lineWidth = w * 0.0055 * s;
    ctx.beginPath();
    ctx.moveTo(bx - r, by + flap);
    ctx.quadraticCurveTo(bx - r * 0.4, by - r * 0.15, bx, by);
    ctx.quadraticCurveTo(bx + r * 0.4, by - r * 0.15, bx + r, by + flap);
    ctx.stroke();
  };
  const bspan = w * 1.4;
  bird(wrap(w * 0.04 + ph * bspan, bspan) - w * 0.2, h * 0.32, 1, 0);
  bird(wrap(w * 0.04 + ph * bspan, bspan) - w * 0.2 + w * 0.11, h * 0.35, 0.72, 0.3);
  bird(wrap(w * 0.04 + ph * bspan, bspan) - w * 0.2 - w * 0.08, h * 0.35, 0.58, 0.6);

  // Layers of haze in a mountain harbour.
  function ridge(points, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.62);
    for (const [x,y] of points) ctx.lineTo(x * w, y * h);
    ctx.lineTo(w, h * 0.62);
    ctx.closePath();
    ctx.fill();
  }
  ridge([[0,.43],[.09,.46],[.14,.449],[.24,.49],[.38,.457],[.46,.49],[.52,.485],
    [.59,.51],[.68,.53],[.8,.488],[.85,.49],[.97,.442],[1,.435]], '#c88382');
  ridge([[0,.45],[.08,.47],[.16,.427],[.171,.434],[.194,.428],[.25,.461],[.285,.47],
    [.39,.522],[.45,.513],[.58,.542],[.69,.56],[.72,.55],[.83,.537],[1,.469]], '#9c7080');
  ridge([[0,.405],[.07,.452],[.115,.462],[.17,.504],[.21,.515],[.26,.512],[.38,.56],
    [.52,.568],[.66,.587],[.77,.562],[.88,.55],[1,.504]], '#745b76');
  ridge([[0,.503],[.16,.55],[.245,.562],[.28,.578],[.39,.582],[.52,.604],
    [.65,.61],[.72,.596],[.82,.575],[.87,.568],[.922,.539],[.97,.524],[1,.508]], '#494568');
  ridge([[0,.565],[.065,.58],[.12,.585],[.23,.612],[.42,.613],[.5,.61],[.55,.619],
    [.72,.618],[.89,.6],[.94,.581],[1,.56]], '#253353');

  const sea = ctx.createLinearGradient(0, h * 0.62, 0, h);
  sea.addColorStop(0, '#ffc08b');
  sea.addColorStop(0.16, '#db8480');
  sea.addColorStop(0.49, '#625779');
  sea.addColorStop(1, '#142f50');
  ctx.fillStyle = sea;
  ctx.fillRect(0, Math.floor(h * 0.62), w, h * 0.38 + 1);

  // Foreshortened ripples in the reflection.
  const ripples = rng(9);
  for (let i = 0; i < 155; i++) {
    const d = ripples() ** 1.65;
    const t = wave * (1 + i % 2) + ripples() * TAU;
    const x = i < 82 ? sx + w * (ripples() - 0.5) * (0.13 + d * 0.38) : ripples() * w;
    const y = h * (0.62 + d * 0.38 + Math.sin(t) * d * 0.005);
    const length = w * (0.012 + ripples() * 0.094) * (0.8 + 0.25 * Math.sin(t));
    ctx.fillStyle = i < 82 ? `rgba(255,234,177,${(0.63 + Math.cos(t) * 0.35) * (1 - d)})`
      : (i % 2 ? '#311d4e27' : '#ffcfac47');
    ctx.fillRect(x - length / 2, y, length, h * (0.0014 + d * 0.002));
  }

  // A small sloop rocks with the swell. Its mast and both sails move as
  // one rigid body, rotating about the waterline.
  ctx.save();
  ctx.translate(w * (0.324 + Math.cos(wave) * 0.008), h * (0.739 + Math.sin(2 * wave) * 0.003));
  ctx.scale(w, w);
  ctx.rotate(0.036 * Math.sin(wave + 0.4));
  ctx.fillStyle = '#392f503d';
  for (let i = 0; i < 9; i++) {
    const length = 0.12 - i * 0.012;
    ctx.fillRect(-length / 2 + Math.sin(wave + i) * 0.01, 0.008 + i * 0.009, length, 0.004);
  }
  ctx.fillStyle = '#2c2845';
  ctx.fillRect(-0.002, -0.182, 0.004, 0.17);
  ctx.beginPath();
  ctx.moveTo(-0.09, -0.016); ctx.lineTo(0.09, -0.019);
  ctx.lineTo(0.059, 0); ctx.lineTo(-0.064, 0); ctx.fill();
  ctx.fillStyle = '#fff0c7';
  ctx.beginPath();
  ctx.moveTo(-0.008, -0.17); ctx.quadraticCurveTo(-0.032, -0.108, -0.081, -0.033);
  ctx.lineTo(-0.008, -0.025); ctx.fill();
  ctx.fillStyle = '#ffd298';
  ctx.beginPath();
  ctx.moveTo(0.006, -0.144); ctx.quadraticCurveTo(0.023, -0.078, 0.074, -0.033);
  ctx.lineTo(0.006, -0.026); ctx.fill();
  ctx.restore();
}

/* --------------------------------------------------------- neon rain */

const RAIN = (() => {
  const r = rng(42);
  return Array.from({ length: 160 }, () => ({ x: r(), y: r(), len: 0.03 + r() * 0.05, speed: 1 + Math.floor(r() * 3), a: 0.25 + r() * 0.45 }));
})();

const WINDOWS = (() => {
  const r = rng(11);
  return Array.from({ length: 90 }, () => ({ x: r(), y: r(), on: r() > 0.35, flick: r() > 0.9, hue: r() }));
})();

function paintNeon(ctx, w, h, t) {
  const ph = (t % LOOP) / LOOP;
  const sky = ctx.createLinearGradient(0, 0, 0, h * 0.7);
  sky.addColorStop(0, '#0B1030');
  sky.addColorStop(0.6, '#2A1B4F');
  sky.addColorStop(1, '#5A2A62');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // skyline blocks
  const blocks = [[0, 0.22, 0.16], [0.14, 0.12, 0.3], [0.27, 0.2, 0.2], [0.44, 0.09, 0.36], [0.56, 0.18, 0.14], [0.7, 0.14, 0.27], [0.83, 0.2, 0.22], [0.95, 0.15, 0.3]];
  blocks.forEach(([x, bw, top], index) => {
    ctx.fillStyle = index % 2 ? '#161A3A' : '#1D2147';
    ctx.fillRect(x * w, top * h, bw * w, h * 0.72 - top * h);
  });
  WINDOWS.forEach((win, index) => {
    const block = blocks[index % blocks.length];
    const x = (block[0] + 0.012 + win.x * (block[1] - 0.03)) * w;
    const y = (block[2] + 0.03 + win.y * (0.66 - block[2] - 0.06)) * h;
    let on = win.on;
    if (win.flick) on = Math.sin((ph * 6 + win.hue) * TAU) > -0.2;
    if (!on) return;
    ctx.fillStyle = win.hue > 0.7 ? '#7FD6FF' : win.hue > 0.4 ? '#FFD37A' : '#FFB0D0';
    ctx.globalAlpha = 0.75;
    ctx.fillRect(x, y, w * 0.011, h * 0.016);
  });
  ctx.globalAlpha = 1;

  // neon shapes (abstract, no lettering)
  const neon = (x, y, bw, bh, color, pulse) => {
    const a = 0.75 + 0.25 * Math.sin((ph * pulse) * TAU);
    ctx.save();
    ctx.shadowColor = color;
    ctx.shadowBlur = w * 0.02;
    ctx.strokeStyle = color;
    ctx.globalAlpha = a;
    ctx.lineWidth = w * 0.006;
    ctx.beginPath();
    ctx.roundRect(x * w, y * h, bw * w, bh * h, h * 0.02);
    ctx.stroke();
    ctx.restore();
  };
  neon(0.16, 0.36, 0.09, 0.07, '#FF4FA3', 2);
  neon(0.47, 0.3, 0.06, 0.18, '#3DE2FF', 1);
  neon(0.72, 0.4, 0.1, 0.05, '#FFB84C', 3);
  ctx.save();
  ctx.shadowColor = '#7CFFB5';
  ctx.shadowBlur = w * 0.02;
  ctx.strokeStyle = '#7CFFB5';
  ctx.lineWidth = w * 0.006;
  ctx.beginPath();
  ctx.arc(0.88 * w, 0.33 * h, h * 0.045, 0, TAU);
  ctx.stroke();
  ctx.restore();

  // street + reflections
  const street = ctx.createLinearGradient(0, h * 0.72, 0, h);
  street.addColorStop(0, '#1A1834');
  street.addColorStop(1, '#0C0D1C');
  ctx.fillStyle = street;
  ctx.fillRect(0, h * 0.72, w, h * 0.28);
  const reflect = (x, width, color) => {
    for (let i = 0; i < 10; i += 1) {
      const y = h * (0.74 + i * 0.024);
      const wob = Math.sin((ph * 2 + i * 0.3) * TAU) * w * 0.006;
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.5 - i * 0.045;
      ctx.fillRect(x * w + wob, y, width * w * (1 - i * 0.05), h * 0.008);
    }
    ctx.globalAlpha = 1;
  };
  reflect(0.165, 0.09, '#FF4FA3');
  reflect(0.47, 0.06, '#3DE2FF');
  reflect(0.72, 0.1, '#FFB84C');

  // headlights sweeping (periodic)
  const carX = wrap(ph * w * 1.6, w * 1.6) - w * 0.3;
  const beam = ctx.createRadialGradient(carX, h * 0.8, 0, carX, h * 0.8, w * 0.18);
  beam.addColorStop(0, 'rgba(255,240,200,0.55)');
  beam.addColorStop(1, 'rgba(255,240,200,0)');
  ctx.fillStyle = beam;
  ctx.fillRect(0, h * 0.62, w, h * 0.38);

  // rain
  ctx.strokeStyle = '#BFD8FF';
  ctx.lineCap = 'round';
  for (const d of RAIN) {
    const y = wrap(d.y + ph * d.speed, 1) * h * 1.1 - h * 0.05;
    const x = (d.x * 1.1 - 0.05) * w + (y / h) * w * 0.04;
    ctx.globalAlpha = d.a;
    ctx.lineWidth = w * 0.0016;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - d.len * w * 0.08, y - d.len * h);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

export const SAMPLES = [
  { id: 'golden', name: 'Golden Hour', width: 900, height: 1200, paint: paintGolden, audio: 'golden' },
  { id: 'neon', name: 'Neon Rain', width: 1280, height: 720, paint: paintNeon, audio: 'rain' },
];

/* ------------------------------------------------------------- audio */

function noiseBuffer(ctx, seconds, seed = 1) {
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * seconds), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  const r = rng(seed);
  for (let i = 0; i < data.length; i += 1) data[i] = r() * 2 - 1;
  return buffer;
}

function chime(ctx, dest, time, freq, gain = 0.2, decay = 1.6) {
  [1, 2.01, 3.02].forEach((ratio, index) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq * ratio;
    const level = gain / (index * 1.8 + 1);
    g.gain.setValueAtTime(0.0001, time);
    g.gain.exponentialRampToValueAtTime(level, time + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, time + decay / (index + 1));
    osc.connect(g).connect(dest);
    osc.start(time);
    osc.stop(time + decay + 0.05);
  });
}

function pad(ctx, dest, start, end, freqs, gain = 0.05, cutoff = 900) {
  const g = ctx.createGain();
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = cutoff;
  g.gain.setValueAtTime(0.0001, start);
  g.gain.linearRampToValueAtTime(gain, start + 0.6);
  g.gain.setValueAtTime(gain, end - 0.6);
  g.gain.linearRampToValueAtTime(0.0001, end);
  g.connect(lp).connect(dest);
  freqs.forEach((f, index) => {
    const osc = ctx.createOscillator();
    osc.type = index % 2 ? 'triangle' : 'sawtooth';
    osc.frequency.value = f;
    osc.detune.value = (index - 1) * 6;
    osc.connect(g);
    osc.start(start);
    osc.stop(end);
  });
}

function wash(ctx, dest, start, end, { freq = 600, q = 0.6, gain = 0.2, swell = 0, seed = 3 } = {}) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx, end - start, seed);
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = freq;
  bp.Q.value = q;
  const g = ctx.createGain();
  g.gain.value = gain;
  if (swell > 0) {
    for (let t = start; t < end; t += swell) {
      g.gain.setValueAtTime(gain * 0.25, t);
      g.gain.linearRampToValueAtTime(gain, t + swell * 0.45);
      g.gain.linearRampToValueAtTime(gain * 0.25, t + swell);
    }
  }
  src.connect(bp).connect(g).connect(dest);
  src.start(start);
  src.stop(end);
}

async function render(seconds, build) {
  const rate = 44100;
  const ctx = new OfflineAudioContext(2, Math.ceil(rate * seconds), rate);
  const master = ctx.createGain();
  master.gain.value = 0.9;
  const comp = ctx.createDynamicsCompressor();
  master.connect(comp).connect(ctx.destination);
  build(ctx, master);
  return ctx.startRendering();
}

const PENTA = [261.63, 293.66, 329.63, 392, 440, 523.25, 587.33, 659.25, 783.99];

export const SOUNDTRACKS = [
  { id: 'glow', name: 'Glow', mood: 'Chimes over a warm pad', seconds: 16 },
  { id: 'tide', name: 'Tide', mood: 'Slow waves and a low drone', seconds: 16 },
  { id: 'lofi', name: 'Lo-fi', mood: 'Soft beat and electric piano', seconds: 12 },
];

export function renderSoundtrack(id) {
  if (id === 'glow') {
    return render(16, (ctx, out) => {
      pad(ctx, out, 0, 16, [130.81, 196, 261.63], 0.035, 700);
      const r = rng(5);
      for (let beat = 0; beat < 32; beat += 1) {
        const time = beat * 0.5;
        if (r() > 0.28) chime(ctx, out, time, PENTA[Math.floor(r() * PENTA.length)], 0.12, 1.8);
      }
    });
  }
  if (id === 'tide') {
    return render(16, (ctx, out) => {
      pad(ctx, out, 0, 16, [65.41, 98, 130.81], 0.05, 380);
      wash(ctx, out, 0, 16, { freq: 500, q: 0.4, gain: 0.45, swell: 5.3, seed: 9 });
      wash(ctx, out, 0, 16, { freq: 2400, q: 0.8, gain: 0.08, swell: 4.1, seed: 13 });
    });
  }
  return render(12, (ctx, out) => {
    const beat = 60 / 80;
    const chords = [[220, 261.63, 329.63], [174.61, 220, 261.63], [196, 246.94, 293.66], [164.81, 196, 246.94]];
    chords.forEach((chord, index) => {
      const start = index * beat * 4;
      chord.forEach((f) => {
        const osc = ctx.createOscillator();
        const trem = ctx.createOscillator();
        const tg = ctx.createGain();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = f;
        trem.frequency.value = 4.2;
        tg.gain.value = 0.02;
        trem.connect(tg).connect(g.gain);
        g.gain.setValueAtTime(0.0001, start);
        g.gain.linearRampToValueAtTime(0.06, start + 0.05);
        g.gain.exponentialRampToValueAtTime(0.01, start + beat * 4);
        osc.connect(g).connect(out);
        osc.start(start);
        osc.stop(start + beat * 4 + 0.05);
        trem.start(start);
        trem.stop(start + beat * 4 + 0.05);
      });
    });
    for (let i = 0; i < 16; i += 1) {
      const time = i * beat;
      // kick
      const k = ctx.createOscillator();
      const kg = ctx.createGain();
      k.frequency.setValueAtTime(110, time);
      k.frequency.exponentialRampToValueAtTime(45, time + 0.18);
      kg.gain.setValueAtTime(i % 2 ? 0.0001 : 0.4, time);
      kg.gain.exponentialRampToValueAtTime(0.0001, time + 0.3);
      k.connect(kg).connect(out);
      k.start(time);
      k.stop(time + 0.32);
      // snare-ish on 2 and 4
      if (i % 2) wash(ctx, out, time, time + 0.18, { freq: 1800, q: 0.7, gain: 0.25, seed: 20 + i });
      // hats
      wash(ctx, out, time + beat / 2, time + beat / 2 + 0.05, { freq: 7000, q: 1.2, gain: 0.08, seed: 40 + i });
    }
  });
}

/** Ambient sound that belongs to each sample clip (periodic in LOOP). */
export function renderSampleAudio(kind) {
  if (kind === 'rain') {
    return render(LOOP, (ctx, out) => {
      wash(ctx, out, 0, LOOP, { freq: 3200, q: 0.35, gain: 0.35, seed: 71 });
      wash(ctx, out, 0, LOOP, { freq: 420, q: 0.5, gain: 0.18, seed: 72 });
      pad(ctx, out, 0, LOOP, [55, 82.41], 0.03, 260);
      [0.4, 1.3, 2.2, 2.7].forEach((time, index) => chime(ctx, out, time, 1400 + index * 180, 0.03, 0.2));
    });
  }
  return render(LOOP, (ctx, out) => {
    pad(ctx, out, 0, LOOP, [220, 277.18, 329.63], 0.03, 900);
    wash(ctx, out, 0, LOOP, { freq: 520, q: 0.4, gain: 0.22, swell: LOOP, seed: 31 });
    [0.55, 0.7, 1.85, 2.05].forEach((time, index) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      const f = index % 2 ? 2300 : 1900;
      osc.frequency.setValueAtTime(f, time);
      osc.frequency.exponentialRampToValueAtTime(f * 0.72, time + 0.12);
      g.gain.setValueAtTime(0.0001, time);
      g.gain.linearRampToValueAtTime(0.07, time + 0.02);
      g.gain.linearRampToValueAtTime(0.0001, time + 0.14);
      osc.connect(g).connect(out);
      osc.start(time);
      osc.stop(time + 0.16);
    });
  });
}
