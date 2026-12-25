// Файлы игры для потоков генерации: поток просит, отвечает тот, кто его создал (в конце — страница: у неё они в хранилище браузера). Каждый файл — один раз
export function workerFiles(ask: (m: { file: string }) => void) {
  const wait = new Map<string, [(v: unknown) => void, (e: Error) => void]>(), got = new Map<string, Promise<any>>();
  return {
    get: (file: string) => { let p = got.get(file); if (!p) { got.set(file, p = new Promise((ok, no) => { wait.set(file, [ok, no]); ask({ file }); })); p.catch(() => got.delete(file)); } return p; },
    /** пришёл ответ; true — это был файл */ took: (m: any) => { if (!m.file) return false; const [ok, no] = wait.get(m.file)!; wait.delete(m.file); if (m.error) no(Error(m.error)); else ok(m.json); return true; },
  };
}
/** ответить потоку, что просит файл; true — просил файл */
export const giveFile = (w: Worker, m: any, get: (file: string) => Promise<any>) => { if (!m.file) return false; get(m.file).then(json => w.postMessage({ file: m.file, json }), e => w.postMessage({ file: m.file, error: String(e?.message ?? e) })); return true; };
