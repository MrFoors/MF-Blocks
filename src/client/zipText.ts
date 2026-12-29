// Большой текст в хранилище браузера — сжатым: кусок созданной земли это 400 КБ текста, сжатый — 110 (замер 2026-12-29). Чем записано, сказано в заголовке: прежние записи без него читаются как есть
const HEAD = 'x-mfb-zip', can = typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined';
export async function zipped(text: string): Promise<Response> {
  if (!can) return new Response(text); return new Response(await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer(), { headers: { [HEAD]: 'gzip' } });
}
export const textOf = (r: Response): Promise<string> => r.headers.get(HEAD) ? new Response(r.body!.pipeThrough(new DecompressionStream('gzip'))).text() : r.text();
