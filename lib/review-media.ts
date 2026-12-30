export type ReviewMedia = {
  id: string;
  objectKey: string;
  contentType: "image/jpeg" | "image/png" | "image/webp" | "video/mp4";
  size: number;
  kind: "image" | "video";
};
export const REVIEW_IMAGE_LIMIT = 5 * 1024 * 1024;
export const REVIEW_VIDEO_LIMIT = 15 * 1024 * 1024;
export const REVIEW_TOTAL_LIMIT = 25 * 1024 * 1024;
export const REVIEW_VIDEO_SECONDS = 30;
export class ReviewMediaError extends Error {
  constructor(message: string) { super(message); this.name = "ReviewMediaError"; }
}
const invalid = () => new ReviewMediaError("Arquivo inválido ou incompatível. Use fotos JPG, PNG ou WebP válidas, ou um vídeo MP4 comum.");
const videoLength = () => new ReviewMediaError("Envie um vídeo MP4 de até 30 segundos, sem fragmentação e com duração verificável.");
const EXTENSIONS = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "video/mp4": "mp4" } as const;
type MediaType = keyof typeof EXTENSIONS;
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const reviewKey = /^[a-z0-9-]{1,80}$/i;
export const validReviewMediaId = (value: string) => uuid.test(value);
function knownType(value: string): value is MediaType { return Object.hasOwn(EXTENSIONS, value); }
function objectKey(reviewId: string, id: string, contentType: MediaType) {
  if (!reviewKey.test(reviewId) || !uuid.test(id)) throw invalid();
  return "_private_review_" + reviewId + "/" + id + "." + EXTENSIONS[contentType];
}
export function isReviewMediaRecord(value: ReviewMedia & { reviewId: string }) {
  return typeof value.reviewId === "string" && reviewKey.test(value.reviewId) &&
    typeof value.id === "string" && uuid.test(value.id) && knownType(value.contentType) &&
    value.objectKey === objectKey(value.reviewId, value.id, value.contentType) &&
    value.kind === (value.contentType === "video/mp4" ? "video" : "image") &&
    Number.isSafeInteger(value.size) && value.size > 0 && value.size <= (value.kind === "video" ? REVIEW_VIDEO_LIMIT : REVIEW_IMAGE_LIMIT);
}
const ascii = (bytes: Uint8Array, start: number, length: number) => String.fromCharCode(...bytes.subarray(start, start + length));
const validDimensions = (width: number, height: number) => width > 0 && height > 0 && width <= 8192 && height <= 8192 && width * height <= 30_000_000;
const viewOf = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
function join(parts: Uint8Array[]) {
  const result = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) { result.set(part, offset); offset += part.length; }
  return result;
}

/** Validate JPEG marker/scan structure and remove APP metadata and comments.
 * The original compressed pixels are retained: no transcoding/service calls. */
function jpeg(bytes: Uint8Array) {
  if (bytes.length < 20 || bytes[0] !== 0xff || bytes[1] !== 0xd8) throw invalid();
  const view = viewOf(bytes), parts = [bytes.subarray(0, 2)];
  let pos = 2, frame = false, scan = false, markers = 0;
  while (pos < bytes.length && ++markers <= 10_000) {
    const start = pos;
    if (bytes[pos++] !== 0xff) throw invalid();
    while (pos < bytes.length && bytes[pos] === 0xff) pos++;
    const marker = bytes[pos++];
    if (marker === 0xd9) {
      if (!frame || !scan || pos !== bytes.length) throw invalid();
      parts.push(bytes.subarray(start, pos));
      return join(parts);
    }
    if (marker === 0 || marker === 0xd8 || marker === 1 || marker >= 0xd0 && marker <= 0xd7 || pos + 2 > bytes.length) throw invalid();
    const size = view.getUint16(pos), end = pos + size;
    if (size < 2 || end > bytes.length) throw invalid();
    if ([0xc0, 0xc1, 0xc2].includes(marker)) {
      if (frame || size < 11) throw invalid();
      const height = view.getUint16(pos + 3), width = view.getUint16(pos + 5), components = bytes[pos + 7];
      if (!validDimensions(width, height) || ![1, 3, 4].includes(components) || size !== 8 + 3 * components || bytes[pos + 2] !== 8) throw invalid();
      frame = true;
    } else if (marker >= 0xc0 && marker <= 0xcf && ![0xc4].includes(marker)) throw invalid();
    if (marker === 0xda) {
      if (!frame || size < 8 || size !== 6 + 2 * bytes[pos + 2]) throw invalid();
      // Entropy data ends at the next non-stuffed/non-restart marker.
      let cursor = end;
      while (cursor < bytes.length) {
        if (bytes[cursor++] !== 0xff) continue;
        const markerStart = cursor - 1;
        while (cursor < bytes.length && bytes[cursor] === 0xff) cursor++;
        const next = bytes[cursor];
        if (next === 0 || next >= 0xd0 && next <= 0xd7) { cursor++; continue; }
        cursor = markerStart; break;
      }
      if (cursor <= end || cursor >= bytes.length) throw invalid();
      parts.push(bytes.subarray(start, cursor)); scan = true; pos = cursor; continue;
    }
    // Retain Adobe's fixed color-transform marker only; remove EXIF, IPTC,
    // GPS, XMP, thumbnails, ICC profiles and comments (including trailing junk).
    const adobe = marker === 0xee && size === 14 && ascii(bytes, pos + 2, 5) === "Adobe";
    const app = marker >= 0xe0 && marker <= 0xef;
    if ((!app || adobe) && marker !== 0xfe) parts.push(bytes.subarray(start, end));
    pos = end;
  }
  throw invalid();
}

const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) { let n = i; for (let bit = 0; bit < 8; bit++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; table[i] = n; }
  return table;
})();
function crc32(bytes: Uint8Array, from: number, to: number) {
  let crc = 0xffffffff;
  for (let i = from; i < to; i++) crc = crcTable[(crc ^ bytes[i]) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
function png(bytes: Uint8Array) {
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  if (bytes.length < 45 || signature.some((value, i) => bytes[i] !== value)) throw invalid();
  const view = viewOf(bytes), parts = [bytes.subarray(0, 8)];
  let pos = 8, chunks = 0, color = -1, palette = false, data = false, endedData = false, dataLength = 0;
  while (pos + 12 <= bytes.length && ++chunks <= 10_000) {
    const length = view.getUint32(pos), end = pos + 12 + length, type = ascii(bytes, pos + 4, 4), payload = pos + 8;
    if (end > bytes.length || !/^[A-Za-z]{4}$/.test(type) || crc32(bytes, pos + 4, end - 4) !== view.getUint32(end - 4)) throw invalid();
    if (chunks === 1 && type !== "IHDR") throw invalid();
    if (type === "IHDR") {
      if (chunks !== 1 || length !== 13) throw invalid();
      color = bytes[payload + 9]; const depth = bytes[payload + 8];
      const depths: Record<number, number[]> = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] };
      if (!depths[color]?.includes(depth) || !validDimensions(view.getUint32(payload), view.getUint32(payload + 4)) || bytes[payload + 10] !== 0 || bytes[payload + 11] !== 0 || bytes[payload + 12] > 1) throw invalid();
    } else if (type === "PLTE") {
      if (palette || data || !length || length % 3 || length > 768 || color === 0 || color === 4) throw invalid();
      palette = true;
    } else if (type === "IDAT") {
      if (endedData || color < 0 || color === 3 && !palette) throw invalid();
      data = true; dataLength += length;
    } else if (type === "IEND") {
      if (!data || dataLength < 6 || length !== 0 || end !== bytes.length) throw invalid();
      parts.push(bytes.subarray(pos, end)); return join(parts);
    } else {
      if (data) endedData = true;
      if (["acTL", "fcTL", "fdAT"].includes(type) || /^[A-Z]/.test(type)) throw invalid();
      if (type === "tRNS" && (data || ![0, 2, 3].includes(color) || color === 0 && length !== 2 || color === 2 && length !== 6 || color === 3 && (!palette || !length || length > 256))) throw invalid();
    }
    // Keep only pixel-essential chunks and safe rendering parameters. Strip
    // text, EXIF, XMP, arbitrary private chunks, timestamps and ICC metadata.
    if (["IHDR", "PLTE", "IDAT", "tRNS", "sRGB", "gAMA", "cHRM"].includes(type)) parts.push(bytes.subarray(pos, end));
    pos = end;
  }
  throw invalid();
}
function webp(bytes: Uint8Array) {
  const view = viewOf(bytes);
  if (bytes.length < 24 || ascii(bytes, 0, 4) !== "RIFF" || ascii(bytes, 8, 4) !== "WEBP" || view.getUint32(4, true) + 8 !== bytes.length) throw invalid();
  const chunks: Uint8Array[] = [];
  let pos = 12, extended = false, primary = false, alpha = false, count = 0, width = 0, height = 0;
  while (pos + 8 <= bytes.length && ++count <= 2000) {
    const type = ascii(bytes, pos, 4), len = view.getUint32(pos + 4, true), payload = pos + 8, end = payload + len + (len % 2);
    if (end > bytes.length || len % 2 && bytes[end - 1] !== 0) throw invalid();
    if (type === "VP8X") {
      if (count !== 1 || extended || len !== 10 || bytes[payload] & 0xc3 || bytes[payload + 1] || bytes[payload + 2] || bytes[payload + 3]) throw invalid();
      width = 1 + bytes[payload + 4] + (bytes[payload + 5] << 8) + (bytes[payload + 6] << 16);
      height = 1 + bytes[payload + 7] + (bytes[payload + 8] << 8) + (bytes[payload + 9] << 16);
      if (!validDimensions(width, height)) throw invalid();
      const clean = bytes.slice(pos, end); clean[8] &= ~0x2c; chunks.push(clean); extended = true;
    } else if (type === "VP8 " || type === "VP8L") {
      if (primary) throw invalid();
      let w: number, h: number;
      if (type === "VP8 ") {
        if (len < 11 || bytes[payload] & 1 || bytes[payload + 3] !== 0x9d || bytes[payload + 4] !== 1 || bytes[payload + 5] !== 0x2a) throw invalid();
        w = view.getUint16(payload + 6, true) & 0x3fff; h = view.getUint16(payload + 8, true) & 0x3fff;
      } else {
        if (len < 6 || bytes[payload] !== 0x2f) throw invalid();
        const bits = view.getUint32(payload + 1, true);
        if (bits >>> 29) throw invalid();
        w = (bits & 0x3fff) + 1; h = ((bits >>> 14) & 0x3fff) + 1;
      }
      if (!validDimensions(w, h) || extended && (w !== width || h !== height)) throw invalid();
      primary = true; chunks.push(bytes.subarray(pos, end));
    } else if (type === "ALPH") {
      if (!extended || primary || alpha || !len) throw invalid();
      alpha = true; chunks.push(bytes.subarray(pos, end));
    } else if (type === "ANIM" || type === "ANMF") throw invalid();
    // All remaining ancillary chunks are removed, including EXIF/ICCP/XMP.
    pos = end;
  }
  if (!primary || pos !== bytes.length) throw invalid();
  const result = join([bytes.slice(0, 12), ...chunks]);
  viewOf(result).setUint32(4, result.length - 8, true);
  return result;
}

type Box = { type: string; start: number; data: number; end: number };
function boxes(bytes: Uint8Array, from: number, end: number, allowEof = false) {
  const view = viewOf(bytes), result: Box[] = [];
  let pos = from;
  while (pos + 8 <= end && result.length < 10_000) {
    let size = view.getUint32(pos), data = pos + 8;
    const type = ascii(bytes, pos + 4, 4);
    if (size === 1) {
      if (pos + 16 > end) throw invalid();
      const large = view.getBigUint64(pos + 8); if (large > BigInt(end - pos)) throw invalid();
      size = Number(large); data += 8;
    } else if (size === 0) {
      if (!allowEof || type !== "mdat") throw invalid();
      size = end - pos;
    }
    if (size < data - pos || pos + size > end || !/^[\x20-\x7e\xa9]{4}$/.test(type)) throw invalid();
    result.push({ type, start: pos, data, end: pos + size }); pos += size;
  }
  if (pos !== end) throw invalid();
  return result;
}
function one(list: Box[], type: string) {
  const found = list.filter(value => value.type === type);
  if (found.length !== 1) throw videoLength(); return found[0];
}
function mediaClock(bytes: Uint8Array, box: Box) {
  const view = viewOf(bytes), version = bytes[box.data], long = version === 1;
  const minimum = box.type === "mvhd" ? (long ? 112 : 100) : (long ? 36 : 24);
  if (version !== 0 && !long || box.end - box.data < minimum) throw videoLength();
  const timescale = view.getUint32(box.data + (long ? 20 : 12));
  const duration = long ? view.getBigUint64(box.data + 24) : BigInt(view.getUint32(box.data + 16));
  if (!timescale || duration <= 0 || duration > BigInt(timescale) * BigInt(REVIEW_VIDEO_SECONDS)) throw videoLength();
  return { timescale, duration };
}
function trackDuration(bytes: Uint8Array, tkhd: Box, timescale: number) {
  const view = viewOf(bytes), version = bytes[tkhd.data], long = version === 1;
  if (version !== 0 && !long || tkhd.end - tkhd.data < (long ? 96 : 84)) throw videoLength();
  const duration = long ? view.getBigUint64(tkhd.data + 28) : BigInt(view.getUint32(tkhd.data + 20));
  if (duration <= 0 || duration > BigInt(timescale) * BigInt(REVIEW_VIDEO_SECONDS)) throw videoLength();
}
function verifySamples(bytes: Uint8Array, stbl: Box[], scale: number, dataBoxes: Box[], video: boolean) {
  const view = viewOf(bytes), stts = one(stbl, "stts"), stsd = one(stbl, "stsd");
  if (stts.end - stts.data < 16 || stsd.end - stsd.data < 16 || bytes[stts.data] !== 0 || bytes[stsd.data] !== 0) throw videoLength();
  const entries = view.getUint32(stts.data + 4);
  if (!entries || entries > 100_000 || stts.data + 8 + entries * 8 !== stts.end) throw videoLength();
  let duration = BigInt(0), samples = BigInt(0);
  for (let i = 0; i < entries; i++) {
    const count = view.getUint32(stts.data + 8 + i * 8), delta = view.getUint32(stts.data + 12 + i * 8);
    if (!count || !delta) throw videoLength();
    duration += BigInt(count) * BigInt(delta); samples += BigInt(count);
  }
  if (duration > BigInt(scale) * BigInt(REVIEW_VIDEO_SECONDS) || samples > BigInt(10_000_000)) throw videoLength();
  const sampleEntries = boxes(bytes, stsd.data + 8, stsd.end);
  if (!sampleEntries.length || sampleEntries.length !== view.getUint32(stsd.data + 4)) throw invalid();
  if (video && sampleEntries.some(b => !["avc1", "avc3", "hvc1", "hev1", "mp4v", "av01", "vp09"].includes(b.type))) throw invalid();
  const sizeBoxes = stbl.filter(b => b.type === "stsz" || b.type === "stz2");
  if (sizeBoxes.length !== 1 || sizeBoxes[0].end - sizeBoxes[0].data < 12) throw invalid();
  const size = sizeBoxes[0];
  if (BigInt(view.getUint32(size.data + 8)) !== samples) throw invalid();
  if (size.type === "stsz") {
    const constant = view.getUint32(size.data + 4);
    if (!constant && size.data + 12 + Number(samples) * 4 !== size.end || constant && size.data + 12 !== size.end) throw invalid();
  } else {
    const bits = bytes[size.data + 7];
    if (![4, 8, 16].includes(bits) || size.data + 12 + Math.ceil(Number(samples) * bits / 8) !== size.end) throw invalid();
  }
  const offsets = stbl.filter(b => b.type === "stco" || b.type === "co64");
  if (offsets.length !== 1 || offsets[0].end - offsets[0].data < 12) throw invalid();
  const chunks = offsets[0], n = view.getUint32(chunks.data + 4), width = chunks.type === "co64" ? 8 : 4;
  if (!n || n > 100_000 || chunks.data + 8 + n * width !== chunks.end) throw invalid();
  for (let i = 0; i < n; i++) {
    const pos = chunks.data + 8 + i * width;
    const offset = width === 8 ? view.getBigUint64(pos) : BigInt(view.getUint32(pos));
    if (!dataBoxes.some(mdat => offset >= BigInt(mdat.data) && offset < BigInt(mdat.end))) throw invalid();
  }
}
function mp4(bytes: Uint8Array) {
  const top = boxes(bytes, 0, bytes.length, true), ftyp = one(top, "ftyp"), moov = one(top, "moov");
  const data = top.filter(b => b.type === "mdat" && b.end > b.data);
  if (top[0] !== ftyp || ftyp.end - ftyp.data < 8 || (ftyp.end - ftyp.data - 8) % 4 || !data.length || top.some(b => ["moof", "mfra"].includes(b.type))) throw videoLength();
  const major = ascii(bytes, ftyp.data, 4);
  if (!["isom", "iso2", "iso3", "iso4", "iso5", "iso6", "mp41", "mp42", "avc1", "M4V "].includes(major)) throw invalid();
  const movie = boxes(bytes, moov.data, moov.end), clock = mediaClock(bytes, one(movie, "mvhd"));
  if (movie.some(b => b.type === "mvex")) throw videoLength();
  const tracks = movie.filter(b => b.type === "trak");
  if (!tracks.length || tracks.length > 8) throw videoLength();
  let hasVideo = false;
  const removeMetadata: Box[] = [...top, ...movie].filter(b => ["udta", "meta", "uuid"].includes(b.type));
  for (const track of tracks) {
    const children = boxes(bytes, track.data, track.end);
    trackDuration(bytes, one(children, "tkhd"), clock.timescale);
    const mdia = one(children, "mdia"), media = boxes(bytes, mdia.data, mdia.end), mediaTime = mediaClock(bytes, one(media, "mdhd")), handler = one(media, "hdlr");
    if (handler.end - handler.data < 24) throw invalid();
    const kind = ascii(bytes, handler.data + 8, 4);
    if (kind !== "vide" && kind !== "soun") throw invalid();
    hasVideo ||= kind === "vide";
    const minf = one(media, "minf"), min = boxes(bytes, minf.data, minf.end), stbl = one(min, "stbl");
    // Media data must be embedded. An external data reference could otherwise
    // make playback contact a third-party URL.
    const dinf = one(min, "dinf"), dref = one(boxes(bytes, dinf.data, dinf.end), "dref");
    if (dref.end - dref.data < 16) throw invalid();
    const refs = boxes(bytes, dref.data + 8, dref.end);
    if (!refs.length || refs.length !== viewOf(bytes).getUint32(dref.data + 4) || refs.some(b => b.type !== "url " || b.end - b.data !== 4 || (viewOf(bytes).getUint32(b.data) & 1) !== 1)) throw invalid();
    const samples = boxes(bytes, stbl.data, stbl.end);
    verifySamples(bytes, samples, mediaTime.timescale, data, kind === "vide");
    removeMetadata.push(...[...children, ...media, ...min, ...samples].filter(b => ["udta", "meta", "uuid"].includes(b.type)));
  }
  if (!hasVideo) throw invalid();
  // Preserve absolute media/chunk offsets: turn optional metadata boxes into
  // equally sized empty free boxes instead of shifting any payload.
  for (const box of removeMetadata) {
    bytes.set([102, 114, 101, 101], box.start + 4); bytes.fill(0, box.data, box.end);
  }
  return bytes;
}

export function validateReviewMediaBytes(bytes: Uint8Array, contentType: string): Uint8Array {
  if (!knownType(contentType) || bytes.length <= 0) throw invalid();
  const limit = contentType === "video/mp4" ? REVIEW_VIDEO_LIMIT : REVIEW_IMAGE_LIMIT;
  if (bytes.length > limit) throw new ReviewMediaError(contentType === "video/mp4" ? "O vídeo deve ter no máximo 15 MB." : "Cada foto deve ter no máximo 5 MB.");
  if (contentType === "image/jpeg") return jpeg(bytes);
  if (contentType === "image/png") return png(bytes);
  if (contentType === "image/webp") return webp(bytes);
  return mp4(bytes.slice());
}
export async function deleteReviewMedia(bucket: R2Bucket, media: ReviewMedia[]) {
  const keys = media.map(item => {
    if (!/^_private_review_[a-z0-9-]{1,80}\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\.(?:jpg|png|webp|mp4)$/i.test(item.objectKey)) throw invalid();
    return item.objectKey;
  });
  if (!keys.length) return;
  if (!bucket.delete) throw new Error("REVIEW_MEDIA_PRIVATE_BUCKET_UNAVAILABLE");
  await bucket.delete(keys);
}
export async function storeReviewMedia(bucket: R2Bucket, reviewId: string, files: File[]): Promise<ReviewMedia[]> {
  if (!files.length) return [];
  // The optional Vercel adapter uses shared public Blob infrastructure; it is
  // not an acceptable destination for moderated private review attachments.
  if (process.env.APP_RUNTIME === "vercel") throw new ReviewMediaError("O envio de mídia de avaliações requer o armazenamento privado do portal.");
  if (!reviewKey.test(reviewId) || !bucket.delete) throw new Error("REVIEW_MEDIA_PRIVATE_BUCKET_UNAVAILABLE");
  if (files.length > 5 || files.some(f => !knownType(f.type) || !Number.isSafeInteger(f.size) || f.size <= 0)) throw new ReviewMediaError("Envie até 5 fotos JPG, PNG ou WebP, ou apenas 1 vídeo MP4.");
  const video = files.some(f => f.type === "video/mp4");
  if (video && files.length !== 1) throw new ReviewMediaError("Escolha até 5 fotos ou apenas 1 vídeo, sem misturar os dois formatos.");
  if (files.reduce((sum, item) => sum + item.size, 0) > REVIEW_TOTAL_LIMIT || files.some(f => f.size > (video ? REVIEW_VIDEO_LIMIT : REVIEW_IMAGE_LIMIT)))
    throw new ReviewMediaError(video ? "O vídeo deve ter no máximo 15 MB." : "Cada foto deve ter no máximo 5 MB (25 MB no total).");
  const media: ReviewMedia[] = [];
  try {
    for (const file of files) {
      const raw = new Uint8Array(await file.arrayBuffer());
      if (raw.length !== file.size) throw invalid();
      const contentType = file.type as MediaType, bytes = validateReviewMediaBytes(raw, contentType), id = crypto.randomUUID();
      const item: ReviewMedia = { id, objectKey: objectKey(reviewId, id, contentType), contentType, size: bytes.length, kind: video ? "video" : "image" };
      // Register the attempted key before the put, so an uncertain write is
      // also cleaned up. No media is ever copied to external media buckets.
      media.push(item);
      const saved = await bucket.put(item.objectKey, bytes, { httpMetadata: { contentType, cacheControl: "private, no-store" }, onlyIf: { etagDoesNotMatch: "*" } });
      if (saved === null) { media.pop(); throw new Error("REVIEW_MEDIA_WRITE_FAILED"); }
    }
    return media;
  } catch (error) {
    await deleteReviewMedia(bucket, media).catch(() => undefined);
    throw error;
  }
}
