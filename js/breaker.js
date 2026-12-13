/* Moving water for the woodblock print.
   The horizon and the foreground are height fields. A breaking wave is not:
   the back, the hollow and the plunging jet can share an x coordinate. We
   draw it as a family of parametric streamlines between two cubic splines. */
(function () {
  "use strict";
  const { PI, sin, cos, min, max, abs, exp, sqrt } = Math;
  const TAU = 2 * PI;
  const mix = (a, b, t) => a + (b - a) * t;
  const clamp = x => max(0, min(x, 1));
  function ramp(a, b, x) {
    const u = clamp((x - a) / (b - a));
    return u * u * (3 - 2 * u);
  }
  // Persistent irregularities along the print, never new noise per frame.
  const hash = i => {
    const k = sin(i * 127.1 + 311.7) * 43758.5453;
    return k - Math.floor(k);
  };
  const navy = "#061d34", ivory = "#ffebc5", white = "#fff4d7";
  function curve(path, points, reverse) {
    if (reverse) {
      path.lineTo(points[12], points[13]);
      path.bezierCurveTo(points[10], points[11], points[8], points[9], points[6], points[7]);
      path.bezierCurveTo(points[4], points[5], points[2], points[3], points[0], points[1]);
    } else {
      path.moveTo(points[0], points[1]);
      path.bezierCurveTo(points[2], points[3], points[4], points[5], points[6], points[7]);
      path.bezierCurveTo(points[8], points[9], points[10], points[11], points[12], points[13]);
    }
  }

  function point(p, t) {
    const i = t < .5 ? 0 : 6;
    const v = 2 * t - i / 6, u = 1 - v;
    const a = u * u * u, b = 3 * u * u * v, c = 3 * u * v * v, d = v * v * v;
    return [
      p[i] * a + p[i + 2] * b + p[i + 4] * c + p[i + 6] * d,
      p[i + 1] * a + p[i + 3] * b + p[i + 5] * c + p[i + 7] * d
    ];
  }

  function pathBetween(p, q) {
    const path = new Path2D();
    curve(path, p, false);
    curve(path, q, true);
    path.closePath();
    return path;
  }

  // Ragged foam stamps. The individual lobes share a footprint, with hollow
  // eddies cut back into the shadow and a fringe of detached droplets.
  function spindrift(seed) {
    const shape = new Path2D(), shade = new Path2D(), flecks = new Path2D();
    for (let i = 0; i < 13; i++) {
      const t = i / 12;
      const x = t * 2 - 1, y = sin(t * PI) * -.23 + hash(seed + i) * .28;
      const r = (.2 + hash(seed - i) * .26) * (.44 + .56 * sin(PI * t));
      shape.moveTo(x + r, y);
      shape.arc(x, y, r, 0, TAU);
      shade.moveTo(x + r, y + .24);
      shade.arc(x, y + .24, r * .88, 0, TAU);
      const u = x + hash(3 * seed + i) * .36, v = y - r - hash(i * 4 + seed) * .48;
      flecks.moveTo(u, v);
      flecks.arc(u, v, .016 + hash(8 * i - seed) * .046, 0, TAU);
    }
    // Cache these tiny brush tips once. A crash can paint several hundred
    // of them on different trajectories, at different scales and opacities.
    const tip = document.createElement("canvas");
    tip.width = 224;
    tip.height = 192;
    const brush = tip.getContext("2d");
    brush.setTransform(70, 0, 0, 70, 112, 106);
    brush.fillStyle = "#82b5c5";
    brush.fill(shade);
    brush.fillStyle = ivory;
    brush.fill(shape);
    brush.fill(flecks);
    return tip;
  }

  const foamPrints = Array.from({ length: 11 }, (_, i) => spindrift(i * 19.2));
  function tuft(ctx, x, y, r, angle, index, flat = .86) {
    if (r < .45) return;
    const stamp = foamPrints[index % foamPrints.length];
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(r, r * flat);
    ctx.drawImage(stamp, -1.6, -106 / 70, 3.2, 192 / 70);
    ctx.restore();
  }

  window.InkBreaker = function (ctx) {
    let width, height, horizon, line, amplitude, scale, axis, compact;
    let clock = 0, now = 0, offset = 0, power = 0, wind = 0, lull = 0;
    let serial = 0, front, rows = [];
    const rollers = [], spray = [], wash = [], ripples = [];
    const detail = new Float32Array(14);
    const streaks = Array.from({ length: 70 }, (_, i) => ({
      u: (i + hash(i) * .4) / 70, phase: hash(i + 4.7), speed: .17 + hash(i - 17.5) * .19,
      width: .55 + hash(i * 2.4) ** 3 * 3.2,
      color: ["#79b8cb", "#081e3a", "#a9d8d6", "#1a5985", "#c8e8d6"][i % 5]
    }));

    function seedRoller(age) {
      const n = serial++;
      return {
        age, rate: .94 + .13 * hash(n), strength: n ? .85 + .17 * hash(n + 11) : 1,
        reach: .92 + .16 * hash(n + 21), impact: false, carry: 0,
        seed: hash(n + 15) * TAU, gap: 5.3 + hash(n + 60) * 1.15
      };
    }

    function resize(w, h, mobile, waterSpace) {
      width = w;
      height = h;
      compact = mobile;
      line = mobile ? h - waterSpace * .315 : h * .819;
      horizon = mobile ? h - waterSpace * .552 : h * .627;
      amplitude = mobile ? min(w * .63, waterSpace * .525) : min(h * .482, w * .366);
      scale = amplitude / 460;
      axis = mobile ? w * .765 : w * .778;
      rows = [];
      const count = compact ? 6 : 8;
      for (let i = 0; i < count; i++) {
        const depth = i / count, span = depth ** 1.46;
        const wavelength = amplitude * (.23 + 1.04 * span);
        const step = max(2, min(wavelength / 17, w / 95));
        rows.push({ base: mix(horizon, line, span), amp: amplitude * (.009 + .065 * span),
          phase: 3.55 * i, k: TAU / wavelength, step, depth });
      }
      front = { base: line, amp: amplitude * .043, phase: 1.1, k: TAU / (amplitude * 1.27),
        step: max(4, width / 145), depth: 1 };
      // Only draw the part of each row that can show through the next trough.
      for (let i = 0; i < rows.length; i++) {
        const next = rows[i + 1] || front;
        rows[i].bottom = next.base + 1.6 * next.amp + (next === front ? scale * 100 : 0) + 5;
      }
      front.bottom = height + 2;
      spray.length = wash.length = rollers.length = ripples.length = 0;
      serial = 0;
      rollers.push(seedRoller(-1.55));
    }

    function disturb(x, energy) {
      if (ripples.length === 4) ripples.shift();
      ripples.push({ x, energy, birth: now });
    }

    function surface(row, x) {
      const kx = row.k * x;
      const a = sin(kx + row.a);
      const b = sin(.58 * kx + row.b);
      const c = sin(1.91 * kx + row.c);
      // Bound harmonics sharpen the ridges without copying the troughs.
      const z = .72 * a + .52 * b + .21 * c;
      let displacement = 0;
      if (row === front) {
        for (const impulse of ripples) {
          const t = now - impulse.birth;
          const distance = abs(x - impulse.x) / scale - t * 307;
          const damping = exp(-t * 1.52 - distance * distance / 15800);
          displacement += impulse.energy * 29 * scale * damping * sin(distance * .047);
        }
      }
      return row.base + displacement - row.amp * (z + .34 * z * z + .08 * sin(3.21 * kx + row.a * 2));
    }

    function advance(row) {
      const speed = sqrt(row.k * amplitude * .38);
      row.a = row.phase + clock * speed;
      row.b = row.phase * .29 + clock * speed * .74;
      row.c = row.phase * 1.61 + clock * speed * 1.41;
    }

    function paintRow(row, near, sky) {
      const step = row.step, base = row.base;
      const path = new Path2D(), highlights = new Path2D(), flecks = new Path2D();
      const depth = row.depth, amp = row.amp;
      let previous = surface(row, -step);
      path.moveTo(-step, previous);
      for (let x = 0; x <= width + 2 * amp + step; x += step) {
        const py = surface(row, x);
        path.lineTo(x, py);
        const foam = ramp(.32, 1.18, (base - py) / amp);
        if (foam > .04) {
          highlights.moveTo(x - step, previous);
          highlights.lineTo(x, py);
          const n = near ? 4 : 2;
          for (let j = 0; j < n; j++) {
            const u = (j + .5) / n;
            const r = (1 + depth * 2.7) * foam * (.62 + .4 * sin(x * 1.7 + now * 2 + j));
            const px = x - step * (1 - u), fy = mix(previous, py, u) + sin(px * .75 + row.a) * r;
            flecks.moveTo(px + r, fy);
            flecks.arc(px, fy, r, 0, TAU);
          }
        }
        previous = py;
      }
      const topEdge = new Path2D(path);
      path.lineTo(width + 2 * amp + step, row.bottom);
      path.lineTo(-step, row.bottom);
      path.closePath();
      const shade = ctx.createLinearGradient(0, base - amp * 1.8, 0, base + amp * (near ? 4.5 : 2.4));
      shade.addColorStop(0, near ? "#276087" : "#629faf");
      shade.addColorStop(.24, near ? "#0e4167" : "#266888");
      shade.addColorStop(.47, near ? "#092d4c" : "#114064");
      shade.addColorStop(1, "#071d32");
      ctx.fillStyle = shade;
      ctx.fill(path);
      ctx.strokeStyle = navy;
      ctx.lineWidth = 1.6;
      ctx.stroke(path);
      ctx.save();
      ctx.clip(path);
      if (!near && sky.shine > 0) shimmer(row, sky);
      const strokes = near ? 16 : 6;
      for (let i = 0; i < strokes; i++) {
        const d = (i + 1) / strokes;
        ctx.save();
        ctx.translate(-amp * d * (1.15 + .35 * sin(clock * 1.4 + row.phase + 4 * d)),
          (near ? 6.5 : 2.55) * amp * (d + .016 * sin(clock + 5 * d + row.phase)));
        ctx.strokeStyle = i % 3 ? "#78b8cf80" : "#071b32bb";
        ctx.lineWidth = max(.65, amp * .073) * (.65 + hash(i));
        ctx.stroke(topEdge);
        ctx.restore();
      }
      ctx.restore();
      ctx.strokeStyle = "#ebd9b1";
      ctx.lineWidth = .82 + 1.3 * depth;
      ctx.stroke(highlights);
      ctx.fillStyle = ivory;
      ctx.fill(flecks);
    }

    // Normalised local units: a full-height breaker is 460 units high.
    // The lip pitches before the foot moves. During free fall its vertical
    // displacement is quadratic, while its horizontal momentum carries on.
    function profile(r) {
      const t = r.age;
      const rise = ramp(-5.6, -1.32, t);
      const pitch = ramp(-2.77, -.65, t);
      const fall = clamp(1 + t / 1.13);
      const strike = fall * fall;
      const collapse = ramp(-.05, 2.64, t);
      const spill = ramp(.02, 1.45, t);
      // A lull opens a sightline to the horizon as the light changes.
      const a = (.06 + .94 * rise) * (1 - .97 * collapse) * (1 - .70 * lull);
      const lip = (-397 + pitch * 103 + strike * 296) * a;
      const reach = (-8 - 207 * pitch - 78 * fall) * r.reach - spill * 118;
      const center = 245 * (1 - rise) - (t + 1.2) * 55 - 85 * collapse;
      const inner = [
        -795, 62, -335, 2, -190 + pitch * 285, (-104 + 114 * pitch) * a,
        -123 + 144 * pitch, (-221 + spill * 88) * a,
        -80 + 93 * pitch - 95 * spill, (-314 - 56 * pitch + spill * 154) * a,
        -33 - 135 * pitch - 54 * fall, (-357 - 8 * pitch + strike * 46 + spill * 159) * a,
        reach, lip
      ];
      // After impact the open barrel pinches shut from the bottom.
      const fill = ramp(-.02, 1.25, t);
      const runout = [-795, 62, -630, 21, -482, 0, -422, -18, -394, -29, -380, -22];
      for (let i = 0; i < 12; i++) inner[i] = mix(inner[i], runout[i], fill);
      const back = [
        980, 100, 550, 4, 385, -328 * a, 166, -410 * a,
        78 - 146 * pitch, (-460 - 43 * pitch) * a,
        28 - 283 * pitch - 50 * fall, (-449 - 54 * pitch + spill * 118) * a,
        reach - 87 * pitch - 7, lip - (55 + 8 * pitch - 56 * strike) * a
      ];
      smoothJoin(inner);
      smoothJoin(back);
      const s = scale * r.strength;
      return { t, a, inner, back, pitch, fall, spill, s, x: axis + center * s + offset,
        y: line + 8 * s + 3 * s * sin(t * 3 + r.seed) };
    }

    // Collinear handles on both sides of the shoulder keep each filament
    // tangent-continuous from the foot of the wave through the overhang.
    function smoothJoin(p) {
      const dx = p[8] - p[4], dy = p[9] - p[5];
      const len = Math.hypot(dx, dy) || 1;
      const left = Math.hypot(p[6] - p[4], p[7] - p[5]) / len;
      const right = Math.hypot(p[8] - p[6], p[9] - p[7]) / len;
      p[4] = p[6] - left * dx;
      p[5] = p[7] - left * dy;
      p[8] = p[6] + right * dx;
      p[9] = p[7] + right * dy;
    }

    function contour(p, u, result) {
      const { inner, back } = p;
      for (let i = 0; i < 14; i++) result[i] = mix(inner[i], back[i], u);
      // A family of bent streamlines follows the hollow, instead of cutting
      // diagonally from the beach to the top of the wave.
      const bend = sin(u * PI);
      result[4] += bend * 124;
      result[6] += bend * 94;
      result[7] += bend * 109 * p.a;
      result[8] += bend * 61;
      result[9] += bend * 36 * p.a;
      result[10] += bend * 33 * p.pitch;
      smoothJoin(result);
      return result;
    }

    function carve(p, seed) {
      const shade = ctx.createLinearGradient(-70, -460 * p.a, 64, 13);
      shade.addColorStop(0, "#83bfcc");
      shade.addColorStop(.21, "#266e93");
      shade.addColorStop(.46, "#0b4269");
      shade.addColorStop(.85, "#071f3c");
      shade.addColorStop(1, "#164769");
      const shape = pathBetween(p.inner, p.back);
      ctx.fillStyle = shade;
      ctx.fill(shape);
      ctx.strokeStyle = navy;
      ctx.lineWidth = 2.4;
      ctx.stroke(shape);
      ctx.save();
      ctx.clip(shape);
      // Alternate broad washes and narrow cuts of ink.
      const stops = [0, .034, .065, .18, .24, .32, .44, .48, .55, .7, .76, .9, 1];
      const washes = ["#9ccfd4", "#4385a3", "#13507c", "#06254a", "#082f53", "#33799b",
        "#82bac4", "#4997b1", "#0b4169", "#061f42", "#28759a", "#94c9cc"];
      let last = p.inner;
      for (let i = 1; i < stops.length; i++) {
        const u = stops[i] + .013 * sin(i * 5 + clock * 1.6 + seed);
        const stroke = contour(p, u, []);
        ctx.fillStyle = washes[i - 1];
        ctx.fill(pathBetween(last, stroke));
        last = stroke;
      }
      const baseAlpha = ctx.globalAlpha;
      const n = compact ? 48 : streaks.length;
      for (let i = 0; i < n; i++) {
        const cut = streaks[i];
        const at = (cut.phase + clock * cut.speed) % 1;
        contour(p, (i + .34 * sin(i * 5 + 2.2 * clock)) / n, detail);
        detail[4] += 14 * sin(seed + 5.2 * cut.u + clock * 3);
        detail[8] += 6 * sin(17 * cut.u - clock * 2);
        smoothJoin(detail);
        ctx.beginPath();
        curve(ctx, detail, false);
        ctx.strokeStyle = cut.color;
        ctx.lineWidth = cut.width;
        ctx.globalAlpha = baseAlpha * (.58 + .28 * sin(i + clock * 1.4));
        ctx.stroke();
        // Broken highlights run along the face, speed increasing near the lip.
        if (i % 3 !== 2) {
          ctx.globalAlpha = baseAlpha * .9 * sin(PI * at);
          ctx.strokeStyle = i % 2 ? "#d3ebdf" : "#f7e1b4";
          ctx.lineWidth = cut.width * 1.2;
          const start = .12 + .8 * at;
          const f = point(detail, start);
          const m = point(detail, start + .026);
          const end = point(detail, start + .052);
          ctx.beginPath();
          ctx.moveTo(...f);
          ctx.quadraticCurveTo(...m, ...end);
          ctx.stroke();
          ctx.fillStyle = "#ffebbe";
          const tangent = Math.atan2(end[1] - f[1], end[0] - f[0]);
          ctx.beginPath();
          for (let j = 0; j < 5; j++) {
            const px = f[0] + hash(19 * i + j) * 18;
            const py = f[1] + hash(35 * i + j) * 18;
            const radius = .6 + hash(48 * i + j) * 2.4;
            ctx.moveTo(px + radius * cos(tangent), py + radius * sin(tangent));
            ctx.ellipse(px, py, radius, .54 * radius, tangent, 0, TAU);
          }
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // Accelerating streams of froth along the crest. Each curling finger has
    // a dark keyline, a blue underside and a torn ivory edge.
    const curl = new Path2D("M-12 8C-1 26 9 10 16 22Q27 30 33 21Q39 28 51 24Q61 25 63 14C78 15 79 5 78 1Q87-4 78-14C87-24 72-21 75-30Q67-36 66-26C55-25 64-12 58-10Q57-19 48-15Q40-13 48-8C45-4 37 2 34-2Q42-13 29-11C24-21 12-17 11-11Q-19-26-12 8");
    const lace = new Path2D("M-15-5Q-10-19 8-11Q14-23 27-12Q39-13 31-4Q42-7 46-18Q55-24 55-10Q60-12 59-22C62-33 70-36 73-25Q64-26 67-14C62-8 71-5 56 1Q45-5 32 6C15 16 20-6 10 3Q1 12-15-5");
    function finger(x, y, angle, length, breadth, i) {
      if (length < 1.7 || breadth < 1.8) return;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.scale(length / 78, breadth / 42);
      ctx.strokeStyle = "#062944";
      ctx.lineWidth = 2.8;
      ctx.stroke(curl);
      ctx.fillStyle = i % 4 === 1 ? "#c5ded5" : ivory;
      ctx.fill(curl);
      ctx.fillStyle = i % 3 ? "#78adc3" : "#b2d1d1";
      ctx.fill(lace);
      ctx.fillStyle = ivory;
      ctx.beginPath();
      for (let k = 0; k < 5; k++) {
        const a = i * 7 + k;
        const px = 72 + hash(a) * 28, py = -35 + hash(a + 25) * 59, r = 1 + 3 * hash(a + 19);
        ctx.moveTo(px + r, py);
        ctx.arc(px, py, r, 0, TAU);
      }
      ctx.fill();
      ctx.restore();
    }

    function crown(p, seed) {
      const { a, pitch, fall, back } = p;
      const froth = .54 + .46 * pitch;
      const rim = contour(p, .85, []);
      const cap = pathBetween(rim, back);
      ctx.save();
      ctx.clip(cap);
      const tint = ctx.createLinearGradient(0, -460 * a, 0, 0);
      tint.addColorStop(0, ivory);
      tint.addColorStop(.32, "#afd5d3");
      tint.addColorStop(1, "#387e9f");
      ctx.fillStyle = tint;
      ctx.fill(cap);
      ctx.restore();

      const count = compact ? 19 : 26;
      for (let i = 0; i < count; i++) {
        const pos = (i / count + clock * .067 + seed) % 1;
        const u = .23 + .77 * pos;
        const [px, py] = point(back, u);
        const [qx, qy] = point(back, u - .008);
        const angle = Math.atan2(qy - py, qx - px);
        const r = (14 + hash(i + seed) * 27) * a * ramp(0, .18, pos) * (1 - ramp(.93, 1, pos));
        tuft(ctx, px, py + r * .19, r, angle, i, .6 + .23 * cos(i + clock * 2.3));
        if (pos > .31) {
          const [sx, sy] = point(rim, u);
          tuft(ctx, sx, sy, r * .95, angle, i + 2, .86);
          finger(sx, sy, angle + PI - .5 + sin(clock * 1.4 + i) * .28,
            r * (1.26 + .54 * sin(clock * 2 - i)), r * .91, i);
        }
      }
      if (a < .09) return;
      for (let i = 0; i < 13; i++) {
        const u = i / 12;
        const strand = contour(p, u, detail);
        const [lx, ly] = point(strand, .91 + .088 * hash(i * 3.27));
        const l = (31 + hash(i + seed) * 74) * a * froth;
        const tilt = sin(clock * 2.3 + i * 8) * .23 + (i % 3 - 1) * .23;
        const direction = PI - pitch * .43 - fall * .85 + tilt;
        const breadth = (21 + hash(i + 11.4) * 43) * a;
        finger(lx, ly, direction, l, breadth, i);
        const [hx, hy] = point(strand, .82 + hash(i * 5.2) * .13);
        tuft(ctx, hx, hy, breadth * .54, direction - PI, i + 8, .89);
        if (i % 3) finger(hx, hy, direction + .25, l * .71, breadth * .72, i + 1);
      }
    }

    function eject(x, y, vx, vy, r, life, falling) {
      if (spray.length < (compact ? 235 : 390)) {
        spray.push({ x, y, vx: vx * scale, vy: vy * scale, radius: r * scale, life, age: 0, falling });
      }
    }

    function raft(x, vx, radius) {
      if (wash.length >= 115) wash.shift();
      wash.push({ x, vx: vx * scale, radius: radius * scale, age: 0,
        life: 1.65 + Math.random() * 2.2, seed: Math.random() * TAU });
    }

    function impact(r, p) {
      const px = p.x + (p.inner[12] - 28) * p.s;
      const intensity = (r.strength + .19 * power) * (1 - .46 * lull);
      r.impact = true;
      r.hitX = px;
      disturb(px, 1.26 * intensity);
      // This burst occurs exactly once, on the step crossing contact.
      const count = compact ? 73 : 114;
      for (let i = 0; i < count; i++) {
        const f = Math.random(), vx = (Math.random() - .68) * 790;
        eject(px + (Math.random() - .5) * 72 * scale, line - 7 * scale, vx,
          -(155 + f * 540) * intensity, (2 + Math.random() * 7) * (1.1 - .6 * f), 1.9, false);
      }
      for (let i = 0; i < 29; i++) raft(px, (Math.random() - .67) * 719, 15 + Math.random() * 37);
    }

    function breaker(r, dt) {
      const p = profile(r);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(p.s, p.s);
      ctx.globalAlpha = ramp(-5.45, -4.25, p.t) * (1 - ramp(1.81, 2.64, p.t));
      if (ctx.globalAlpha > .01) {
        carve(p, r.seed);
        crown(p, r.seed);
      }
      ctx.restore();

      if (dt && p.t >= 0 && !r.impact) impact(r, p);
      if (dt && p.t < .72) {
        const density = ramp(-3.8, -1.15, p.t) * (1 - ramp(.1, .72, p.t));
        r.carry += density * (compact ? 61 : 95) * dt;
        while (r.carry >= 1) {
          r.carry--;
          const u = Math.random();
          const water = contour(p, u, detail);
          const [sx, sy] = point(water, .91 + .09 * Math.random());
          eject(p.x + sx * p.s, p.y + sy * p.s, -60 - Math.random() * 220 + wind,
            -160 * Math.random() + 390 * p.fall, 1.2 + 3.9 * Math.random(), 1.65, true);
        }
      }
      if (r.impact && p.t < 2.25) plume(r);
    }

    function plume(r) {
      const t = r.age;
      const alive = 1 - ramp(.48, 2.25, t);
      const radius = 72 + 195 * (1 - exp(-t * 2));
      // A dense turbulent core, followed by thinner ballistic sheets.
      ctx.save();
      ctx.translate(r.hitX - 72 * scale * t, line + 8 * scale);
      ctx.scale(scale, scale);
      ctx.globalAlpha = alive;
      const swell = ramp(0, .3, t);
      for (let i = 0; i < 23; i++) {
        const u = i / 11 - 1;
        const x = u * radius;
        const b = max(0, t - hash(i * 3.7) * .17);
        const speed = 180 + 451 * hash(i * 1.3);
        const rise = max(0, b * speed - 535 * b * b) * (1 - .66 * lull);
        const head = (1 - u * u) * (17 + 50 * swell) * alive + rise;
        const tip = x - 88 * b * exp(-b) + u * rise * .86;
        const tilt = Math.atan2(-head, tip - x);
        const spread = (12 + hash(i + 11) * 32) * (.36 + .64 * ramp(0, .13, b));
        // The plumes expand as they rise, curl outward, then collapse into
        // small rolling patches. Keep their outlines clear of the back sheet.
        ctx.beginPath();
        ctx.moveTo(x - spread * 1.6, 62);
        ctx.quadraticCurveTo(x - spread, -head * .68, tip - spread * .42, -head);
        ctx.quadraticCurveTo(tip, -head - 7, tip + spread * .42, -head);
        ctx.quadraticCurveTo(x + spread * .83, -head * .43, x + spread * 1.6, 62);
        ctx.fillStyle = i % 2 ? "#619bb5" : "#b5d5d4";
        ctx.fill();
        for (let j = 0; j < 5; j++) {
          const z = .2 * j;
          const px = mix(x, tip, z * z) + sin(i + j * 2 + t * 9) * 8;
          const py = 6 - head * z;
          tuft(ctx, px, py, spread * (.92 - .43 * z), tilt, i + j, .97);
        }
        finger(tip, -head, tilt - u * .64, spread * (1.1 + .6 * swell), spread, i);
      }
      ctx.restore();
    }

    function sprayAndWash(dt) {
      ctx.save();
      const beads = new Path2D();
      for (let i = spray.length - 1; i >= 0; i--) {
        const d = spray[i];
        d.age += dt;
        d.x += d.vx * dt;
        d.vy += (d.falling ? 830 : 1080) * scale * dt;
        d.y += d.vy * dt;
        if (d.age > d.life || d.y > line + 5 * scale) {
          if (dt && d.y > line && d.radius > 3.5 * scale) raft(d.x, d.vx * .44 / scale, 16);
          spray.splice(i, 1);
          continue;
        }
        const radius = d.radius * (1 - (d.age / d.life) ** 2);
        const angle = Math.atan2(d.vy, d.vx);
        beads.moveTo(d.x + radius * cos(angle), d.y + radius * sin(angle));
        beads.ellipse(d.x, d.y, radius, radius * .78, angle, 0, TAU);
      }
      ctx.strokeStyle = "#03223b9e";
      ctx.lineWidth = max(.9, 1.7 * scale);
      ctx.stroke(beads);
      ctx.fillStyle = white;
      ctx.fill(beads);
      for (let i = wash.length - 1; i >= 0; i--) {
        const f = wash[i];
        f.age += dt;
        const progress = f.age / f.life;
        if (progress >= 1) {
          wash.splice(i, 1);
          continue;
        }
        f.x += (f.vx * exp(-f.age * 1.12) - 48 * scale) * dt;
        const y = surface(front, f.x) + f.radius * (.34 * sin(f.seed + now * 2) + progress);
        ctx.globalAlpha = .83 * (1 - ramp(.4, 1, progress));
        tuft(ctx, f.x, y, f.radius * (.77 + progress * .75), .12 * sin(f.age * 4 + f.seed),
          Math.floor(f.seed * 4), .49 - .41 * progress);
      }
      ctx.restore();
    }

    // Clip the reflection to each swell so the crests break up the light.
    function shimmer(row, sky) {
      const d = row.depth;
      const spread = sky.radius * (.76 + 1.36 * d);
      const n = compact ? 10 : 16;
      const color = sky.sunUp ? "#ffbc61" : "#abd4ef";
      const tint = ctx.createLinearGradient(sky.x - spread, 0, sky.x + spread, 0);
      tint.addColorStop(0, color + "00");
      tint.addColorStop(.5, color);
      tint.addColorStop(1, color + "00");
      ctx.save();
      ctx.globalAlpha = sky.shine * (.105 + sky.day * .07 + sky.dusk * .32) * (1 - d);
      ctx.fillStyle = tint;
      ctx.fillRect(sky.x - spread, row.base - row.amp * 3, spread * 2, row.amp * 7);
      ctx.fillStyle = sky.sunUp ? "#ffe39c" : "#d0f0ff";
      for (let i = 0; i < n; i++) {
        const a = i * 4.7 + row.phase;
        const u = sin(a + clock * .91) * (.33 + .67 * hash(a));
        const x = sky.x + spread * u;
        const y = surface(row, x) + row.amp * (.17 + hash(a + 4) * .59);
        const glint = .24 + .76 * sin(clock * 2.4 + a) ** 2;
        ctx.globalAlpha = min(1, sky.shine * (.64 + sky.day * .26 + sky.dusk * .61) *
          (1 - d * .63) * (1 - abs(u)) * glint);
        const length = (.056 + glint * .33) * sky.radius;
        ctx.fillRect(x - length / 2, y, length, max(1.1, 2.8 * scale));
      }
      ctx.restore();
    }

    function draw(time, dt, drift, nudge, sky) {
      lull = sky.dusk;
      now = time;
      while (ripples.length && now - ripples[0].birth > 3.2) ripples.shift();
      power = nudge;
      offset = drift * 12 * scale;
      wind = 20 * drift;
      clock += dt * (1 + nudge * .68);
      advance(front);
      ctx.clearRect(0, 0, width, height);
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      for (const row of rows) {
        advance(row);
        paintRow(row, false, sky);
      }
      const newest = rollers[rollers.length - 1];
      if (newest.age >= newest.gap - 5.5) rollers.push(seedRoller(-5.5));
      // An incoming swell rises behind the one already falling.
      for (let i = rollers.length - 1; i >= 0; i--) {
        const r = rollers[i];
        r.age += dt * r.rate * (1 + .6 * nudge) * (1 - .18 * lull);
        if (r.age > 2.64) rollers.splice(i, 1);
        else breaker(r, dt);
      }
    }

    function foreground(dt) {
      paintRow(front, true);
      sprayAndWash(dt);
    }
    return { resize, draw, foreground, disturb, surface: x => surface(front, x),
      get horizon() { return horizon; } };
  };
})();
