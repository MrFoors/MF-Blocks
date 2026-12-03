// генерация шаблона в отдельном потоке — мини-игра на экране загрузки не подвисает
import { generate } from './terrain.ts';
onmessage = (e: MessageEvent) => { const { kind, N, seed } = e.data; postMessage(generate(kind, N, seed).dump()); };
