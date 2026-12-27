// Сколько памяти видеокарты заняла сама игра — для проверки скорости (deep.ts). Браузер этого не говорит, поэтому записываем каждое выделение: картинки, буферы, цели отрисовки.
// Выделения редкие, на кадр это не влияет. ponytail: драйвер может держать больше — запас, прошлые копии, свои выравнивания; этого отсюда не видно
type Gl = WebGL2RenderingContext;
const held = new Map<object, { kind: string, b: number }>();
/** по видам: сколько байт, сколько штук */
export function vram() { const by = new Map<string, { b: number, n: number }>(); for (const { kind, b } of held.values()) { const o = by.get(kind); if (o) { o.b += b; o.n++; } else by.set(kind, { b, n: 1 }); } return by; }
export function watchVram(gl: Gl) {
  const g = gl as any, BIND: Record<number, number> = { [gl.TEXTURE_2D]: gl.TEXTURE_BINDING_2D, [gl.TEXTURE_3D]: gl.TEXTURE_BINDING_3D, [gl.TEXTURE_2D_ARRAY]: gl.TEXTURE_BINDING_2D_ARRAY, [gl.TEXTURE_CUBE_MAP]: gl.TEXTURE_BINDING_CUBE_MAP, [gl.ARRAY_BUFFER]: gl.ARRAY_BUFFER_BINDING, [gl.ELEMENT_ARRAY_BUFFER]: gl.ELEMENT_ARRAY_BUFFER_BINDING, [gl.COPY_READ_BUFFER]: gl.COPY_READ_BUFFER_BINDING, [gl.COPY_WRITE_BUFFER]: gl.COPY_WRITE_BUFFER_BINDING, [gl.UNIFORM_BUFFER]: gl.UNIFORM_BUFFER_BINDING };
  const NAME: Record<number, string> = { [gl.TEXTURE_2D]: 'картинки', [gl.TEXTURE_3D]: 'свет', [gl.TEXTURE_2D_ARRAY]: 'наборы картинок блоков', [gl.TEXTURE_CUBE_MAP]: 'картинки' };
  /** байт на точку */ const px = (f: number) => f === gl.RGBA16F ? 8 : f === gl.RGBA32F ? 16 : f === gl.RGBA4 || f === gl.DEPTH_COMPONENT16 || f === gl.RG8 ? 2 : f === gl.R8 ? 1 : 4;
  const now = (t: number) => gl.getParameter(BIND[t] ?? gl.TEXTURE_BINDING_2D) as object | null, put = (o: object | null, kind: string, b: number, add = false) => { if (!o) return; const was = add ? held.get(o)?.b ?? 0 : 0; held.set(o, { kind, b: b + was }); };
  const after = (name: string, f: (...a: any[]) => void) => { const own = g[name]; g[name] = function (...a: any[]) { const r = own.apply(gl, a); f(...a); return r; }; };
  const pyramid = (n: number, w: number, h: number, d: number) => { let s = 0; for (let i = 0; i < n; i++) s += Math.max(1, w >> i) * Math.max(1, h >> i) * d; return s; };
  after('texStorage2D', (t, n, f, w, h) => put(now(t), NAME[t] ?? 'картинки', pyramid(n, w, h, 1) * px(f))); after('texStorage3D', (t, n, f, w, h, d) => put(now(t), NAME[t] ?? 'картинки', pyramid(n, w, h, d) * px(f)));
  after('texImage2D', (t, level, f, ...a) => { if (level) return; const [w, h] = a.length > 3 ? a : [a[2]?.width ?? 0, a[2]?.height ?? 0]; put(now(t), NAME[t] ?? 'картинки', w * h * px(f)); });
  after('texImage3D', (t, level, f, w, h, d) => { if (!level) put(now(t), NAME[t] ?? 'картинки', w * h * d * px(f)); });
  after('bufferData', (t, d) => put(now(t), t === gl.COPY_WRITE_BUFFER ? 'буферы земли' : t === gl.COPY_READ_BUFFER ? 'буфер отправки' : 'прочие буферы', typeof d === 'number' ? d : d?.byteLength ?? 0));
  after('renderbufferStorage', (_, f, w, h) => put(gl.getParameter(gl.RENDERBUFFER_BINDING), 'цели отрисовки', w * h * px(f))); after('renderbufferStorageMultisample', (_, n, f, w, h) => put(gl.getParameter(gl.RENDERBUFFER_BINDING), 'цели отрисовки', w * h * px(f) * n));
  for (const n of ['deleteTexture', 'deleteBuffer', 'deleteRenderbuffer']) after(n, o => { if (o) held.delete(o); });
  gl.canvas.addEventListener('webglcontextlost', () => held.clear());
}
