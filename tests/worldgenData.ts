// Данные игры для сверок генерации. В репозитории их нет: скачать оттуда же, откуда берёт сайт, и держать во временной папке
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export async function gameFile(path: string): Promise<any> {
  const dir = join(tmpdir(), 'mf-blocks-26.3-data'), f = join(dir, path.replaceAll('/', '_'));
  if (!existsSync(f)) { const r = await fetch('https://raw.githubusercontent.com/misode/mcmeta/26.3-data/data/minecraft/' + path); if (!r.ok) throw new Error(path + ' ' + r.status); mkdirSync(dir, { recursive: true }); writeFileSync(f, Buffer.from(await r.arrayBuffer())); }
  return JSON.parse(readFileSync(f, 'utf8'));
}
