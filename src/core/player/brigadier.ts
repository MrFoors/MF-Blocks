// Разбор команд, как Brigadier в игре: дерево слов и аргументов → что понято, где ошибка, что подсказать. Без браузера. Дерево — commands.ts
/** строка с местом чтения (StringReader) */
export class Reader {
  text: string; at: number;
  constructor(text: string, at = 0) { this.text = text; this.at = at; }
  can(n = 1) { return this.at + n <= this.text.length; }
  get peek() { return this.text[this.at]; }
  sees(c: string) { return this.text[this.at] === c; }
  get rest() { return this.text.slice(this.at); }
  private take(re: RegExp) { const from = this.at; while (this.can() && re.test(this.peek)) this.at++; return this.text.slice(from, this.at); }
  /** слово без кавычек */ word() { return this.take(/[\w.+-]/); }
  /** до пробела */ chunk() { return this.take(/[^ ]/); }
  /** слово или в кавычках: «\» экранирует (readString) */
  string() {
    const q = this.peek; if (q !== '"' && q !== "'") return this.word(); let s = ''; this.at++;
    for (; this.can(); this.at++) { let c = this.peek; if (c === q) { this.at++; return s; } if (c === '\\') { this.at++; c = this.peek; if (c !== q && c !== '\\') throw new Err('parsing.quote.escape', "Invalid escape sequence '\\%s' in quoted string", c ?? '').on(this); } s += c; }
    throw new Err('parsing.quote.expected.end', 'Unclosed quoted string').on(this);
  }
  /** имя игры без «minecraft:» (Identifier.read) */
  id() { const from = this.at; while (this.can() && /[a-z0-9_:/.-]/.test(this.peek)) this.at++; const s = this.text.slice(from, this.at); if (!/^([a-z0-9_.-]*:)?[a-z0-9_/.-]+$/.test(s)) { this.at = from; throw new Err('argument.id.invalid', 'Invalid ID').on(this); } return s.replace(/^minecraft:/, ''); }
  number(kind: 'int' | 'double' | 'float'): number {
    const from = this.at, s = this.take(/[\d.-]/); if (!s) throw new Err(`parsing.${kind}.expected`, 'Expected ' + kind).on(this);
    if (!(kind === 'int' ? /^-?\d+$/ : /^-?(\d+\.?\d*|\.\d+)$/).test(s) || kind === 'int' && Math.abs(+s) > 2147483648) { this.at = from; throw new Err(`parsing.${kind}.invalid`, `Invalid ${kind} '%s'`, s).on(this); } return +s;
  }
  bool() { const from = this.at, s = this.word(); if (!s) throw new Err('parsing.bool.expected', 'Expected boolean').on(this); if (s !== 'true' && s !== 'false') { this.at = from; throw new Err('parsing.bool.invalid', "Invalid boolean, expected 'true' or 'false' but found '%s'", s).on(this); } return s === 'true'; }
}
/** ошибка команды: ключ перевода, запасной текст, слова; text и at — где в строке */
export class Err extends Error {
  key: string; def: string; args: unknown[]; text?: string; at = -1;
  constructor(key: string, def: string, ...args: unknown[]) { super(key); this.key = key; this.def = def; this.args = args; }
  on(r: Reader) { this.text = r.text; this.at = r.at; return this; }
  /** до десяти букв перед ошибкой и метка «здесь» (getContext) */ get around() { return this.text === undefined ? null : (this.at > 10 ? '...' : '') + this.text.slice(Math.max(0, this.at - 10), this.at) + '<--[HERE]'; }
}
/** что знает тот, кто пишет: куда смотрит (для координат) */
export type Source = { look?(): number[] | null, /** блок под взглядом */ block?(): number[] | null, /** как зовут игрока */ name?: string };
export type Arg = { read(r: Reader): unknown; /** подсказки к тому, что уже набрано; from — с какой буквы их ставить */ hint?(rest: string, src: Source): { from?: number, list: string[] } };
export type Node = { name: string; arg?: Arg; kids: Node[]; /** имя действия, если команду можно закончить здесь */ run?: string; /** работает, но не подсказывается */ quiet?: boolean, /** то же, что команда с этим именем (redirect) */ same?: string };
export const lit = (name: string, run?: string, ...kids: Node[]): Node => ({ name, run, kids }), arg = (name: string, a: Arg, run?: string, ...kids: Node[]): Node => ({ name, arg: a, run, kids });
type Step = { node: Node, from: number, to: number, value: unknown };
export type Parsed = { steps: Step[], r: Reader, errors: Map<Node, Err>, root: Node, from: number };

const full = (p: Parsed) => p.r.can() ? 1 : 0;
export function parse(root: Node, text: string, from = 1): Parsed {
  const walk = (node: Node, r: Reader, steps: Step[]): Parsed => {
    const errors = new Map<Node, Err>(), good: Parsed[] = [], word = new Reader(text, r.at).chunk(), own = node.kids.find(k => !k.arg && k.name === word); // слово совпало — аргументы уже не пробуются
    for (const k of own ? [own] : node.kids.filter(k => k.arg)) {
      const q = new Reader(text, r.at); let value: unknown = null;
      try { if (k.arg) value = k.arg.read(q); else q.at += k.name.length; if (q.can() && q.peek !== ' ') throw new Err('command.expected.separator', 'Expected whitespace to end one argument, but found trailing data').on(q); } catch (e) { if (!(e instanceof Err)) throw e; errors.set(k, e); continue; }
      const now = [...steps, { node: k, from: r.at, to: q.at, value }]; if (q.can(2)) { q.at++; good.push(walk(k, q, now)); } else good.push({ steps: now, r: q, errors: new Map(), root, from });
    }
    if (good.length) return good.sort((a, b) => full(a) - full(b) || (a.errors.size ? 1 : 0) - (b.errors.size ? 1 : 0))[0]; return { steps, r, errors, root, from };
  };
  return walk(root, new Reader(text, from), []);
}
/** почему строка не команда (Commands.getParseException) */
export function wrong(p: Parsed): Err | null {
  if (p.r.can()) return p.errors.size === 1 ? [...p.errors.values()][0] : p.steps.length ? new Err('command.unknown.argument', 'Incorrect argument for command').on(p.r) : unknown(p.r);
  return p.steps.at(-1)?.node.run ? null : unknown(p.r);
}
const unknown = (r: Reader) => new Err('command.unknown.command', 'Unknown or incomplete command, see below for error').on(r);

/** узел, чьи продолжения сейчас пишутся, и с какой буквы (findSuggestionContext) */
function place(p: Parsed, cursor: number): { node: Node, from: number } {
  const last = p.steps.at(-1); if (!last) return { node: p.root, from: p.from }; if (last.to < cursor) return { node: last.node, from: last.to + 1 };
  let prev = p.root; for (const s of p.steps) { if (s.from <= cursor && cursor <= s.to) return { node: prev, from: s.from }; prev = s.node; } return { node: prev, from: p.from };
}
export type Hint = { from: number, text: string };
/** подсказки к строке до курсора */
export function hints(p: Parsed, cursor: number, src: Source = {}): Hint[] {
  const { node, from } = place(p, cursor), start = Math.min(from, cursor), text = p.r.text.slice(0, cursor), rest = text.slice(start), out: Hint[] = [];
  for (const k of node.kids) { if (k.quiet) continue; const h = k.arg ? k.arg.hint?.(rest, src) : { list: k.name.startsWith(rest.toLowerCase()) ? [k.name] : [], from: 0 }; if (!h) continue; const at = start + (h.from ?? 0); for (const t of h.list) if (t !== text.slice(at)) out.push({ from: at, text: t }); }
  const low = Math.min(...out.map(h => h.from)), seen = new Set<string>(); // у всех одно начало, по алфавиту, без повторов (Suggestions.create)
  return out.map(h => ({ from: low, text: text.slice(low, h.from) + h.text })).filter(h => !seen.has(h.text) && seen.add(h.text)).sort((a, b) => a.text.toLowerCase() < b.text.toLowerCase() ? -1 : 1);
}
const own = (n: Node) => n.arg ? `<${n.name}>` : n.name;
/** строка справки об узле (getSmartUsage): «time (add|query|set)» */
export function smart(n: Node, opt = false, deep = false): string {
  const self = opt ? `[${own(n)}]` : own(n), more = !!n.run; if (deep || !n.kids.length) return self; if (n.same) return `${self} -> ${n.same}`; if (n.kids.length === 1) return self + ' ' + smart(n.kids[0], more, more);
  const all = new Set(n.kids.map(k => smart(k, more, true))); if (all.size === 1) { const [u] = all; return self + ' ' + (more ? `[${u}]` : u); } return `${self} ${more ? '[' : '('}${n.kids.map(own).join('|')}${more ? ']' : ')'}`;
}
/** что писать дальше: «<location>», «<value> [<duration>]» — и с какой буквы (getSmartUsage) */
export function usage(p: Parsed, cursor: number): { from: number, lines: string[] } {
  const { node, from } = place(p, cursor); return { from, lines: node.kids.filter(k => k.arg && !k.quiet).map(k => smart(k, !!node.run, false)) };
}
