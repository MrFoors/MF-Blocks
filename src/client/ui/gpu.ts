// На какой видеокарте рисует браузер. Страница выбрать её не может: просьбу powerPreference слушают только браузеры на Mac. Поэтому на встроенной — подсказка, как включить мощную (просил пользователь 2027-01-02)
let known: string | undefined;
export function gpuName() {
  if (known !== undefined) return known; const gl = document.createElement('canvas').getContext('webgl2', { powerPreference: 'high-performance' }), e = gl?.getExtension('WEBGL_debug_renderer_info');
  const s = gl ? String(gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : ''; gl?.getExtension('WEBGL_lose_context')?.loseContext(); return known = clean(s);
}
/** «ANGLE (Intel, Intel(R) UHD Graphics (0x0000A7A8) Direct3D11 vs_5_0 ps_5_0, D3D11)» → «Intel(R) UHD Graphics» */
export const clean = (s: string) => { const m = /^ANGLE \((.*)\)$/.exec(s); return (m ? m[1].replace(/^[^,]*, */, '') : s).replace(/ \(0x[\da-f]+\)|\/PCIe.*| Direct3D.*|, *(OpenGL|D3D|Vulkan|or similar).*|^(ANGLE Metal Renderer|Vulkan [\d.]+): */gi, '').replace(/^Mesa (.*?) \(.*$/, '$1').trim(); };
/** soft — рисует процессор, weak — встроенная видеокарта */
export const kindOf = (n: string): 'soft' | 'weak' | '' => /swiftshader|llvmpipe|softpipe|basic render/i.test(n) ? 'soft' : /intel(?!.*\barc\b.*\b[ab]\d{3})|radeon(\(tm\))?( \w+)? graphics|vega \d+( graphics)?$|radeon(\(tm\))? \d{3}m\b/i.test(n) && !/\brx\b/i.test(n) ? 'weak' : '';
/** как включить: Windows или Linux; на Mac браузер выбирает сам */
export const system = () => /Windows/.test(navigator.userAgent) ? 'Win' : /Linux|X11/.test(navigator.userAgent) && !/Android/.test(navigator.userAgent) ? 'Lin' : '';
/** есть что посоветовать */ export const advisable = () => !!system() && matchMedia('(pointer:fine)').matches && !!kindOf(gpuName());
