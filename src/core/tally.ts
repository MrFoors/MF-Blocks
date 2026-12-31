// Куда уходит время в потоках земли (для полной проверки скорости, render/deep.ts): работа → мс. Каждый поток копит своё и отдаёт вместе с готовым чанком или участком
/** с этого начинаются работы потока украшений, прочие — потоков толщи */ export const DECOR = '+'; /** где стоят постройки, из чего собраны и что ставят в чанки */ export const SITES = DECOR + 'поиск и сборка построек';
let sum: Record<string, number> = {};
export const spend = (name: string, ms: number) => { sum[name] = (sum[name] ?? 0) + ms; }; export const spent = (name: string) => sum[name] ?? 0;
/** посчитать f и записать время; только сразу, без ожиданий */ export const timed = <T>(name: string, f: () => T): T => { const t = performance.now(); try { return f(); } finally { spend(name, performance.now() - t); } };
/** накопленное — и начать заново */ export const drain = () => { const s = sum; sum = {}; return s; };
