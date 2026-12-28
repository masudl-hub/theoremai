/** @module `URL` and `URLSearchParams`, as the URL standard has them. */

import { encodeUtf8 } from './bytes.ts';
import { hostOf, percentDecode, percentEncode } from './url-host.ts';

/** The ports a scheme needs no word of; these schemes are the special ones. */
const PORTS: Record<string, number | null> = {
  'ftp:': 21,
  'file:': null,
  'http:': 80,
  'https:': 443,
  'ws:': 80,
  'wss:': 443,
};
const isSpecial = (scheme: string) => Object.hasOwn(PORTS, scheme);

const FRAGMENT = ' "<>`';
const QUERY = ' "#<>';
const PATH = `${QUERY}?^\`{}`;
const USER = `${PATH}/:;=@[\\]|`;

const DRIVE = /^[A-Za-z][:|]$/;
const DRIVE_FIRST = /^[A-Za-z][:|](?:[/\\]|$)/;
const UP = /^(?:\.|%2e){2}$/i;
const HERE = /^(?:\.|%2e)$/i;

type Parts = {
  /** With its colon. */
  scheme: string;
  username: string;
  password: string;
  host: string | null;
  port: number | null;
  /** A list, or one text for a URL such as `mailto:` or `data:`. */
  path: string[] | string;
  query: string | null;
  fragment: string | null;
};

class NotURL extends Error {}

/** The place in `text` of the first of `chars`, else its end. */
function until(text: string, chars: string): number {
  for (let at = 0; at < text.length; at++) if (chars.includes(text[at])) return at;
  return text.length;
}

/** Splits `text` at the first `mark`; undefined when it has none. */
function cut(text: string, mark: string): [string, string | undefined] {
  const at = text.indexOf(mark);
  return at < 0 ? [text, undefined] : [text.slice(0, at), text.slice(at + 1)];
}

function shorten(url: Parts): void {
  if (typeof url.path === 'string') return;
  const drive = url.scheme === 'file:' && url.path.length === 1 && /^[A-Za-z]:$/.test(url.path[0]);
  if (!drive) url.path.pop();
}

/** Adds the segments of `text` to the path the URL has. */
function readPath(url: Parts, text: string): void {
  if (typeof url.path === 'string') return;
  const segments = text.split(isSpecial(url.scheme) ? /[/\\]/ : '/');
  segments.forEach((segment, index) => {
    const last = index === segments.length - 1;
    if (UP.test(segment)) shorten(url);
    if (UP.test(segment) || HERE.test(segment)) {
      if (last) (url.path as string[]).push('');
      return;
    }
    const drive = url.scheme === 'file:' && url.path.length === 0 && DRIVE.test(segment);
    (url.path as string[]).push(drive ? `${segment[0]}:` : percentEncode(segment, PATH));
  });
}

/** Reads the path after a host. */
function readPathStart(url: Parts, text: string): void {
  const slash = text[0] === '/' || (text[0] === '\\' && isSpecial(url.scheme));
  if (text === '' && !isSpecial(url.scheme)) return;
  readPath(url, slash ? text.slice(1) : text);
}

function readPort(url: Parts, digits: string): void {
  if (!/^\d*$/.test(digits)) throw new NotURL();
  const port = Number(digits);
  if (port > 65535) throw new NotURL();
  url.port = digits === '' || PORTS[url.scheme] === port ? null : port;
}

function readAuthority(url: Parts, text: string): void {
  const special = isSpecial(url.scheme);
  const end = until(text, special ? '/\\' : '/');
  let authority = text.slice(0, end);
  const at = authority.lastIndexOf('@');
  if (at >= 0) {
    const [username, password] = cut(authority.slice(0, at), ':');
    url.username = percentEncode(username, USER);
    url.password = percentEncode(password ?? '', USER);
    authority = authority.slice(at + 1);
    if (authority === '') throw new NotURL();
  }
  const colon = authority.indexOf(':', authority[0] === '[' ? until(authority, ']') : 0);
  const host = colon < 0 ? authority : authority.slice(0, colon);
  if (host === '' && (special || colon >= 0)) throw new NotURL();
  url.host = readHost(host, special);
  if (colon >= 0) readPort(url, authority.slice(colon + 1));
  readPathStart(url, text.slice(end));
}

function readHost(text: string, special: boolean): string {
  const host = hostOf(text, special);
  if (host === undefined) throw new NotURL();
  return host;
}

function readFile(url: Parts, text: string, base: Parts | undefined): void {
  url.host = '';
  if (/^[/\\]{2}/.test(text)) {
    const rest = text.slice(2);
    const end = until(rest, '/\\');
    if (DRIVE.test(rest.slice(0, end))) {
      readPath(url, rest);
      return;
    }
    if (end > 0) url.host = readHost(rest.slice(0, end), true);
    if (url.host === 'localhost') url.host = '';
    readPathStart(url, rest.slice(end));
    return;
  }
  if (/^[/\\]/.test(text)) {
    const rest = text.slice(1);
    if (base) {
      url.host = base.host;
      const first = base.path[0];
      if (!DRIVE_FIRST.test(rest) && /^[A-Za-z]:$/.test(first ?? '')) url.path = [first];
    }
    readPath(url, rest);
    return;
  }
  if (!base) {
    readPath(url, text);
    return;
  }
  url.host = base.host;
  // why: A drive letter starts a path of its own, on no host the base names.
  if (DRIVE_FIRST.test(text)) {
    readPath(url, text);
    return;
  }
  readBeside(url, text, base);
}

/** Reads a path that starts where the base's last segment does. */
function readBeside(url: Parts, text: string, base: Parts): void {
  url.path = [...base.path];
  if (text === '') {
    url.query ??= base.query;
    return;
  }
  shorten(url);
  readPath(url, text);
}

function readRelative(url: Parts, text: string, base: Parts): void {
  const slashes = isSpecial(url.scheme) ? /^[/\\]{2,}/ : /^\/{2}/;
  const lead = slashes.exec(text)?.[0];
  if (lead) {
    readAuthority(url, text.slice(lead.length));
    return;
  }
  url.username = base.username;
  url.password = base.password;
  url.host = base.host;
  url.port = base.port;
  if (until(text, isSpecial(url.scheme) ? '/\\' : '/') === 0 && text !== '') {
    readPath(url, text.slice(1));
    return;
  }
  readBeside(url, text, base);
}

/** Reads what comes after the scheme the text names. */
function readAfterScheme(url: Parts, text: string, base: Parts | undefined): void {
  if (url.scheme === 'file:') {
    readFile(url, text, base?.scheme === 'file:' ? base : undefined);
    return;
  }
  if (isSpecial(url.scheme)) {
    if (base?.scheme === url.scheme && !/^\/\//.test(text)) {
      readRelative(url, text, base);
      return;
    }
    readAuthority(url, text.replace(/^[/\\]+/, ''));
    return;
  }
  if (text.startsWith('//')) {
    readAuthority(url, text.slice(2));
    return;
  }
  if (text.startsWith('/')) {
    readPath(url, text.slice(1));
    return;
  }
  // why: A space at the end would be lost when the URL's text is read again.
  const ends = url.query !== null || url.fragment !== null;
  url.path = percentEncode(ends ? text.replace(/ $/, '%20') : text, '');
}

/** The characters a URL's text loses at its ends: controls and spaces. */
function trim(text: string): string {
  let from = 0;
  let to = text.length;
  while (from < to && text.charCodeAt(from) <= 0x20) from++;
  while (to > from && text.charCodeAt(to - 1) <= 0x20) to--;
  return text.slice(from, to).replace(/[\t\n\r]/g, '');
}

function parse(input: string, base: Parts | undefined): Parts {
  const [beforeFragment, fragment] = cut(trim(input), '#');
  const [text, query] = cut(beforeFragment, '?');
  const scheme = /^[A-Za-z][A-Za-z0-9+\-.]*:/.exec(text)?.[0];
  const url: Parts = {
    scheme: scheme?.toLowerCase() ?? base?.scheme ?? '',
    username: '',
    password: '',
    host: null,
    port: null,
    path: [],
    query: null,
    fragment: fragment === undefined ? null : percentEncode(fragment, FRAGMENT),
  };
  if (query !== undefined) {
    url.query = percentEncode(query, isSpecial(url.scheme) ? `${QUERY}'` : QUERY);
  }
  if (scheme) readAfterScheme(url, text.slice(scheme.length), base);
  else if (!base) throw new NotURL();
  else if (typeof base.path === 'string') {
    if (text !== '' || query !== undefined || fragment === undefined) throw new NotURL();
    return { ...base, fragment: url.fragment };
  } else if (base.scheme === 'file:') readFile(url, text, base);
  else readRelative(url, text, base);
  return url;
}

function tryParse(url: unknown, base?: unknown): Parts | undefined {
  try {
    return parse(String(url), base === undefined ? undefined : parse(String(base), undefined));
  } catch (err) {
    if (err instanceof NotURL) return undefined;
    throw err;
  }
}

function pathText({ path, host }: Parts): string {
  if (typeof path === 'string') return path;
  const text = path.map((segment) => `/${segment}`).join('');
  // why: Without this the text would be read again as one with a host.
  return host === null && path.length > 1 && path[0] === '' ? `/.${text}` : text;
}

/** The URL of a text. Only `hash` and `search` can be set; the client sets no other part. */
export class URL {
  readonly #url: Parts;
  readonly #params: URLSearchParams;

  constructor(url: unknown, base?: unknown) {
    const read = tryParse(url, base);
    if (!read) throw new TypeError(`Invalid URL: '${url}'`);
    this.#url = read;
    this.#params = URLSearchParams.of(read.query ?? '', (query) => {
      read.query = query || null;
    });
  }

  static canParse(url: unknown, base?: unknown): boolean {
    return tryParse(url, base) !== undefined;
  }

  static parse(url: unknown, base?: unknown): URL | null {
    return URL.canParse(url, base) ? new URL(url, base) : null;
  }

  get protocol(): string {
    return this.#url.scheme;
  }

  get username(): string {
    return this.#url.username;
  }

  get password(): string {
    return this.#url.password;
  }

  get hostname(): string {
    return this.#url.host ?? '';
  }

  get port(): string {
    return String(this.#url.port ?? '');
  }

  get host(): string {
    return this.#url.port === null ? this.hostname : `${this.hostname}:${this.port}`;
  }

  get origin(): string {
    if (this.protocol === 'blob:') {
      const inner = tryParse(this.pathname);
      const web = inner?.scheme === 'http:' || inner?.scheme === 'https:';
      return web ? new URL(this.pathname).origin : 'null';
    }
    const known = isSpecial(this.protocol) && this.protocol !== 'file:';
    return known ? `${this.protocol}//${this.host}` : 'null';
  }

  get pathname(): string {
    return typeof this.#url.path === 'string'
      ? this.#url.path
      : this.#url.path.map((segment) => `/${segment}`).join('');
  }

  get search(): string {
    return this.#url.query ? `?${this.#url.query}` : '';
  }

  set search(text: string) {
    const query = String(text)
      .replace(/^\?/, '')
      .replace(/[\t\n\r]/g, '');
    const unsafe = isSpecial(this.protocol) ? `${QUERY}'` : QUERY;
    this.#url.query = text === '' ? null : percentEncode(query, unsafe);
    this.#params.reread(this.#url.query ?? '');
  }

  get searchParams(): URLSearchParams {
    return this.#params;
  }

  get hash(): string {
    return this.#url.fragment ? `#${this.#url.fragment}` : '';
  }

  set hash(text: string) {
    const fragment = String(text)
      .replace(/^#/, '')
      .replace(/[\t\n\r]/g, '');
    this.#url.fragment = text === '' ? null : percentEncode(fragment, FRAGMENT);
  }

  get href(): string {
    const { scheme, username, password, host, query, fragment } = this.#url;
    const user = username || password ? `${username}${password ? `:${password}` : ''}@` : '';
    const authority = host === null ? '' : `//${user}${this.host}`;
    const search = query === null ? '' : `?${query}`;
    const hash = fragment === null ? '' : `#${fragment}`;
    return `${scheme}${authority}${pathText(this.#url)}${search}${hash}`;
  }

  toString(): string {
    return this.href;
  }

  toJSON(): string {
    return this.href;
  }

  get [Symbol.toStringTag](): string {
    return 'URL';
  }
}

/** A name or a value as a form sends it: a space is `+`. */
function formEncode(text: string): string {
  return Array.from(encodeUtf8(text), (byte) => {
    const char = String.fromCharCode(byte);
    if (/[A-Za-z0-9*\-._]/.test(char)) return char;
    return char === ' ' ? '+' : `%${byte.toString(16).toUpperCase().padStart(2, '0')}`;
  }).join('');
}

function formDecode(query: string): [string, string][] {
  return query
    .split('&')
    .filter((part) => part !== '')
    .map((part) => {
      const [name, value = ''] = cut(part.replaceAll('+', ' '), '=');
      return [percentDecode(name), percentDecode(value)];
    });
}

/** A text whose halves of a surrogate pair have become U+FFFD. */
const whole = (value: unknown) => String(value).toWellFormed();

function pairsOf(init: unknown): [string, string][] {
  if (typeof init !== 'object' || init === null) return formDecode(String(init).replace(/^\?/, ''));
  if (!(Symbol.iterator in init)) {
    return Object.entries(init).map(([name, value]) => [whole(name), whole(value)]);
  }
  return Array.from(init as Iterable<Iterable<unknown>>, (pair) => {
    const both = [...pair];
    if (both.length !== 2) throw new TypeError('A parameter is a name and a value');
    return [whole(both[0]), whole(both[1])];
  });
}

export class URLSearchParams {
  #pairs: [name: string, value: string][];
  #changed: (query: string) => void = () => {};

  constructor(init: unknown = '') {
    this.#pairs = pairsOf(init);
  }

  /** The parameters of a URL, which hears each change. */
  static of(query: string, changed: (query: string) => void): URLSearchParams {
    const params = new URLSearchParams();
    params.reread(query);
    params.#changed = changed;
    return params;
  }

  reread(query: string): void {
    this.#pairs = formDecode(query);
  }

  get size(): number {
    return this.#pairs.length;
  }

  append(name: unknown, value: unknown): void {
    this.#pairs.push([whole(name), whole(value)]);
    this.#changed(String(this));
  }

  delete(name: unknown, value?: unknown): void {
    this.#pairs = this.#pairs.filter((pair) => !this.#is(pair, name, value));
    this.#changed(String(this));
  }

  #is([held, kept]: [string, string], name: unknown, value: unknown): boolean {
    return held === whole(name) && (value === undefined || kept === whole(value));
  }

  get(name: unknown): string | null {
    return this.#pairs.find(([held]) => held === whole(name))?.[1] ?? null;
  }

  getAll(name: unknown): string[] {
    return this.#pairs.filter(([held]) => held === whole(name)).map(([, value]) => value);
  }

  has(name: unknown, value?: unknown): boolean {
    return this.#pairs.some((pair) => this.#is(pair, name, value));
  }

  set(name: unknown, value: unknown): void {
    const at = this.#pairs.findIndex(([held]) => held === whole(name));
    if (at < 0) {
      this.append(name, value);
      return;
    }
    this.#pairs = this.#pairs.filter(([held], index) => held !== whole(name) || index === at);
    this.#pairs[at] = [whole(name), whole(value)];
    this.#changed(String(this));
  }

  sort(): void {
    this.#pairs.sort(([a], [b]) => (a < b ? -1 : Number(a > b)));
    this.#changed(String(this));
  }

  forEach(
    run: (value: string, name: string, params: URLSearchParams) => void,
    self?: unknown,
  ): void {
    for (const [name, value] of this) run.call(self, value, name, this);
  }

  *entries(): Generator<[string, string], void, void> {
    for (let at = 0; at < this.#pairs.length; at++) yield [...this.#pairs[at]];
  }

  *keys(): Generator<string, void, void> {
    for (const [name] of this.entries()) yield name;
  }

  *values(): Generator<string, void, void> {
    for (const [, value] of this.entries()) yield value;
  }

  [Symbol.iterator](): Generator<[string, string], void, void> {
    return this.entries();
  }

  toString(): string {
    return this.#pairs.map(([name, value]) => `${formEncode(name)}=${formEncode(value)}`).join('&');
  }

  get [Symbol.toStringTag](): string {
    return 'URLSearchParams';
  }
}
