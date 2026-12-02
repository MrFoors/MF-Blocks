// NBT + Sponge .schem (v2 запись, v2/v3 чтение). Без зависимостей.

export function writeNBT(name, obj) {
  const o = [];
  const u8 = v => o.push(v & 255);
  const i16 = v => { u8(v >> 8); u8(v); };
  const i32 = v => { u8(v >> 24); u8(v >> 16); u8(v >> 8); u8(v); };
  const enc = new TextEncoder();
  const str = s => { const b = enc.encode(s); i16(b.length); for (const x of b) o.push(x); };
  const pay = (t, v) => {
    switch (t) {
      case 1: u8(v); break;
      case 2: i16(v); break;
      case 3: i32(v); break;
      case 7: i32(v.length); for (const x of v) u8(x); break;
      case 8: str(v); break;
      case 9: { const [et, arr] = v; u8(et); i32(arr.length); for (const x of arr) pay(et, x); break; }
      case 10: for (const k in v) { u8(v[k][0]); str(k); pay(v[k][0], v[k][1]); } u8(0); break;
      case 11: i32(v.length); v.forEach(i32); break;
      default: throw new Error('nbt type ' + t);
    }
  };
  u8(10); str(name); pay(10, obj);
  return Uint8Array.from(o);
}

export function readNBT(buf) {
  const d = new DataView(buf), td = new TextDecoder();
  let p = 0;
  const str = () => { const n = d.getUint16(p); p += 2; const s = td.decode(new Uint8Array(buf, p, n)); p += n; return s; };
  const n32 = () => { const n = d.getInt32(p); p += 4; return n; };
  const pay = t => {
    switch (t) {
      case 1: return d.getInt8(p++);
      case 2: { const v = d.getInt16(p); p += 2; return v; }
      case 3: return n32();
      case 4: { const v = d.getBigInt64(p); p += 8; return v; }
      case 5: { const v = d.getFloat32(p); p += 4; return v; }
      case 6: { const v = d.getFloat64(p); p += 8; return v; }
      case 7: { const n = n32(); const v = new Uint8Array(buf, p, n); p += n; return v; }
      case 8: return str();
      case 9: { const et = d.getUint8(p++), n = n32(), a = []; for (let i = 0; i < n; i++) a.push(pay(et)); return a; }
      case 10: { const o = {}; for (;;) { const tt = d.getUint8(p++); if (!tt) return o; const k = str(); o[k] = pay(tt); } }
      case 11: { const n = n32(), a = []; for (let i = 0; i < n; i++) a.push(n32()); return a; }
      case 12: { const n = n32(), a = []; for (let i = 0; i < n; i++) { a.push(d.getBigInt64(p)); p += 8; } return a; }
      default: throw new Error('nbt type ' + t);
    }
  };
  const t = d.getUint8(p++); str();
  return pay(t);
}

// blocks: [[x,y,z,"minecraft:stone"], ...] -> несжатый NBT (Sponge v2, читает WorldEdit/FAWE)
export function buildSchem(blocks, dataVersion = 3955) {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (const b of blocks) for (let i = 0; i < 3; i++) { mn[i] = Math.min(mn[i], b[i]); mx[i] = Math.max(mx[i], b[i]); }
  const W = mx[0] - mn[0] + 1, H = mx[1] - mn[1] + 1, L = mx[2] - mn[2] + 1;
  const pal = { 'minecraft:air': 0 };
  let n = 1;
  const idx = new Int32Array(W * H * L);
  for (const [x, y, z, s] of blocks) idx[(x - mn[0]) + (z - mn[2]) * W + (y - mn[1]) * W * L] = pal[s] ??= n++;
  const data = [];
  for (let v of idx) { while (v & ~127) { data.push((v & 127) | 128); v >>>= 7; } data.push(v); }
  const palC = {};
  for (const s in pal) palC[s] = [3, pal[s]];
  return writeNBT('Schematic', {
    Version: [3, 2], DataVersion: [3, dataVersion],
    Width: [2, W], Height: [2, H], Length: [2, L],
    Offset: [11, [0, 0, 0]], PaletteMax: [3, n], Palette: [10, palC],
    BlockData: [7, data], BlockEntities: [9, [10, []]],
  });
}

// разобранный NBT -> {W,H,L,blocks} (без воздуха)
export function parseSchem(root) {
  const s = root.Schematic || root;
  const W = s.Width & 65535, H = s.Height & 65535, L = s.Length & 65535;
  const pal = s.Palette || s.Blocks?.Palette, data = s.BlockData || s.Blocks?.Data;
  if (!pal || !data) throw new Error('not a sponge schematic');
  const rev = [];
  for (const k in pal) rev[pal[k]] = k;
  const blocks = [];
  let i = 0, p = 0;
  while (p < data.length) {
    let v = 0, sh = 0, b;
    do { b = data[p++]; v |= (b & 127) << sh; sh += 7; } while (b & 128);
    const st = rev[v];
    if (st && !/^minecraft:(cave_|void_)?air$/.test(st)) {
      const r = i % (W * L);
      blocks.push([r % W, Math.floor(i / (W * L)), Math.floor(r / W), st]);
    }
    i++;
  }
  return { W, H, L, blocks };
}
