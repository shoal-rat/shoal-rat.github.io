/* Ink tide — one clock for the whole print, including delayed jumps.
   Positions use CSS pixels and time is in seconds of visible playback. */
(function () {
  "use strict";
  const sea = document.getElementById("sea");
  if (!sea) return;
  const hero = sea.closest(".hero");
  const get = selector => hero.querySelector(selector);
  const header = document.querySelector(".site-header");
  const controls = get(".sea-controls");
  const toggle = get(".sea-toggle");
  const light = get(".sea-light");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  // Publish the preference together with the clock and the still frame.
  let reduced = motion.matches;
  const phone = matchMedia("(max-width: 880px)");
  const moon = get(".sea-moon");
  const sun = get(".sea-sun");
  const mist = [...hero.querySelectorAll(".sea-mist i")];
  const crest = get(".sea-crest");
  const layers = [...hero.querySelectorAll(".sea-band")];
  const stars = get(".sea-stars")?.getContext("2d");
  const flight = get(".sea-flight")?.getContext("2d");
  const spray = get(".sea-spray")?.getContext("2d");
  const tau = 2 * Math.PI;
  const { sin, cos, min, max, sqrt } = Math;
  const random = (a, b) => a + (b - a) * Math.random();
  const clamp = (x, a, b) => min(b, max(a, x));
  const move = (x, y) => "translate3d(" + x.toFixed(2) + "px," + y.toFixed(2) + "px,0)";

  function headerState() {
    header?.classList.toggle("is-clear", scrollY < 24);
  }
  addEventListener("scroll", headerState, { passive: true });
  headerState();
  if (!stars || !flight || !spray || !controls || !moon || !sun) return;
  sun.append(moon.querySelector(".moon-dial").cloneNode(true));
  const bodies = [moon, sun].map(node => ({
    node, dial: node.querySelector(".moon-dial"), orbit: node.querySelector(".moon-orbit")
  }));
  const sky = { day: 0, dusk: 0, radius: 0, originX: 0, originY: 0, horizon: 0 };
  // One reversible clock. At 0 the moon is high, at .5 both discs are
  // below the swell, and at 1 the sun is high.
  const crossingSeconds = 3.2;
  let phase = 0;
  function smooth(a, b, t) {
    const u = clamp((t - a) / (b - a), 0, 1);
    return u * u * (3 - 2 * u);
  }

  let w, h, size, lip, bands, water, cut;
  let time = 0, last = 0, frame = 0, visible = true, paused = false;
  let nextJump = 1.1, nextSpray = .2, nextStar = 3.5, nextWake = 0;
  let pointerX = 0, pointerY = 0, x = 0, y = 0, scroll = 0;
  let pulse = 0, meteor = null, fishDrawn = false;
  let trailTime = 0, trailX = 0, trailY = 0;
  let sunrise = false, dayStart = 0, birdHeight = 0;
  const fish = [], drops = [], rings = [], lights = [];

  function resizeCanvas(ctx, ratio) {
    const canvas = ctx.canvas;
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(canvas.clientHeight * ratio);
    // Each canvas is a window into the same scene, including the cropped
    // flight layer between the break and the foreground water.
    ctx.setTransform(ratio, 0, 0, ratio, 0, -canvas.offsetTop * ratio);
  }

  function measure() {
    w = sea.clientWidth;
    h = sea.clientHeight;
    if (!w || !h) return;
    size = clamp(min(w / 1000, h / 820), .58, 1.32);
    const ratio = min(devicePixelRatio || 1, 2, sqrt(2100000 / (w * h)));
    for (const ctx of [stars, spray, flight]) resizeCanvas(ctx, ratio);
    cut = flight.canvas.offsetTop;
    sky.originX = moon.offsetLeft;
    sky.originY = moon.offsetTop;
    sky.radius = moon.offsetWidth / 2;
    birdHeight = sky.originY - .026 * h;
    lip = { x: crest.offsetLeft, y: crest.offsetTop, w: crest.offsetWidth, h: crest.offsetHeight };
    bands = layers.map((node, i) => {
      // Round to whole pixels so the background's repeat and the wrap agree.
      const tile = Math.round(node.offsetHeight * [2.2555, 1.8049, 2.5222][i]);
      node.style.setProperty("--tile", tile + "px");
      return { node, tile, y: node.offsetTop, h: node.offsetHeight, dx: 0, dy: 0 };
    });
    water = bands[2];
    // The top tenth of the far print is transparent above its foam line.
    sky.horizon = bands[0].y + .10 * bands[0].h;
    sea.style.setProperty("--horizon", sky.horizon.toFixed(2) + "px");
    fish.length = drops.length = rings.length = lights.length = 0;
    meteor = null;
    pulse = 0;
    nextJump = min(nextJump, time + 2);
    drawSky();
    paint(0);
    sea.classList.add("has-surf");
  }

  function sparkle(ctx, px, py, radius) {
    ctx.beginPath();
    ctx.moveTo(px, py - radius);
    ctx.quadraticCurveTo(px + .08 * radius, py, px + .78 * radius, py);
    ctx.quadraticCurveTo(px, py, px, py + radius);
    ctx.quadraticCurveTo(px, py, px - .78 * radius, py);
    ctx.quadraticCurveTo(px, py, px, py - radius);
    ctx.fill();
  }

  function drawSky() {
    // Fixed seed keeps the star field stable across zoom and orientation changes.
    let seed = 469;
    const unit = () => ((seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296);
    const count = clamp(w * h / 4300, 80, 420);
    stars.fillStyle = "#ffdfab";
    for (let i = 0; i < count; i++) {
      const px = unit() * w, py = (.055 + unit() * .63) * h;
      const radius = .32 + unit() ** 4 * 1.12;
      if (px < (phone.matches ? .87 : .51) * w && py < (phone.matches ? .46 : .56) * h) continue;
      stars.globalAlpha = .18 + unit() * .63;
      stars.beginPath();
      stars.arc(px, py, radius, 0, tau);
      stars.fill();
      if (radius > 1.17) {
        sparkle(stars, px, py, radius * 3.2);
        lights.push({ px, py, radius, phase: unit() * tau });
      }
    }
    stars.globalAlpha = 1;
  }

  function moveSky(dt) {
    const target = Number(sunrise);
    const step = dt / crossingSeconds;
    if (reduced) phase = target;
    else phase += clamp(target - phase, -step, step);

    const down = 1 - Math.abs(phase * 2 - 1);
    sky.day = smooth(.19, .9, phase);
    sky.dusk = smooth(.08, .9, down);
    sea.style.setProperty("--day", sky.day.toFixed(4));
    sea.style.setProperty("--dusk", sky.dusk.toFixed(4));
    stars.canvas.style.opacity = 1 - smooth(.08, .68, phase);

    // Mirror the paths in time but keep the two horizon crossings apart.
    // The light follows a shallow arc at the top and cuts through the real
    // horizon at speed. The moving water itself masks the submerged portion.
    const bottom = sky.horizon + sky.radius * 1.12 + 5;
    const dx = -x * 9;
    const dy = scroll * h * .14 - y * 6 + 2.4 * sin(time * .54);
    for (let i = 0; i < bodies.length; i++) {
      const { node, dial, orbit } = bodies[i];
      const u = min(1, 2 * (i ? 1 - phase : phase));
      const fall = u * u * (1.85 - .85 * u);
      const turn = smooth(0, 1, u);
      const shore = i ? (phone.matches ? .827 : .853) : (phone.matches ? .31 : .535);
      const tx = (w * shore - sky.originX) * turn + dx * (1 - turn);
      const ty = (bottom - sky.originY) * fall + dy * (1 - fall);
      node.style.transform = move(tx, ty);
      node.style.visibility = u >= 1 ? "hidden" : "visible";
      if (u >= 1) continue;
      const halo = 1 - smooth(.4, .99, u);
      node.style.setProperty("--halo", halo.toFixed(3));
      dial.style.opacity = .81 * halo;
      orbit.style.transform = "rotate(" + (time * 2.36 - 12 + (i ? -1 : 1) * turn * 59) + "deg)";
    }
  }

  function changeLight() {
    sunrise = !sunrise;
    if (sunrise && phase < .5) dayStart = time + (frame ? (.5 - phase) * crossingSeconds : 0);
    const label = sunrise ? "Switch to moonlight" : "Switch to sunrise";
    light.title = label;
    light.setAttribute("aria-label", label);
    moon.title = sun.title = label;
    hero.classList.toggle("is-day", sunrise);
    sea.setAttribute("aria-label", sunrise
      ? "Sunrise over a woodblock sea with a vermilion sun and flying gulls."
      : "Moonlight over a woodblock sea with leaping koi.");
    if (!frame) {
      phase = Number(sunrise);
      paint(0);
    }
  }

  // Wing tips lag the shoulder on the downstroke. Long glides interrupt the
  // beats as the birds cross the light between the cloud bands.
  function gulls() {
    if (time < dayStart) return;
    const progress = ((time - dayStart) % 23) / 12;
    if (progress > 1) return;
    const span = 17 * size;
    spray.fillStyle = "#192439";
    spray.globalAlpha = smooth(.5, .82, phase) * .91 * min(1, progress * 6, (1 - progress) * 5);
    for (let i = 0; i < 4; i++) {
      const px = w * (1 - progress * .58) + span * i * 2.2;
      const py = birdHeight + span * (sin(time * .85 + i) * .65 + (i % 2 ? -.8 : .7));
      const phase = time * (5.8 + i * .21) + i;
      const beat = max(0, sin(time * 1.3 + i)) * .8;
      const joint = 5 + beat * sin(phase) * 6;
      const tip = 2 + beat * sin(phase - .94) * 13;
      spray.save();
      spray.translate(px, py);
      spray.scale(size * (1 - i * .1), size * (1 - i * .1));
      spray.beginPath();
      spray.moveTo(-18, -tip);
      spray.quadraticCurveTo(-10, -joint - 5, 0, -1);
      spray.quadraticCurveTo(7, -joint - 4, 18, -tip);
      spray.quadraticCurveTo(9, -joint, 0, 2);
      spray.quadraticCurveTo(-10, -joint, -18, -tip);
      spray.fill();
      spray.restore();
    }
    spray.globalAlpha = 1;
  }

  function skyLight() {
    const brightness = 1 - smooth(.08, .68, phase);
    spray.fillStyle = "#ffe1a4";
    for (const light of lights) {
      const gleam = max(0, sin(time * 1.57 + light.phase)) ** 6;
      if (gleam < .05) continue;
      spray.globalAlpha = brightness * .86 * gleam;
      sparkle(spray, light.px, light.py, light.radius * (3 + gleam * 2));
    }
    if (time >= nextStar) {
      meteor = { at: time, x: random(.72, .98) * w, y: h * (phone.matches ? .46 : .105) };
      nextStar = time + random(10, 21);
    }
    if (meteor) {
      const age = time - meteor.at;
      const px = meteor.x - age * 340 * size;
      const py = meteor.y + age * 125 * size;
      const tail = min(1, age * 4) * size;
      const gradient = spray.createLinearGradient(px, py, px + 136 * tail, py - 50 * tail);
      gradient.addColorStop(0, "#fff2ce");
      gradient.addColorStop(1, "#ffdb9d00");
      spray.fillStyle = gradient;
      spray.globalAlpha = brightness * max(0, sin(age / 1.45 * Math.PI)) ** 2;
      spray.beginPath();
      spray.moveTo(px, py - 1.1);
      spray.lineTo(px + 136 * tail, py - 50 * tail);
      spray.lineTo(px, py + 1.1);
      spray.fill();
      sparkle(spray, px, py, 4);
      if (age > 1.45) meteor = null;
    }
    spray.globalAlpha = 1;
  }

  function tide(dt) {
    // Distant planes lag behind the pointer. Two swells of different periods
    // add orbital motion to the current, so adjacent peaks never march in sync.
    const ease = 1 - Math.exp(-dt * 4.5);
    x += (pointerX - x) * ease;
    y += (pointerY - y) * ease;
    scroll += (clamp(scrollY / h, 0, 1) - scroll) * ease;
    pulse *= Math.exp(-dt * 2.15);
    moveSky(dt);
    mist.forEach((cloud, i) => {
      cloud.style.transform = move(w * .078 * sin(time * (.13 + i * .052) + i * 1.45) - x * 14, h * scroll * .1);
    });
    bands.forEach((band, i) => {
      const phase = time * (.85 + i * .27) + 2.2 * i;
      const amp = band.h * (.012 + i * .01);
      const orbital = sin(phase) + .52 * sin(phase * 1.67 - i);
      const current = time * [.009, .021, .039][i] + .09 * i;
      const offset = current * band.tile + amp * orbital - x * (i + 1) * 5;
      band.dx = -((offset % band.tile + band.tile) % band.tile);
      band.dy = amp * (cos(phase) + .6 * cos(phase * 1.67 - i) - pulse) +
        y * (i + 1) * 2 + scroll * h * (.048 - .029 * i);
      band.node.style.transform = move(band.dx, band.dy);
    });
    const phase = time * 1.12 + .48 * sin(time * .74);
    const surge = sin(phase) + .45 * sin(time * 1.87 + 1) + .85 * pulse;
    const dx = lip.w * .022 * cos(phase) - lip.w * .013 * surge + x * 11;
    // Only during the crossing, let the crest dip enough to see the rising disc.
    const dip = sky.dusk * max(0, sky.horizon - lip.y + .035 * lip.h);
    const dy = -lip.h * .032 * surge + y * 7 + scroll * h * .022 + dip;
    const angle = .025 * sin(phase - 1.25) - .018 * pulse;
    crest.style.transform = move(dx, dy) + " rotate(" + angle + "rad)";
    if (dt && time >= nextSpray) {
      // Project a point on the breaking lip around the plate's CSS pivot.
      const a = random(0, 1);
      const u = (.235 + .12 * a * a - .75) * lip.w;
      const v = (.36 - .29 * a - 1) * lip.h;
      const px = lip.x + dx + .75 * lip.w + u * cos(angle) - v * sin(angle);
      const py = lip.y + dy + lip.h + u * sin(angle) + v * cos(angle);
      for (let i = 0; i < 3; i++) {
        droplet(px, py, random(-146, -42), random(-114, -20), 176, random(.85, 1.65), i === 0 && a > .6);
      }
      nextSpray = time + clamp(.14 - surge * .065, .048, .24);
    }
  }

  // The near print's foam ridge sits higher towards the middle of each tile.
  function surface(px) {
    const phase = (px - water.dx) / water.tile;
    return water.y + water.dy + water.h * (.137 + .063 * cos(tau * phase));
  }

  function droplet(px, py, vx, vy, gravity, life, gold) {
    if (drops.length >= 150) return;
    drops.push({ px, py, vx: vx * size, vy: vy * size, gravity: gravity * size,
      life, age: 0, r: random(1.5, 3.5) * size, gold });
  }

  function ripple(px, py, radius, flat) {
    if (rings.length >= 14) rings.shift();
    rings.push({ px, py, radius, flat, age: 0 });
  }

  function splash(px, py, direction, landing) {
    ripple(px, py, (landing ? 100 : 68) * size, true);
    for (let i = 0; i < (landing ? 19 : 11); i++) {
      droplet(px + random(-7, 7), py, random(-140, 140) + direction * 60,
        -random(92, landing ? 345 : 230), 760, random(.42, .94), i % 4 === 0);
    }
  }

  function foam(dt) {
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i];
      const t = d.age += dt;
      if (t >= d.life) {
        drops.splice(i, 1);
        continue;
      }
      const px = d.px + t * d.vx;
      const py = d.py + t * (d.vy + .5 * t * d.gravity);
      spray.globalAlpha = (1 - (t / d.life) ** 1.7) * .94;
      spray.fillStyle = d.gold ? "#ffc466" : "#fff1d0";
      if (d.gold) {
        sparkle(spray, px, py, d.r * 2.2);
      } else {
        spray.beginPath();
        spray.ellipse(px, py, d.r, d.r * .72, Math.atan2(d.vy + d.gravity * t, d.vx), 0, tau);
        spray.fill();
      }
    }
    for (let i = rings.length - 1; i >= 0; i--) {
      const ring = rings[i];
      ring.age += dt;
      if (ring.age > 1.48) {
        rings.splice(i, 1);
        continue;
      }
      for (let j = 0; j < 3; j++) {
        const t = ring.age - .16 * j;
        if (t <= 0 || t >= 1.15) continue;
        const radius = ring.radius * (1 - (1 - t / 1.15) ** 2);
        spray.globalAlpha = (1 - t / 1.15) ** 1.6;
        spray.lineWidth = (j === 0 ? 2.2 : 1.3) * size;
        spray.strokeStyle = j === 1 ? "#f3ad5e" : "#fff1bf";
        spray.beginPath();
        spray.ellipse(ring.px, ring.py, radius, radius * (ring.flat ? .18 : .84), 0, 0, tau);
        spray.stroke();
      }
    }
    spray.globalAlpha = 1;
  }

  // Local coordinates follow the spine. The forked caudal fin sweeps behind
  // the peduncle while the pectoral fin fans out as the fish rolls at the apex.
  const ink = "#162435";
  const paper = "#fff0c5";
  const body = new Path2D("M-29-5Q-14-13 8-15Q34-19 49-3Q54 3 43 7Q28 18 7 15Q-9 14-29 5Z");
  const dorsal = new Path2D("M11-13Q-3-26-19-23Q-13-19-23-9Z");
  const pectoral = new Path2D("M0 0Q-3 11-19 17Q-20 4-9-1Z");
  const markings = new Path2D("M-22-6Q-9-9-4-1Q7 6 10-5Q16-14 11-17L-21-18Z M27-17Q19-5 31-2Q40 1 42-11Z M-8 9Q-3 4 0 9L1 17H-8Z");
  const gills = new Path2D("M24-10Q15-3 23 10M48 2Q44 2 42 4M46 5Q47 10 53 10");
  const tail = new Path2D("M0-4C-12-6-18-23-39-22Q-28-8-32 0Q-30 10-41 21C-20 24-13 6 0 4Z");
  const rays = new Path2D("M-3-2L-30-16M-3 2L-32 15M-8 0L-30 0");
  const colors = ["#e65631", "#edaa34", "#da4931"];
  function koi(f, px, py, angle, phase) {
    const ctx = flight;
    const accent = colors[f.color];
    const beat = sin(phase * 15 + f.color);
    const scale = f.length / 122;
    function paintPath(path, fill) {
      ctx.fillStyle = fill;
      ctx.fill(path);
      ctx.stroke(path);
    }
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(angle * f.dir);
    ctx.scale(scale * f.dir, scale);
    ctx.lineJoin = "round";
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.8;
    ctx.save();
    ctx.translate(-27, 0);
    ctx.rotate(.36 * beat + .22 * cos(phase * 5));
    ctx.scale(1, .88 + .12 * cos(phase * 16));
    paintPath(tail, "#ffb45c");
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.3;
    ctx.stroke(rays);
    ctx.restore();
    paintPath(dorsal, accent);
    paintPath(body, f.color === 1 ? "#ffdb7d" : paper);
    ctx.save();
    ctx.clip(body);
    ctx.fillStyle = accent;
    ctx.fill(markings);
    ctx.strokeStyle = "#9a531f80";
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    for (let r = -1; r <= 1; r++) {
      for (let a = -16; a < 16; a += 7) {
        const u = a + (r ? 3.5 : 0);
        ctx.moveTo(u, r * 6 - 3);
        ctx.quadraticCurveTo(u - 5, r * 6, u, r * 6 + 3);
      }
    }
    ctx.stroke();
    ctx.restore();
    ctx.lineWidth = 1.4;
    ctx.stroke(gills);
    ctx.beginPath();
    ctx.arc(36, -4, 3.5, 0, tau);
    ctx.fillStyle = ink;
    ctx.fill();
    ctx.fillStyle = paper;
    ctx.fillRect(36, -6, 1.7, 1.7);
    ctx.translate(17, 6);
    ctx.rotate(.19 * beat);
    ctx.scale(1, .72 + .35 * sin(phase * Math.PI));
    paintPath(pectoral, "#f79949");
    ctx.restore();
  }

  function school(center, count, boost) {
    const dir = center < w * .42 ? 1 : -1;
    let delay = 0;
    for (let i = 0; i < count && fish.length < 6; i++) {
      const factor = i ? random(.57, .85) : 1;
      const travel = min(w * .51, random(285, 374) * size) * factor;
      const mid = clamp(center - dir * i * 40 * size, travel / 2 + 16, w - travel / 2 - 16);
      const rise = min(h * (phone.matches ? .18 : .25), 213 * size) * factor * boost;
      const duration = sqrt(8 * rise / (852 * size));
      fish.push({
        launch: time + delay, start: mid - dir * travel / 2, dir, travel, rise, duration,
        length: 125 * size * factor, color: i % 3, out: false, landed: false
      });
      delay += random(.18, .37);
    }
    nextJump = time + random(6.5, 11.5);
  }

  function swim(dt) {
    if (!fish.length && !fishDrawn) return;
    flight.clearRect(0, cut, w, h - cut);
    fishDrawn = fish.length > 0;
    for (let i = fish.length - 1; i >= 0; i--) {
      const f = fish[i];
      const phase = (time - f.launch) / f.duration;
      if (phase < -.11) continue;
      if (phase > 1.14) {
        fish.splice(i, 1);
        continue;
      }
      const px = f.start + f.dir * f.travel * phase;
      const level = surface(px);
      if (f.base == null) f.base = level;
      const py = f.base - 4 * f.rise * phase * (1 - phase);
      const slope = 4 * f.rise * (2 * phase - 1);
      if (py <= level && !f.out) {
        f.out = true;
        splash(px, level, f.dir, false);
      } else if (f.out && py > level && !f.landed && phase > .5) {
        f.landed = true;
        splash(px, level, f.dir, true);
      }
      if (dt && f.out && !f.landed && Math.random() < dt * 19) {
        droplet(px - f.dir * f.length * .23, py, -f.dir * 40, random(-42, 20), 520, .53, true);
      }
      koi(f, px, py, Math.atan2(slope, f.travel), phase);
    }
  }

  function paint(dt) {
    spray.clearRect(0, 0, w, h);
    tide(dt);
    if (reduced) return;
    if (dt && time >= nextJump && !fish.length) {
      const middle = phone.matches ? random(.36, .58) : random(.54, .68);
      school(w * middle, time < 3 ? 3 : Math.ceil(random(0, 2.4)), 1);
    }
    if (phase < .68) skyLight();
    if (phase > .5) gulls();
    swim(dt);
    foam(dt);
  }

  function tick(now) {
    // Clamp the first step after a slow frame. No background catch-up bursts.
    if (last && now - last < 15) {
      frame = requestAnimationFrame(tick);
      return;
    }
    const dt = last ? min((now - last) / 1000, .05) : 0;
    last = now;
    time += dt;
    paint(dt);
    frame = requestAnimationFrame(tick);
  }

  function sync() {
    const running = !paused && visible && !document.hidden && !reduced;
    controls.hidden = false;
    hero.classList.toggle("is-running", running);
    hero.classList.toggle("is-still", paused);
    const label = paused ? "Resume animation" : "Pause animation";
    toggle.setAttribute("aria-label", label);
    toggle.title = label;
    if (running && !frame) {
      last = 0;
      frame = requestAnimationFrame(tick);
    } else if (!running && frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  }

  function settle() {
    if (paused || reduced) return false;
    paused = true;
    sync();
    return "settled";
  }

  function wake(px = w * (phone.matches ? .43 : .61), py = surface(px)) {
    if (reduced) return "reduced";
    paused = false;
    sync();
    if (!visible || document.hidden || time < nextWake) return "busy";
    nextWake = time + .38;
    pulse = 1;
    ripple(px, py, 132 * size, false);
    for (let i = 0; i < 18; i++) {
      const angle = tau * i / 18;
      const speed = random(80, 230);
      droplet(px, py, speed * cos(angle), speed * sin(angle) - 40, 270, .85, true);
    }
    school(px, 3, 1.17);
    return true;
  }

  // Keep both interfaces used by the site terminal.
  window.__sea = {
    get state() { return reduced ? "reduced" : paused ? "still" : "alive"; },
    play: () => wake(), settle
  };
  window.__setSea = alive => alive ? wake() : settle();

  light.addEventListener("click", changeLight);
  moon.title = sun.title = light.title;
  get("#sea-button").addEventListener("click", () => wake());
  toggle.addEventListener("click", () => {
    paused = !paused;
    sync();
  });
  sea.addEventListener("click", event => {
    if (moon.contains(event.target) || sun.contains(event.target)) return changeLight();
    if (reduced || paused) return;
    const rect = sea.getBoundingClientRect();
    wake(event.clientX - rect.left, event.clientY - rect.top);
  });
  hero.addEventListener("pointermove", event => {
    if (!frame || event.pointerType === "touch") return;
    pointerX = clamp(2 * event.clientX / w - 1, -1, 1);
    const py = event.clientY + scrollY;
    pointerY = clamp(2 * py / h - 1, -1, 1);
    // A short wake only when the pointer actually skims the water.
    if (event.target === sea && py > bands[0].y && time >= trailTime &&
        Math.hypot(event.clientX - trailX, py - trailY) > 18) {
      trailTime = time + .07;
      trailX = event.clientX;
      trailY = py;
      droplet(trailX, trailY, random(-38, 15), -60, 220, .68, true);
      droplet(trailX, trailY, random(-30, 30), -30, 190, .46, false);
    }
  }, { passive: true });
  hero.addEventListener("pointerleave", () => { pointerX = pointerY = 0; });
  document.addEventListener("visibilitychange", sync);
  motion.addEventListener("change", event => {
    reduced = event.matches;
    sync();
    measure();
  });
  if (window.IntersectionObserver) {
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    }).observe(hero);
  }
  if (window.ResizeObserver) {
    new ResizeObserver(() => {
      if (sea.clientWidth !== w || sea.clientHeight !== h) measure();
    }).observe(sea);
  } else {
    addEventListener("resize", measure);
  }
  measure();
  sync();
})();
