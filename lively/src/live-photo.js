/* Assemble the two photo formats from the editor's own JPEG and H.264
   output. No user-supplied MOV is ever patched. All atom sizes and offsets
   here are 32-bit, as these are short WebCodecs exports. */

const utf8 = new TextEncoder();
const text = s => utf8.encode(s);
const u16 = n => Uint8Array.of(n >>> 8, n);
const u32 = n => Uint8Array.of(n >>> 24, n >>> 16, n >>> 8, n);
const zeros = n => new Uint8Array(n);

function join(...parts) {
  const bytes = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return bytes;
}

function atom(type, ...parts) {
  const size = 8 + parts.reduce((n, p) => n + p.length, 0);
  return join(u32(size), typeof type === 'string' ? text(type) : u32(type), ...parts);
}
const full = (type, ...parts) => atom(type, u32(0), ...parts);

// Keep the optional JFIF header first. The JPEG is a fresh canvas encoding.
function withApp1(jpeg, payload) {
  if (jpeg[0] !== 255 || jpeg[1] !== 216) throw new Error('Could not render a JPEG cover.');
  const start = jpeg[3] === 224 ? 4 + jpeg[4] * 256 + jpeg[5] : 2;
  return join(jpeg.subarray(0, start), u16(0xffe1), u16(payload.length + 2), payload, jpeg.subarray(start));
}

function appleExif(id, width, height) {
  // Big-endian TIFF. Offsets in the MakerNote are relative to the beginning
  // of "Apple iOS", while the two EXIF directories address the TIFF header.
  const entry = (tag, type, count, value) => join(u16(tag), u16(type), u32(count), u32(value));
  const maker = join(text('Apple iOS\0'), u16(1), text('MM'), u16(1),
    entry(17, 2, id.length + 1, 32), u32(0), text(id), Uint8Array.of(0));
  return join(text('Exif\0\0MM'), u16(42), u32(8),
    u16(1), entry(0x8769, 4, 1, 26), u32(0),
    u16(3), entry(0x927c, 7, maker.length, 68),
    entry(0xa002, 4, 1, width), entry(0xa003, 4, 1, height), u32(0), maker, Uint8Array.of(0));
}

function movieId(id) {
  return atom('meta',
    full('hdlr', u32(0), text('mdta'), zeros(14)),
    full('keys', u32(1), atom('mdta', text('com.apple.quicktime.content.identifier'))),
    atom('ilst', atom(1, atom('data', u32(1), u32(0), text(id)))));
}

function timedTrack(id, scale, frame, fps, offset, sampleSize) {
  // A single signed byte in a boxed metadata sample. An empty edit places
  // the sample at the cover frame in movie time, including a cover at 0.
  const start = Math.round(frame * scale / fps);
  const end = Math.round((frame + 1) * scale / fps);
  const unit = u32(65536);
  const header = atom('tkhd', u32(15), zeros(8), u32(id), u32(0), u32(end), zeros(16),
    unit, zeros(12), unit, zeros(12), u32(0x40000000), zeros(8));
  const edits = atom('edts', full('elst', u32(start ? 2 : 1),
    start ? join(u32(start), u32(-1), unit) : zeros(0), u32(end - start), u32(0), unit));
  const handler = (type, name, flags) => full('hdlr', text(type), text('appl'), u32(flags),
    u32(0), Uint8Array.of(name.length), text(name));
  const key = atom(1, atom('keyd', text('mdtacom.apple.quicktime.still-image-time')),
    full('dtyp', u32(65))); // kCMMetadataBaseDataType_SInt8
  const entry = atom('mebx', zeros(6), u16(1), atom('keys', key));
  const table = atom('stbl',
    full('stsd', u32(1), entry), full('stts', u32(1), u32(1), u32(1)),
    full('stsc', u32(1), u32(1), u32(1), u32(1)),
    full('stsz', u32(sampleSize), u32(1)), full('stco', u32(1), u32(offset)));
  const info = atom('minf',
    atom('gmhd', full('gmin', u16(64), u16(32768), u16(32768), u16(32768), u32(0))),
    handler('dhlralis', 'Core Media Data Handler', 0),
    atom('dinf', full('dref', u32(1), atom('alis', u32(1)))), table);
  return atom('trak', header, edits, atom('mdia',
    full('mdhd', zeros(8), u32(fps), u32(1), u16(0x55c4), u16(0)),
    handler('mhlrmeta', 'Core Media Metadata', 1), info));
}

// The MP4 muxer writes a version 0 audio entry. In a QuickTime movie
// AVFoundation needs the version 1 packet fields and the 'wave' extension.
// Reuse the original channel count, sample rate and AAC configuration.
function quickTimeAudio(entry) {
  const wave = atom('wave', atom('frma', text('mp4a')), atom('mp4a', u32(0)),
    entry.subarray(36), atom(0));
  return atom('mp4a', entry.subarray(8, 16), u16(1), zeros(6),
    entry.subarray(24, 28), u16(-2), u16(0), entry.subarray(32, 36),
    u32(1024), u32(0), u32(0), u32(2), wave);
}

function motionMovie(buffer, id, frame, fps, count) {
  // With fastStart:false the local muxer writes ftyp, mdat, moov. Grow
  // mdat at the end, so every existing audio/video chunk offset stays valid.
  const input = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const size = pos => view.getUint32(pos);
  const check = (pos, type) => {
    if (pos + 8 > input.length || size(pos) < 8 || pos + size(pos) > input.length ||
        String.fromCharCode(...input.subarray(pos + 4, pos + 8)) !== type) {
      throw new Error('Unexpected video layout. Please reopen Lively.');
    }
  };
  check(0, 'ftyp');
  const data = size(0);
  check(data, 'mdat');
  const movie = data + size(data);
  check(movie, 'moov');
  const header = movie + 8;
  check(header, 'mvhd');
  const scale = size(header + (input[header + 8] ? 28 : 20));
  // AAC packets include priming and tail padding. Limit playback to the
  // video duration using an edit list, without removing any encoded packets.
  // QuickTime assumes 2112 priming samples unless otherwise specified.
  const video = header + size(header);
  check(video, 'trak');
  const sound = video + size(video);
  const audio = [];
  if (sound < input.length) {
    check(sound, 'trak');
    const tkhd = sound + 8;
    check(tkhd, 'tkhd');
    const mdia = tkhd + size(tkhd);
    check(mdia, 'mdia');
    const mdhd = mdia + 8;
    check(mdhd, 'mdhd');
    const duration = Math.round(count * scale / fps);
    const extra = size(mdhd + 24) - Math.round(count * size(mdhd + 20) / fps);
    audio.push(input.subarray(sound, mdia));
    if (extra > 0 && !input[header + 8] && !input[tkhd + 8] && !input[mdhd + 8]) {
      const audioEdit = atom('edts', full('elst', u32(1), u32(duration), u32(Math.min(2112, extra)), u32(65536)));
      view.setUint32(header + 24, duration);
      view.setUint32(tkhd + 28, duration);
      view.setUint32(sound, size(sound) + audioEdit.length);
      view.setUint32(movie, size(movie) + audioEdit.length);
      audio.push(audioEdit);
    }
    if (id) {
      const after = (offset, type) => {
        check(offset, type);
        return offset + size(offset);
      };
      const minf = after(mdhd + size(mdhd), 'hdlr');
      check(minf, 'minf');
      const stbl = after(after(minf + 8, 'smhd'), 'dinf');
      check(stbl, 'stbl');
      const stsd = stbl + 8;
      check(stsd, 'stsd');
      const entry = stsd + 16;
      const end = after(entry, 'mp4a');
      check(entry + 36, 'esds');
      const qt = quickTimeAudio(input.subarray(entry, end));
      const delta = qt.length - size(entry);
      for (const parent of [stsd, stbl, minf, mdia, sound, movie]) {
        view.setUint32(parent, size(parent) + delta);
      }
      audio.push(input.subarray(mdia, entry), qt, input.subarray(end));
    } else audio.push(input.subarray(mdia));
  }
  if (!id) return [input.subarray(0, sound), ...audio];
  const next = header + size(header) - 4;
  const trackId = size(next);
  const marker = atom(1, Uint8Array.of(255));
  const track = timedTrack(trackId, scale, frame, fps, movie, marker.length);
  const meta = movieId(id);
  input.set(text('qt  '), 8);
  input.set(text('qt  '), 16);
  view.setUint32(next, trackId + 1);
  view.setUint32(data, size(data) + marker.length);
  view.setUint32(movie, size(movie) + track.length + meta.length);
  return [input.subarray(0, movie), marker, input.subarray(movie, sound), ...audio, track, meta];
}

// ZIP "store" avoids re-compressing two already compressed files. Both
// members have the same UTF-8 basename and a standard CRC-32.
function zipPair(files) {
  const le16 = n => u16(n).reverse();
  const le32 = n => u32(n).reverse();
  const crcTable = Uint32Array.from({ length: 256 }, (_, k) => {
    let n = k;
    for (let i = 0; i < 8; i++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0);
    return n;
  });
  const local = [], directory = [];
  const now = new Date();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  let offset = 0;
  for (const [name, bytes] of files) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) crc = crcTable[(crc ^ bytes[i]) & 255] ^ (crc >>> 8);
    const filename = text(name);
    const common = join(le16(20), le16(0x800), le16(0), le16(time), le16(date), le32(~crc),
      le32(bytes.length), le32(bytes.length), le16(filename.length), le16(0));
    const fileHeader = join(le32(0x04034b50), common, filename);
    local.push(fileHeader, bytes);
    directory.push(join(le32(0x02014b50), le16(20), common, zeros(10), le32(offset), filename));
    offset += fileHeader.length + bytes.length;
  }
  const central = join(...directory);
  const end = join(le32(0x06054b50), zeros(4), le16(files.length), le16(files.length),
    le32(central.length), le32(offset), le16(0));
  return new Blob([...local, central, end], { type: 'application/zip' });
}

export function makeLivePhoto({ jpeg, buffer, width, height, frame, fps, count, name }) {
  const id = crypto.randomUUID().toUpperCase();
  const still = withApp1(jpeg, appleExif(id, width, height));
  const movie = join(...motionMovie(buffer, id, frame, fps, count));
  const files = [[name + '.JPG', still], [name + '.MOV', movie]];
  return {
    blob: zipPair(files), name: name + '.zip',
    poster: new Blob([still], { type: 'image/jpeg' }),
    preview: new Blob([movie], { type: 'video/quicktime' }),
  };
}

// Android Motion Photo 1.0. The MP4 is adjacent to the JPEG end marker.
// https://developer.android.com/media/platform/motion-photo-format
export function makeMotionPhoto({ jpeg, buffer, frame, fps, count, name }) {
  const video = new Blob(motionMovie(buffer, null, frame, fps, count), { type: 'video/mp4' });
  const timestamp = Math.round(frame * 1e6 / fps);
  const xmp = text('http://ns.adobe.com/xap/1.0/\0' +
    '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">' +
    '<rdf:Description rdf:about="" xmlns:Camera="http://ns.google.com/photos/1.0/camera/" ' +
    'xmlns:Container="http://ns.google.com/photos/1.0/container/" xmlns:Item="http://ns.google.com/photos/1.0/container/item/" ' +
    'Camera:MotionPhoto="1" Camera:MotionPhotoVersion="1" Camera:MotionPhotoPresentationTimestampUs="' + timestamp + '">' +
    '<Container:Directory><rdf:Seq>' +
    '<rdf:li rdf:parseType="Resource"><Container:Item Item:Mime="image/jpeg" Item:Semantic="Primary"/></rdf:li>' +
    '<rdf:li rdf:parseType="Resource"><Container:Item Item:Mime="video/mp4" Item:Semantic="MotionPhoto" Item:Length="' +
    video.size + '"/></rdf:li></rdf:Seq></Container:Directory></rdf:Description></rdf:RDF></x:xmpmeta>');
  return {
    blob: new Blob([withApp1(jpeg, xmp), video], { type: 'image/jpeg' }), name: name + '.MP.jpg',
    poster: new Blob([jpeg], { type: 'image/jpeg' }),
    preview: video,
  };
}
