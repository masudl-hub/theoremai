/** @module `WebSocket` over the host's sockets. */

import { Blob } from './blob.ts';
import { encodeUtf8, viewOf } from './bytes.ts';
import { Event, EventTarget, eventWith, Handler } from './events.ts';
import { DOMException } from './exception.ts';
import type { HostSocket, SocketEvents } from './host.ts';
import { URL } from './url.ts';

export type Sockets = {
  readonly baseUrl: string;
  openSocket(url: string, protocols: string[], events: SocketEvents): HostSocket;
};

const [CONNECTING, OPEN, CLOSING, CLOSED] = [0, 1, 2, 3];
const SCHEMES: Record<string, string> = {
  'http:': 'ws:',
  'https:': 'wss:',
  'ws:': 'ws:',
  'wss:': 'wss:',
};

function socketUrl(text: unknown, base: string): string {
  const url = URL.parse(text, base);
  const scheme = url && Object.hasOwn(SCHEMES, url.protocol) ? SCHEMES[url.protocol] : undefined;
  if (!url || !scheme || url.hash) {
    throw new DOMException(`'${text}' is not the URL of a socket`, 'SyntaxError');
  }
  return scheme + url.href.slice(url.protocol.length);
}

function protocolsOf(protocols: unknown): string[] {
  const list = Array.isArray(protocols) ? protocols.map(String) : [String(protocols)];
  const whole = list.every((one) => /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(one));
  if (!whole || new Set(list.map((one) => one.toLowerCase())).size < list.length) {
    throw new DOMException('A protocol of the socket is wrong or comes twice', 'SyntaxError');
  }
  return list;
}

/** The `WebSocket` class of a host. */
export function socketsOver(host: Sockets) {
  return class WebSocket extends EventTarget {
    static readonly CONNECTING = CONNECTING;
    static readonly OPEN = OPEN;
    static readonly CLOSING = CLOSING;
    static readonly CLOSED = CLOSED;
    readonly CONNECTING = CONNECTING;
    readonly OPEN = OPEN;
    readonly CLOSING = CLOSING;
    readonly CLOSED = CLOSED;

    readonly url: string;
    readonly #socket: HostSocket;
    readonly #handlers = {
      open: new Handler(this, 'open'),
      message: new Handler(this, 'message'),
      error: new Handler(this, 'error'),
      close: new Handler(this, 'close'),
    };
    #state = CONNECTING;
    #protocol = '';
    #binaryType: 'arraybuffer' | 'blob' = 'blob';

    constructor(url: unknown, protocols: unknown = []) {
      super();
      this.url = socketUrl(url, host.baseUrl);
      this.#socket = host.openSocket(this.url, protocolsOf(protocols), {
        opened: (protocol) => {
          if (this.#state !== CONNECTING) return;
          this.#state = OPEN;
          this.#protocol = protocol;
          this.dispatchEvent(new Event('open'));
        },
        text: (data) => this.#hear(data),
        bytes: (data) => this.#hear(this.#binaryType === 'blob' ? new Blob([data]) : data),
        closed: (code, reason, wasClean) => {
          if (this.#state === CLOSED) return;
          this.#state = CLOSED;
          if (!wasClean) this.dispatchEvent(new Event('error'));
          this.dispatchEvent(eventWith('close', { code, reason, wasClean }));
        },
      });
    }

    #hear(data: unknown): void {
      if (this.#state === OPEN) this.dispatchEvent(eventWith('message', { data }));
    }

    get readyState(): number {
      return this.#state;
    }

    get protocol(): string {
      return this.#protocol;
    }

    get extensions(): string {
      return '';
    }

    /** Always 0: the host does not tell what waits to be sent. */
    get bufferedAmount(): number {
      return 0;
    }

    get binaryType(): 'arraybuffer' | 'blob' {
      return this.#binaryType;
    }

    set binaryType(type: string) {
      if (type === 'arraybuffer' || type === 'blob') this.#binaryType = type;
    }

    get onopen() {
      return this.#handlers.open.get();
    }

    set onopen(handler: unknown) {
      this.#handlers.open.set(handler);
    }

    get onmessage() {
      return this.#handlers.message.get();
    }

    set onmessage(handler: unknown) {
      this.#handlers.message.set(handler);
    }

    get onerror() {
      return this.#handlers.error.get();
    }

    set onerror(handler: unknown) {
      this.#handlers.error.set(handler);
    }

    get onclose() {
      return this.#handlers.close.get();
    }

    set onclose(handler: unknown) {
      this.#handlers.close.set(handler);
    }

    send(data: unknown): void {
      if (this.#state === CONNECTING) {
        throw new DOMException('The socket is not open yet', 'InvalidStateError');
      }
      if (data instanceof Blob) throw new TypeError('Send the bytes of a Blob, not the Blob');
      if (this.#state !== OPEN) return;
      const bytes = viewOf(data);
      if (bytes) this.#socket.sendBytes(bytes.slice().buffer);
      else this.#socket.sendText(String(data));
    }

    close(code?: number, reason = ''): void {
      if (code !== undefined && code !== 1000 && !(code >= 3000 && code <= 4999)) {
        throw new DOMException(`${code} is not a code to close with`, 'InvalidAccessError');
      }
      if (encodeUtf8(String(reason)).length > 123) {
        throw new DOMException('The reason is longer than 123 bytes', 'SyntaxError');
      }
      if (this.#state >= CLOSING) return;
      this.#state = CLOSING;
      this.#socket.close(code, String(reason));
    }
  };
}
