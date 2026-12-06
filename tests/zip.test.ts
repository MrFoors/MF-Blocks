// Проверка: npm test — ресурспак: файл без сжатия и сжатый deflate
import { readFileSync } from 'node:fs';
import { unzip } from '../src/core/assets/zip.ts';

const z = await unzip(new Blob([readFileSync(new URL('./pack.zip', import.meta.url))]));
const a = await (await z.get('pack.mcmeta')()).text(), b = await (await z.get('MyPack/assets/minecraft/textures/block/stone.png')()).text();
if (!a.includes('pack_format') || b !== 'stone'.repeat(40)) { console.error('FAIL zip', a, b.length); process.exit(1); }
console.log('zip ok', [...z.keys()]);
