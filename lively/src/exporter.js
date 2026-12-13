/* Export: Live Photo pairs, Android Motion Photos, MP4 (WebCodecs + mp4-muxer, frame-accurate, faster than real
   time), WebM fallback (MediaRecorder, real time), GIF (gifenc) and stills
   (key photo or long exposure) — all rendered by the same shader at full
   resolution from frame-accurate seeks. */

import { el, clamp, fmtTime, downloadBlob, formatBytes, nextFrame, choiceKeys } from './util.js?v=live-20261213';
import { Renderer, cropGeometry, outputSize, gradeParams } from './gl.js?v=live-20261213';
import { passInfo, mapFrame, tauFor } from './player.js?v=live-20261213';
import { renderMix } from './audio.js?v=live-20261213';
import { ICONS } from './icons.js?v=live-20261213';

const FPS = 30;

// Resolve the cover on the OUTPUT frame grid. A loop starts after its
// cross-fade, so early source times occur near the end of the pass.
export function photoWindow(edit, apple) {
  const { length, X, D } = passInfo(edit);
  const total = Math.max(1, Math.round(length * FPS));
  const rel = edit.keyTime - edit.trim.in;
  const t = X && rel < X / 2 ? (D - 2 * X + rel) / edit.speed : tauFor(edit, edit.keyTime);
  const key = clamp(Math.round(t * FPS), 0, total - 1);
  const count = apple ? Math.min(total, 3 * FPS) : total;
  const start = clamp(key - Math.floor(count / 2), 0, total - count);
  return { start, count, frame: key - start, shortened: total > count };
}

async function coverJpeg(pixels, width, height) {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(pixels.buffer), width, height), 0, 0);
  const blob = await new Promise(resolve => c.toBlob(resolve, 'image/jpeg', 0.95));
  if (!blob) throw new Error('Could not create a cover. Try a smaller size.');
  return new Uint8Array(await blob.arrayBuffer());
}

async function pickVideoCodec(width, height, bitrate) {
  if (typeof VideoEncoder === 'undefined') return null;
  const candidates = ['avc1.640028', 'avc1.4d0028', 'avc1.640034', 'avc1.640033', 'avc1.4d0034', 'avc1.42003e', 'avc1.42001f'];
  for (const codec of candidates) {
    const config = { codec, width, height, bitrate, framerate: FPS, latencyMode: 'realtime', avc: { format: 'avc' } };
    try {
      const { supported } = await VideoEncoder.isConfigSupported(config);
      if (supported) return config;
    } catch (_) { /* try next */ }
  }
  return null;
}

// Some engines report codec support but never complete a flush. Keep the
// dialog cancellable and restore its settings if the hardware stalls.
async function drain(encoder, job) {
  const deadline = performance.now() + 12000;
  let timer;
  const stalled = new Promise((_, reject) => {
    timer = setInterval(() => {
      if (job.cancelled) reject(new Error('cancelled'));
      else if (performance.now() > deadline) reject(new Error('The encoder stopped responding. Try a smaller size or Chrome.'));
    }, 120);
  });
  try { await Promise.race([encoder.flush(), stalled]); }
  finally { clearInterval(timer); }
}

async function pickAudioCodec(sampleRate) {
  if (typeof AudioEncoder === 'undefined') return null;
  for (const [codec, muxCodec] of [['mp4a.40.2', 'aac'], ['opus', 'opus']]) {
    const config = { codec, sampleRate, numberOfChannels: 2, bitrate: 160000 };
    try {
      const { supported } = await AudioEncoder.isConfigSupported(config);
      if (supported) return { config, muxCodec };
    } catch (_) { /* next */ }
  }
  return null;
}

export class Exporter {
  constructor(app) {
    this.app = app;
    this.canvas = document.createElement('canvas');
    this.renderer = null;
    this.buildDialog();
  }

  get format() { return this.edit?.effect === 'longexposure' ? 'photo' : (this.preferredFormat || 'live'); }
  set format(value) { this.preferredFormat = value; }
  get actionLabel() {
    if (this.edit?.effect === 'longexposure') return 'Export long exposure';
    return { live: 'Create Live Photo', motion: 'Create Motion Photo', video: 'Export video', gif: 'Export GIF', photo: 'Export photo' }[this.format];
  }
  get photoMode() { return this.format === 'live' || this.format === 'motion'; }
  get edit() { return this.app.store.edit; }
  get source() { return this.app.source; }

  ensureRenderer() {
    if (!this.renderer || this.renderer.lost) this.renderer = new Renderer(this.canvas, { preserve: true });
    return this.renderer;
  }

  /* --------------------------------------------------------------- dialog */

  buildDialog() {
    this.dialog = el('dialog', { class: 'export', 'aria-labelledby': 'export-title' });
    this.formats = el('div', { class: 'fmt-grid', role: 'radiogroup', 'aria-label': 'Export format' });
    const fmt = (id, title, sub) => {
      const b = el('button', { type: 'button', class: 'fmt', role: 'radio', 'data-format': id },
        el('span', { html: { live: ICONS.live, motion: ICONS.motion, video: ICONS.play, gif: ICONS.effectLoop, photo: ICONS.photo }[id] }), el('strong', {}, title), el('small', {}, sub));
      b.addEventListener('click', () => { this.format = id; this.syncDialog(); });
      this.formats.append(b);
      return b;
    };
    this.fmtLive = fmt('live', 'Live Photo', 'Apple · JPG + MOV');
    this.fmtMotion = fmt('motion', 'Motion Photo', 'Android · JPG');
    this.fmtVideo = fmt('video', 'Video', 'MP4 with sound');
    this.fmtGif = fmt('gif', 'GIF', 'Loops anywhere');
    this.fmtPhoto = fmt('photo', 'Photo', 'Key photo, JPEG');
    choiceKeys(this.formats, '.fmt');

    this.photoHint = el('p', { class: 'photo-hint' });
    this.coverInfo = el('span', { class: 'cover-info' });
    const change = el('button', { type: 'button', class: 'btn text small', onclick: () => {
      this.close();
      this.app.openPanel('live');
      this.app.seek(this.edit.keyTime);
      this.app.inspector.keySlider.focus();
    } }, 'Edit cover');
    this.photoOptions = el('div', { class: 'photo-options' },
      el('div', { class: 'cover-row' }, this.coverInfo, change), this.photoHint);
    this.sizeSelect = el('select', { class: 'field' });
    this.repeatSelect = el('select', { class: 'field' },
      el('option', { value: '1' }, 'Once'), el('option', { value: '3' }, '3 times'), el('option', { value: '5' }, '5 times'));
    this.audioToggle = el('input', { type: 'checkbox', checked: true });
    this.optRepeat = el('label', { class: 'opt' }, el('span', {}, 'Play'), this.repeatSelect);
    this.optAudio = el('label', { class: 'opt check' }, this.audioToggle, el('span', {}, 'Include sound'));
    this.summary = el('p', { class: 'exp-summary' });
    this.warn = el('p', { class: 'exp-warn', hidden: true });
    this.sizeSelect.addEventListener('change', () => this.syncDialog());
    this.repeatSelect.addEventListener('change', () => this.syncDialog());

    this.go = el('button', { type: 'button', class: 'btn primary' }, 'Export');
    this.go.addEventListener('click', () => this.run());
    const cancel = el('button', { type: 'button', class: 'btn ghost' }, 'Cancel');
    cancel.addEventListener('click', () => this.close());

    this.setup = el('div', { class: 'exp-setup' },
      this.formats, this.photoOptions,
      el('div', { class: 'opts' }, el('label', { class: 'opt' }, el('span', {}, 'Size'), this.sizeSelect), this.optRepeat, this.optAudio),
      this.summary, this.warn,
      el('div', { class: 'exp-actions' }, cancel, this.go));

    this.bar = el('div', { class: 'exp-bar' }, el('span'));
    this.stage = el('p', { class: 'exp-stage', role: 'status' });
    const stop = el('button', { type: 'button', class: 'btn ghost' }, 'Stop');
    stop.addEventListener('click', () => { this.cancelled = true; });
    this.progress = el('div', { class: 'exp-progress', hidden: true }, this.bar, this.stage, el('div', { class: 'exp-actions' }, stop));

    this.resultMedia = el('div', { class: 'exp-media' });
    this.instructions = el('p', { class: 'photo-hint' });
    this.resultInfo = el('p', { class: 'exp-summary' });
    this.download = el('button', { type: 'button', class: 'btn primary', html: `${ICONS.export}<span>Download</span>` });
    this.shareBtn = el('button', { type: 'button', class: 'btn ghost', html: `${ICONS.share}<span>Share</span>`, hidden: true });
    const again = el('button', { type: 'button', class: 'btn text' }, 'Export something else');
    again.addEventListener('click', () => this.showSetup());
    const done = el('button', { type: 'button', class: 'btn ghost' }, 'Done');
    done.addEventListener('click', () => this.close());
    this.download.addEventListener('click', () => this.result && downloadBlob(this.result.blob, this.result.name));
    this.shareBtn.addEventListener('click', async () => {
      try {
        const file = new File([this.result.blob], this.result.name, { type: this.result.blob.type });
        await navigator.share({ files: [file], title: 'Made with Lively' });
      } catch (_) { /* dismissed */ }
    });
    this.resultView = el('div', { class: 'exp-result', hidden: true },
      this.resultMedia, this.resultInfo, this.instructions,
      el('div', { class: 'exp-actions' }, again, done, this.shareBtn, this.download));

    this.dialog.append(
      el('div', { class: 'exp-head' }, el('h2', { id: 'export-title' }, 'Export'),
        el('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Close', html: ICONS.close, onclick: () => this.close() })),
      this.setup, this.progress, this.resultView);
    this.dialog.addEventListener('cancel', (e) => { if (this.running) e.preventDefault(); });
    this.dialog.addEventListener('close', () => {
      this.clearResult();
      if (this.source) this.app.inspector.syncLive();
    });
    document.body.append(this.dialog);
  }

  open() {
    if (!this.source || this.dialog.open) return;
    if (this.app.recorder) { this.app.toast('Finish recording your voiceover first.'); return; }
    this.app.pause();
    this.showSetup();
    this.dialog.showModal();
  }

  close() {
    if (this.running) { this.cancelled = true; return; }
    this.dialog.close();
    this.clearResult();
  }

  clearResult() {
    const video = this.resultMedia.querySelector('video');
    if (video) {
      video.pause();
      video.removeAttribute('poster');
      video.removeAttribute('src');
      video.load();
    }
    this.resultMedia.replaceChildren();
    for (const url of [this.result?.url, this.result?.posterUrl]) {
      if (url) URL.revokeObjectURL(url);
    }
    this.result = null;
  }

  showSetup() {
    this.clearResult();
    this.setup.hidden = false;
    this.progress.hidden = true;
    this.resultView.hidden = true;
    this.syncDialog();
  }

  geometry() {
    return cropGeometry(this.source.width, this.source.height, this.edit.crop);
  }

  syncDialog() {
    const edit = this.edit;
    const still = edit.effect === 'longexposure';
    [this.fmtLive, this.fmtMotion, this.fmtVideo, this.fmtGif, this.fmtPhoto].forEach((b) => {
      const on = b.dataset.format === this.format;
      b.tabIndex = on ? 0 : -1;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-checked', String(on));
    });
    this.fmtLive.disabled = still;
    this.fmtMotion.disabled = still;
    this.fmtVideo.disabled = still;
    this.fmtGif.disabled = still;
    this.fmtPhoto.querySelector('small').textContent = still ? 'Long exposure, JPEG' : 'Key photo, JPEG';

    const g = this.geometry();
    const full = Math.max(g.maxW, g.maxH);
    const maxSize = this.photoMode ? Math.min(full, 1920) : full;
    const sizes = this.format === 'gif'
      ? [480, 360, 640].filter((s) => s <= full || s === 480)
      : [maxSize, 2160, 1920, 1280, 720].filter((s, i, arr) => s <= maxSize && arr.indexOf(s) === i);
    const prev = Number(this.sizeSelect.value);
    this.sizeSelect.replaceChildren(...sizes.map((s) => {
      const o = outputSize(g, s);
      const label = s === full && this.format !== 'gif' ? `Original · ${o.width}×${o.height}` : `${o.width}×${o.height}`;
      return el('option', { value: s }, label);
    }));
    if (sizes.includes(prev)) this.sizeSelect.value = String(prev);
    else if (this.format === 'video' && sizes.includes(1920)) this.sizeSelect.value = '1920';

    const loops = edit.effect === 'loop' || edit.effect === 'bounce';
    this.optRepeat.hidden = !(this.format === 'video' && loops);
    const hasAudio = (edit.effect === 'live' && this.app.audio.originalBuffer && !edit.audio.original.muted) || (edit.audio.track && this.app.audio.trackBuffer);
    this.optAudio.hidden = (!this.photoMode && this.format !== 'video') || !hasAudio;
    this.photoOptions.hidden = !this.photoMode;

    const P = passInfo(edit).length;
    const repeats = this.optRepeat.hidden ? 1 : Number(this.repeatSelect.value);
    const o = outputSize(g, Number(this.sizeSelect.value));
    let text = '';
    if (this.format === 'video') text = `${o.width}×${o.height} · ${fmtTime(P * repeats)} · 30 fps`;
    if (this.format === 'gif') text = `${o.width}×${o.height} · ${fmtTime(P)} loop · 15 fps`;
    if (this.format === 'photo') text = `${o.width}×${o.height} JPEG`;
    if (this.photoMode) {
      const apple = this.format === 'live';
      const { start, count, frame, shortened } = photoWindow(edit, apple);
      this.coverInfo.textContent = `Cover at ${(frame / FPS).toFixed(2)} s · ${(count / FPS).toFixed(2)} s clip`;
      const range = shortened ? `Uses ${(start / FPS).toFixed(2)}–${((start + count) / FPS).toFixed(2)} s of the edited video. ` : '';
      this.photoHint.textContent = range + (apple
        ? 'Unzip the pair and import both files together in Photos on Mac. The browser can’t save directly to the iPhone library.'
        : 'One JPEG with an embedded video. Open it in a gallery that supports Motion Photos, or drop it back into Lively.');
      text = `${o.width}×${o.height} · 30 fps · ${apple ? 'JPG + MOV in a ZIP' : 'JPEG + embedded MP4'}`;
    }
    this.summary.textContent = text;
    const webcodecs = typeof VideoEncoder !== 'undefined';
    const recorder = typeof MediaRecorder !== 'undefined' && HTMLCanvasElement.prototype.captureStream;
    this.warn.hidden = !(this.format === 'video' && !webcodecs);
    this.warn.textContent = recorder
      ? 'This browser can’t encode MP4 directly, so Lively will record a WebM in real time instead.'
      : 'This browser can’t encode video. Try Chrome, Edge, Safari 17+ or Firefox 130+.';
    this.go.disabled = this.format === 'video' && !webcodecs && !recorder;
    this.fmtVideo.querySelector('small').textContent = webcodecs ? 'MP4 with sound' : 'WebM with sound';
    if (this.photoMode) {
      this.warn.hidden = webcodecs;
      this.warn.textContent = 'Live and Motion Photos need H.264 encoding. Try a recent Chrome or Safari on HTTPS, or choose GIF or Photo.';
      this.go.disabled = !webcodecs;
    }
    this.go.textContent = this.actionLabel;
  }

  setProgress(p, label) {
    this.bar.firstChild.style.width = `${Math.round(clamp(p, 0, 1) * 100)}%`;
    if (label) this.stage.textContent = label;
  }

  /* ------------------------------------------------------------------ run */

  async run() {
    if (this.running || this.go.disabled) return;
    this.setup.hidden = true;
    this.progress.hidden = false;
    this.running = true;
    this.cancelled = false;
    this.setProgress(0, 'Starting…');
    let result = null;
    try {
      const size = Number(this.sizeSelect.value);
      if (this.app.audioDecoding && (this.photoMode || this.format === 'video')) {
        this.setProgress(0, 'Reading audio…');
        await this.app.audioReady;
        if (this.cancelled) throw new Error('cancelled');
      }
      if (this.format === 'photo') result = await this.exportPhoto(size);
      else if (this.format === 'gif') result = await this.exportGif(size);
      else if (typeof VideoEncoder !== 'undefined') result = await this.exportMp4(size);
      else result = await this.exportRecorder(size);
    } catch (error) {
      this.running = false;
      if (this.cancelled) { this.showSetup(); return; }
      console.error(error);
      this.showSetup();
      this.warn.hidden = false;
      this.warn.textContent = `Export failed. ${error.message || error}`;
      return;
    } finally {
      this.endFrameCache();
    }
    this.running = false;
    if (!result || this.cancelled) { this.showSetup(); return; }
    this.showResult(result);
  }

  showResult(result) {
    this.clearResult();
    this.result = result;
    result.url = URL.createObjectURL(result.preview || result.blob);
    this.instructions.hidden = !result.poster;
    this.instructions.textContent = result.kind === 'live'
      ? 'Unzip the download. In Photos on Mac, import the JPG and MOV together. Keep their names matched. With iCloud Photos, the Live Photo can then sync to your iPhone.'
      : 'Keep the original JPEG file. Apps that resize or recompress images may remove its video.';
    this.progress.hidden = true;
    this.resultView.hidden = false;
    let media;
    if (result.poster) {
      result.posterUrl = URL.createObjectURL(result.poster);
      media = el('video', { src: result.url, controls: true, poster: result.posterUrl, playsinline: true, preload: 'metadata' });
      media.addEventListener('ended', () => media.load());
    } else if (result.kind === 'video') media = el('video', { src: result.url, controls: true, loop: true, autoplay: true, muted: true, playsinline: true });
    else media = el('img', { src: result.url, alt: 'Exported result' });
    this.resultMedia.replaceChildren(media);
    this.resultInfo.textContent = `${result.name} · ${result.width}×${result.height} · ${formatBytes(result.blob.size)}`;
    this.download.querySelector('span').textContent = result.kind === 'live' ? 'Download ZIP' : 'Download';
    const canShare = !!navigator.canShare?.({ files: [new File([result.blob], result.name, { type: result.blob.type })] });
    this.shareBtn.hidden = !canShare;
    downloadBlob(result.blob, result.name);
  }

  baseName() {
    const safe = (this.source.name || 'Lively').replace(/ – Lively$/u, '').replace(/[^\p{L}\p{N}_\- ]+/gu, '').trim().slice(0, 48) || 'Lively';
    return `${safe} – Lively`;
  }

  /* ----------------------------------------------------------- frame feed */

  /* Source frames for export. Video frames the effect will show again
     (Bounce runs backwards over the same frames) are kept as compact JPEGs,
     so every source frame is decoded once, in forward order. */
  beginFrameCache(keep) {
    this.frameCache = new Map();
    this.keepFrames = keep;
    if (keep && !this.jpegCanvas) this.jpegCanvas = document.createElement('canvas');
  }

  endFrameCache() {
    this.frameCache = null;
  }

  async sourceFrame(t) {
    const source = this.source;
    if (source.kind === 'sample') return { drawable: await source.frameAt(t) };
    const key = Math.round(t * source.fps);
    const hit = this.frameCache?.get(key);
    if (hit) {
      const bitmap = await createImageBitmap(hit);
      return { drawable: bitmap, dispose: () => bitmap.close() };
    }
    const drawable = await source.frameAt(key / source.fps);
    if (this.keepFrames && this.frameCache) {
      const c = this.jpegCanvas;
      const scale = Math.min(1, 2160 / Math.max(source.width, source.height));
      c.width = Math.round(source.width * scale);
      c.height = Math.round(source.height * scale);
      c.getContext('2d').drawImage(drawable, 0, 0, c.width, c.height);
      const blob = await new Promise((resolve) => c.toBlob(resolve, 'image/jpeg', 0.94));
      if (blob) this.frameCache.set(key, blob);
    }
    return { drawable };
  }

  /** Draw the output frame for pass time tau into the export canvas. */
  async renderAt(tau, outW, outH, seed, flipOut = false) {
    const edit = this.edit;
    const source = this.source;
    const renderer = this.ensureRenderer();
    const frame = mapFrame(edit, tau);
    const first = await this.sourceFrame(frame.a);
    if (frame.b != null && frame.mix > 0.001) {
      const copy = await createImageBitmap(first.drawable);
      first.dispose?.();
      const second = await this.sourceFrame(frame.b);
      renderer.setSource(copy, source.width, source.height);
      renderer.setSecond(second.drawable);
      copy.close?.();
      second.dispose?.();
    } else {
      renderer.setSource(first.drawable, source.width, source.height);
      first.dispose?.();
    }
    renderer.resize(outW, outH);
    renderer.render(gradeParams(edit, this.app.inspector.custom), {
      crop: edit.crop, mix2: frame.b != null ? frame.mix : 0, seed, flipOut,
    });
  }

  frameTimes(repeats) {
    const P = passInfo(this.edit).length;
    const perPass = Math.max(1, Math.round(P * FPS));
    const times = [];
    for (let r = 0; r < repeats; r += 1) for (let i = 0; i < perPass; i += 1) times.push(i / FPS);
    return { times, perPass, P };
  }

  async mixAudio(repeats) {
    const edit = this.edit;
    const { P } = this.frameTimes(1);
    const audio = this.app.audio;
    const includeOriginal = edit.effect === 'live' && !!audio.originalBuffer && !edit.audio.original.muted;
    const hasTrack = !!(edit.audio.track && audio.trackBuffer);
    if (!this.audioToggle.checked || (!includeOriginal && !hasTrack)) return null;
    return renderMix(edit, {
      original: audio.originalBuffer, track: audio.trackBuffer,
      passes: repeats, passLength: P, sourceStart: edit.trim.in, rate: edit.speed,
      includeOriginal, sampleRate: 48000,
    });
  }

  /* ------------------------------------------------------------------ mp4 */

  async exportMp4(size) {
    const { Muxer, ArrayBufferTarget } = await import('../vendor/mp4-muxer.mjs');
    const edit = this.edit;
    const g = this.geometry();
    const { width, height } = outputSize(g, size);
    const repeats = this.optRepeat.hidden ? 1 : Number(this.repeatSelect.value);
    const { times: passTimes, perPass } = this.frameTimes(1);
    const clipWindow = this.photoMode ? photoWindow(edit, this.format === 'live') : null;
    const times = clipWindow ? passTimes.slice(clipWindow.start, clipWindow.start + clipWindow.count) : passTimes;
    let jpeg = null;
    const bitrate = Math.round(clamp(width * height * FPS * 0.11, 2e6, 24e6));
    const videoConfig = await pickVideoCodec(width, height, bitrate);
    if (!videoConfig) throw new Error('H.264 isn’t available at this size. Try a smaller size or another browser.');

    this.setProgress(0.01, 'Mixing sound…');
    const mix = await this.mixAudio(repeats);
    const audioCodec = mix ? await pickAudioCodec(mix.sampleRate) : null;

    if (clipWindow && mix && audioCodec?.muxCodec !== 'aac') {
      throw new Error('This browser can’t encode AAC. Uncheck Include sound or use Safari or Chrome on Mac.');
    }
    const target = new ArrayBufferTarget();
    const muxer = new Muxer({
      target,
      video: { codec: 'avc', width, height, frameRate: FPS },
      audio: audioCodec ? { codec: audioCodec.muxCodec, numberOfChannels: 2, sampleRate: mix.sampleRate } : undefined,
      fastStart: clipWindow ? false : 'in-memory',
      firstTimestampBehavior: 'offset',
    });

    let failure = null;
    const chunks = [];
    let frameCount = 0;
    const encoder = new VideoEncoder({
      output: (chunk, meta) => {
        try {
          muxer.addVideoChunk(chunk, meta);
          frameCount++;
          if (repeats > 1) chunks.push(chunk);
        } catch (e) { failure = e; }
      },
      error: (e) => { failure = e; },
    });
    this.beginFrameCache(edit.effect === 'bounce');
    const frameShare = audioCodec ? 0.8 : 0.9;
    try {
      encoder.configure(videoConfig);
      for (let i = 0; i < times.length; i += 1) {
        if (this.cancelled) throw new Error('cancelled');
        if (failure) throw failure;
        await this.renderAt(times[i], width, height, i + 1, true);
        // One top-down readback supplies both H.264 and its exact key photo.
        const pixels = this.renderer.readPixels();
        if (clipWindow && i === clipWindow.frame) jpeg = await coverJpeg(pixels, width, height);
        const frame = new VideoFrame(pixels, {
          format: 'RGBA', codedWidth: width, codedHeight: height,
          timestamp: Math.round((i * 1e6) / FPS), duration: Math.round(1e6 / FPS),
        });
        try { encoder.encode(frame, { keyFrame: i === 0 || i % (FPS * 2) === 0 }); }
        finally { frame.close(); }
        // Limit pending frames on busy devices. In WebKit, quality mode
        // can wait for more frames than the hardware queue can accept.
        if (encoder.encodeQueueSize > 3) await drain(encoder, this);
        if (i % 3 === 0) {
          this.setProgress(0.05 + (i / times.length) * frameShare, `Rendering frame ${i + 1} of ${times.length}`);
          await new Promise(resolve => setTimeout(resolve, 0));
        }
      }
      await drain(encoder, this);
      if (failure) throw failure;
      if (frameCount !== times.length) throw new Error('Some frames were lost. Try a smaller size.');
    } finally {
      if (encoder.state !== 'closed') encoder.close();
      this.endFrameCache();
    }

    // every pass is identical: re-mux the first pass at later timestamps
    const passUs = Math.round((perPass * 1e6) / FPS);
    for (let r = 1; r < repeats; r += 1) {
      for (const chunk of chunks) muxer.addVideoChunk(chunk, undefined, chunk.timestamp + r * passUs);
    }

    if (audioCodec && mix) {
      this.setProgress(0.9, 'Encoding sound…');
      await this.encodeAudio(mix, audioCodec.config, muxer, clipWindow);
    }
    muxer.finalize();
    this.setProgress(1, 'Done');
    if (clipWindow) {
      const { makeLivePhoto, makeMotionPhoto } = await import('./live-photo.js?v=live-20261213');
      const packagePhoto = this.format === 'live' ? makeLivePhoto : makeMotionPhoto;
      if (this.cancelled) throw new Error('cancelled');
      const output = packagePhoto({ jpeg, buffer: target.buffer, width, height, frame: clipWindow.frame, count: clipWindow.count,
        fps: FPS, name: this.baseName() });
      return { ...output, kind: this.format, width, height };
    }
    const blob = new Blob([target.buffer], { type: 'video/mp4' });
    return { kind: 'video', blob, name: `${this.baseName()}.mp4`, width, height };
  }

  async encodeAudio(buffer, config, muxer, clipWindow) {
    let failure = null;
    const encoder = new AudioEncoder({
      output: (chunk, meta) => {
        // WebKit may pass a full ES descriptor instead of AudioSpecificConfig.
        // The muxer builds the correct AAC-LC config from rate and channels.
        try { muxer.addAudioChunk(chunk, config.codec === 'mp4a.40.2' ? undefined : meta); }
        catch (e) { failure = e; }
      },
      error: (e) => { failure = e; },
    });
    const block = 1024;
    const start = clipWindow ? Math.round(clipWindow.start * buffer.sampleRate / FPS) : 0;
    const end = clipWindow ? start + Math.round(clipWindow.count * buffer.sampleRate / FPS) : buffer.length;
    const left = buffer.getChannelData(0).subarray(start, end);
    const right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1).subarray(start, end) : left;
    try {
      encoder.configure(config);
      for (let offset = 0; offset < left.length; offset += block) {
        if (this.cancelled) throw new Error('cancelled');
        const n = Math.min(block, left.length - offset);
        const data = new Float32Array(n * 2);
        data.set(left.subarray(offset, offset + n), 0);
        data.set(right.subarray(offset, offset + n), n);
        const audioData = new AudioData({
          format: 'f32-planar', sampleRate: buffer.sampleRate, numberOfFrames: n, numberOfChannels: 2,
          timestamp: Math.round((offset / buffer.sampleRate) * 1e6), data,
        });
        try { encoder.encode(audioData); } finally { audioData.close(); }
        if (failure) throw failure;
      }
      await drain(encoder, this);
      if (failure) throw failure;
    } finally {
      if (encoder.state !== 'closed') encoder.close();
    }
  }

  /* -------------------------------------------------------- webm fallback */

  async exportRecorder(size) {
    const g = this.geometry();
    const { width, height } = outputSize(g, Math.min(size, 1920));
    const repeats = this.optRepeat.hidden ? 1 : Number(this.repeatSelect.value);
    const { times } = this.frameTimes(repeats);
    const mix = await this.mixAudio(repeats);
    const display = document.createElement('canvas');
    display.width = width;
    display.height = height;
    const dctx = display.getContext('2d');
    const stream = display.captureStream(FPS);
    let ctx = null;
    if (mix) {
      ctx = new AudioContext();
      const dest = ctx.createMediaStreamDestination();
      const src = ctx.createBufferSource();
      src.buffer = mix;
      src.connect(dest);
      dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
      this.pendingAudio = src;
    }
    const type = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'].find((m) => MediaRecorder.isTypeSupported(m)) || '';
    const recorder = new MediaRecorder(stream, { mimeType: type || undefined, videoBitsPerSecond: 8e6 });
    const chunks = [];
    recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    const stopped = new Promise((r) => { recorder.onstop = r; });
    // pre-render frames to bitmaps so playback into the recorder is smooth
    const frames = [];
    this.beginFrameCache(this.edit.effect === 'bounce');
    for (let i = 0; i < times.length; i += 1) {
      if (this.cancelled) throw new Error('cancelled');
      await this.renderAt(times[i], width, height, i + 1);
      frames.push(await createImageBitmap(this.canvas));
      this.setProgress((i / times.length) * 0.6, `Rendering frame ${i + 1} of ${times.length}`);
    }
    this.endFrameCache();
    recorder.start(250);
    if (this.pendingAudio) this.pendingAudio.start();
    const start = performance.now();
    for (let i = 0; i < frames.length; i += 1) {
      if (this.cancelled) break;
      const due = start + (i * 1000) / FPS;
      while (performance.now() < due) await nextFrame();
      dctx.drawImage(frames[i], 0, 0);
      this.setProgress(0.6 + (i / frames.length) * 0.4, 'Recording in real time…');
    }
    await new Promise((r) => setTimeout(r, 120));
    recorder.stop();
    await stopped;
    frames.forEach((f) => f.close());
    ctx?.close();
    this.pendingAudio = null;
    if (this.cancelled) throw new Error('cancelled');
    const blobType = recorder.mimeType || 'video/webm';
    const ext = blobType.includes('mp4') ? 'mp4' : 'webm';
    return { kind: 'video', blob: new Blob(chunks, { type: blobType }), name: `${this.baseName()}.${ext}`, width, height };
  }

  /* ------------------------------------------------------------------ gif */

  async exportGif(size) {
    const { GIFEncoder, quantize, applyPalette } = await import('../vendor/gifenc.esm.js');
    const g = this.geometry();
    const { width, height } = outputSize(g, size);
    const gifFps = 15;
    const P = passInfo(this.edit).length;
    const count = Math.max(2, Math.round(P * gifFps));
    const gif = GIFEncoder();
    const scratch = document.createElement('canvas');
    scratch.width = width;
    scratch.height = height;
    const sctx = scratch.getContext('2d', { willReadFrequently: true });
    this.beginFrameCache(this.edit.effect === 'bounce');
    for (let i = 0; i < count; i += 1) {
      if (this.cancelled) throw new Error('cancelled');
      await this.renderAt(i / gifFps, width, height, 0);
      sctx.drawImage(this.canvas, 0, 0);
      const { data } = sctx.getImageData(0, 0, width, height);
      const palette = quantize(data, 256, { format: 'rgb565' });
      const index = applyPalette(data, palette, 'rgb565');
      // GIF measures time in centiseconds. Round the running timestamp
      // so a three-second loop stays three seconds after quantization.
      const delay = 10 * (Math.round((i + 1) * P * 100 / count) - Math.round(i * P * 100 / count));
      gif.writeFrame(index, width, height, { palette, delay, repeat: 0 });
      this.setProgress(i / count, `Encoding GIF frame ${i + 1} of ${count}`);
      if (i % 2) await nextFrame();
    }
    this.endFrameCache();
    gif.finish();
    const blob = new Blob([gif.bytes()], { type: 'image/gif' });
    return { kind: 'image', blob, name: `${this.baseName()}.gif`, width, height };
  }

  /* ---------------------------------------------------------------- photo */

  async exportPhoto(size) {
    const edit = this.edit;
    const source = this.source;
    const g = this.geometry();
    const { width, height } = outputSize(g, size);
    const renderer = this.ensureRenderer();
    const params = gradeParams(edit, this.app.inspector.custom);
    if (edit.effect === 'longexposure') {
      const count = Math.max(2, Math.round((edit.trim.out - edit.trim.in) * 24));
      const scale = Math.min(1, 2400 / Math.max(source.width, source.height));
      const aw = Math.round(source.width * scale);
      const ah = Math.round(source.height * scale);
      renderer.beginAccumulate(aw, ah);
      for (let i = 0; i < count; i += 1) {
        if (this.cancelled) throw new Error('cancelled');
        const t = edit.trim.in + (i / (count - 1)) * (edit.trim.out - edit.trim.in);
        renderer.accumulate(await source.frameAt(t));
        this.setProgress(i / count, `Blending frame ${i + 1} of ${count}`);
      }
      renderer.useAccumulated();
      renderer.resize(width, height);
      renderer.render(params, { crop: edit.crop });
      renderer.endAccumulate(true);
    } else {
      this.setProgress(0.3, 'Rendering key photo…');
      renderer.setSource(await source.frameAt(edit.keyTime), source.width, source.height);
      renderer.resize(width, height);
      renderer.render(params, { crop: edit.crop });
    }
    const blob = await new Promise((resolve) => this.canvas.toBlob(resolve, 'image/jpeg', 0.93));
    this.setProgress(1, 'Done');
    const suffix = edit.effect === 'longexposure' ? 'long exposure' : 'key photo';
    return { kind: 'image', blob, name: `${this.baseName()} ${suffix}.jpg`, width, height };
  }
}
