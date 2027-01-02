import test from 'node:test'; import assert from 'node:assert/strict'; import { clean, kindOf } from '../src/client/ui/gpu.ts';
test('встроенная видеокарта узнаётся, мощная — нет', () => {
  for (const [s, name, kind] of [
    ['ANGLE (Intel, Intel(R) UHD Graphics (0x0000A7A8) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'Intel(R) UHD Graphics', 'weak'],
    ['ANGLE (Intel, Mesa Intel(R) UHD Graphics (RPL-P), OpenGL 4.6)', 'Intel(R) UHD Graphics', 'weak'],
    ['ANGLE (AMD, AMD Radeon(TM) Graphics (0x00001638) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'AMD Radeon(TM) Graphics', 'weak'],
    ['ANGLE (AMD, AMD Radeon 780M Graphics (0x000015BF) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'AMD Radeon 780M Graphics', 'weak'],
    ['ANGLE (NVIDIA Corporation, NVIDIA GeForce RTX 4050 Laptop GPU/PCIe/SSE2, OpenGL 4.5.0)', 'NVIDIA GeForce RTX 4050 Laptop GPU', ''],
    ['ANGLE (AMD, AMD Radeon RX 7800 XT (0x0000747E) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'AMD Radeon RX 7800 XT', ''],
    ['ANGLE (Intel, Intel(R) Arc(TM) A770 Graphics (0x000056A0) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'Intel(R) Arc(TM) A770 Graphics', ''],
    ['ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)', null, 'soft'],
  ] as const) { if (name) assert.equal(clean(s), name); assert.equal(kindOf(clean(s)), kind, s); }
});
