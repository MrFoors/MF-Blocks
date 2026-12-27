// Куда уходит время в потоках земли (для полной проверки скорости, render/deep.ts): работа → мс. Каждый поток копит своё и отдаёт вместе с готовым чанком или участком
/** с этого начинаются работы потока украшений, прочие — потоков толщи */ export const DECOR = '+';
let sum: Record<string, number> = {};
export const spend = (name: string, ms: number) => { sum[name] = (sum[name] ?? 0) + ms; }; export const spent = (name: string) => sum[name] ?? 0;
/** накопленное — и начать заново */ export const drain = () => { const s = sum; sum = {}; return s; };
