// Чтение .zip (ресурспак Minecraft) средствами браузера: оглавление сразу, файлы — распаковка по запросу.
// ponytail: без ZIP64 (паки > 4 ГБ) и шифрования — такие паки не бывают в ходу
export async function unzip(file: Blob): Promise<Map<string, () => Promise<Blob>>> {
  const tail = new DataView(await file.slice(Math.max(0, file.size - 65557)).arrayBuffer());
  let e = tail.byteLength - 22; while (e >= 0 && tail.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('not a zip');
  const n = tail.getUint16(e + 10, true), size = tail.getUint32(e + 12, true), at = tail.getUint32(e + 16, true);
  const cd = new DataView(await file.slice(at, at + size).arrayBuffer()), dec = new TextDecoder(), out = new Map();
  for (let i = 0, p = 0; i < n; i++) {
    const method = cd.getUint16(p + 10, true), csize = cd.getUint32(p + 20, true), nl = cd.getUint16(p + 28, true), off = cd.getUint32(p + 42, true);
    const name = dec.decode(new Uint8Array(cd.buffer, p + 46, nl));
    p += 46 + nl + cd.getUint16(p + 30, true) + cd.getUint16(p + 32, true);
    out.set(name, async () => {
      const h = new DataView(await file.slice(off, off + 30).arrayBuffer()), start = off + 30 + h.getUint16(26, true) + h.getUint16(28, true);
      const raw = file.slice(start, start + csize);
      if (method === 0) return raw;
      if (method === 8) return new Response(raw.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob();
      throw new Error('zip method ' + method);
    });
  }
  return out;
}
