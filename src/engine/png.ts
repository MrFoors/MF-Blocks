// Свой разбор PNG (1–16 бит, без чересстрочности — как у текстур Minecraft): пиксели без холста.
// В Firefox чтение пикселей с холста бывает запрещено (getImageData бросает) — и текстуры не загружались.
import * as fflate from 'three/addons/libs/fflate.module.js'; // уже есть в three — своя распаковка zlib
const unzlibSync: (d: Uint8Array) => Uint8Array = (fflate as any).unzlibSync;
export type Img = { w: number, h: number, data: Uint8Array }; // RGBA, строки сверху вниз

export async function decodePNG(buf: ArrayBuffer): Promise<Img> {
  const b = new Uint8Array(buf), v = new DataView(buf);
  if (v.getUint32(0) !== 0x89504e47) throw new Error('not png');
  let w = 0, h = 0, depth = 0, ct = 0, lace = 0, pal: Uint8Array | null = null, trns: Uint8Array | null = null;
  const idat: Uint8Array[] = [];
  for (let p = 8; p < b.length;) {
    const len = v.getUint32(p), type = String.fromCharCode(...b.subarray(p + 4, p + 8)), d = b.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') { w = v.getUint32(p + 8); h = v.getUint32(p + 12); depth = d[8]; ct = d[9]; lace = d[12]; }
    else if (type === 'PLTE') pal = d; else if (type === 'tRNS') trns = d; else if (type === 'IDAT') idat.push(d); else if (type === 'IEND') break;
    p += 12 + len;
  }
  if (lace) throw new Error('png interlaced'); // редкое — пусть рисует браузер
  const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[ct]; if (!ch) throw new Error('png type ' + ct);
  const raw = unzlibSync(idat.length === 1 ? idat[0] : new Uint8Array(await new Blob(idat as BlobPart[]).arrayBuffer())); // распаковка сразу, без потоков браузера (они бывают медленными под нагрузкой)
  const bpp = Math.max(1, ch * depth >> 3), stride = Math.ceil(w * ch * depth / 8), px = new Uint8Array(stride * h); // bpp — байт на пиксель для фильтров
  for (let y = 0; y < h; y++) { // фильтры строк PNG: None, Sub, Up, Average, Paeth
    const f = raw[y * (stride + 1)], s = y * (stride + 1) + 1, o = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? px[o + x - bpp] : 0, u = y ? px[o - stride + x] : 0, c = x >= bpp && y ? px[o - stride + x - bpp] : 0;
      let r = raw[s + x];
      if (f === 1) r += a; else if (f === 2) r += u; else if (f === 3) r += (a + u) >> 1;
      else if (f === 4) { const q = a + u - c, pa = Math.abs(q - a), pb = Math.abs(q - u), pc = Math.abs(q - c); r += pa <= pb && pa <= pc ? a : pb <= pc ? u : c; }
      px[o + x] = r;
    }
  }
  // n-й отсчёт пикселя (x, y): 1/2/4 бита — из байта, 16 бит — старший байт; raw — без растяжки до 0..255 (номер в палитре)
  const max = (1 << Math.min(depth, 8)) - 1;
  const sm = (x: number, y: number, n: number, raw = false) => {
    const o = y * stride; let v: number;
    if (depth === 8) v = px[o + x * ch + n]; else if (depth === 16) v = px[o + (x * ch + n) * 2];
    else { const bit = (x * ch + n) * depth; v = (px[o + (bit >> 3)] >> (8 - depth - (bit & 7))) & max; }
    return raw || depth >= 8 ? v : Math.round(v * 255 / max);
  };
  const data = new Uint8Array(w * h * 4);
  for (let y = 0, k = 0; y < h; y++) for (let x = 0; x < w; x++, k += 4) {
    if (ct === 3) { const n = sm(x, y, 0, true); data[k] = pal[n * 3]; data[k + 1] = pal[n * 3 + 1]; data[k + 2] = pal[n * 3 + 2]; data[k + 3] = trns && n < trns.length ? trns[n] : 255; continue; }
    const g = sm(x, y, 0), rgb = ct === 2 || ct === 6;
    data[k] = g; data[k + 1] = rgb ? sm(x, y, 1) : g; data[k + 2] = rgb ? sm(x, y, 2) : g;
    data[k + 3] = ct === 6 ? sm(x, y, 3) : ct === 4 ? sm(x, y, 1) : trns && depth <= 8 && (rgb ? data[k] === trns[1] && data[k + 1] === trns[3] && data[k + 2] === trns[5] : sm(x, y, 0, true) === trns[1]) ? 0 : 255;
  }
  return { w, h, data };
}
