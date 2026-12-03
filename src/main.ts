// Разделы выполняются цепочкой: каждый сначала подключает предыдущий (см. первую строку файла),
// поэтому порядок загрузки тот же, что был в одном файле. Новый раздел — вставить в цепочку.
import './style.css';
import './modes/templates.ts';
import { $ } from './app/text.ts';
import { start } from './app/start.ts';

$('retry').onclick = start;
start();
navigator.serviceWorker?.register('sw.js').catch(() => {}); // обновления сайта приходят сразу
