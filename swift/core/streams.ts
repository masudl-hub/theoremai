/** @module `ReadableStream` with its default reader, as the Streams standard has it. No `tee`, `pipeTo` or byte reader. */

export type Result<Chunk> = { done: false; value: Chunk } | { done: true; value: undefined };
type Waiting<Chunk> = { resolve: (result: Result<Chunk>) => void; reject: (err: unknown) => void };

export type StreamSource<Chunk> = {
  start?(controller: StreamController<Chunk>): unknown;
  /** Asked for more each time the queue is empty. */
  pull?(controller: StreamController<Chunk>): unknown;
  cancel?(reason: unknown): unknown;
};

export type StreamController<Chunk> = {
  enqueue(chunk: Chunk): void;
  close(): void;
  error(reason: unknown): void;
};

/** What a stream and its reader share. */
export class Channel<Chunk> {
  readonly #source: StreamSource<Chunk>;
  readonly #controller: StreamController<Chunk>;
  readonly #queue: Chunk[] = [];
  #waiting: Waiting<Chunk>[] = [];
  #state: 'readable' | 'closed' | 'errored' = 'readable';
  /** The source closed it, but chunks are still to be read. */
  #closing = false;
  #error: unknown;
  #pulling = false;
  #pullAgain = false;
  #started = false;
  readonly closed = Promise.withResolvers<undefined>();
  readUsed = false;

  constructor(source: StreamSource<Chunk>) {
    this.#source = source;
    // why: A stream whose error nobody waits for is no unhandled rejection.
    this.closed.promise.catch(() => {});
    this.#controller = {
      enqueue: (chunk) => this.#enqueue(chunk),
      close: () => this.#close(),
      error: (reason) => this.#fail(reason),
    };
    const started = source.start?.(this.#controller);
    Promise.resolve(started).then(
      () => {
        this.#started = true;
        this.#pull();
      },
      (err) => this.#fail(err),
    );
  }

  #enqueue(chunk: Chunk): void {
    if (this.#closing || this.#state !== 'readable') {
      throw new TypeError('The stream takes no more chunks: it is closed or has failed');
    }
    const reader = this.#waiting.shift();
    if (reader) reader.resolve({ done: false, value: chunk });
    else this.#queue.push(chunk);
    this.#pull();
  }

  #close(): void {
    if (this.#closing || this.#state !== 'readable') {
      throw new TypeError('The stream cannot close: it is closed or has failed');
    }
    this.#closing = true;
    if (this.#queue.length === 0) this.#finish();
  }

  #finish(): void {
    this.#state = 'closed';
    for (const { resolve } of this.#waiting) resolve({ done: true, value: undefined });
    this.#waiting = [];
    this.closed.resolve(undefined);
  }

  #fail(reason: unknown): void {
    if (this.#state !== 'readable') return;
    this.#state = 'errored';
    this.#error = reason;
    this.#queue.length = 0;
    for (const { reject } of this.#waiting) reject(reason);
    this.#waiting = [];
    this.closed.reject(reason);
  }

  #pull(): void {
    const wants = this.#waiting.length > 0 || this.#queue.length === 0;
    if (!this.#source.pull || !this.#started || this.#closing || !wants) return;
    if (this.#state !== 'readable') return;
    if (this.#pulling) {
      this.#pullAgain = true;
      return;
    }
    this.#pulling = true;
    new Promise((resolve) => resolve(this.#source.pull?.(this.#controller))).then(
      () => {
        this.#pulling = false;
        if (!this.#pullAgain) return;
        this.#pullAgain = false;
        this.#pull();
      },
      (err) => this.#fail(err),
    );
  }

  read(): Promise<Result<Chunk>> {
    this.readUsed = true;
    if (this.#state === 'errored') return Promise.reject(this.#error);
    if (this.#queue.length > 0) {
      const value = this.#queue.shift() as Chunk;
      if (this.#closing && this.#queue.length === 0) this.#finish();
      else this.#pull();
      return Promise.resolve({ done: false, value });
    }
    if (this.#state === 'closed') return Promise.resolve({ done: true, value: undefined });
    return new Promise((resolve, reject) => {
      this.#waiting.push({ resolve, reject });
      this.#pull();
    });
  }

  async cancel(reason: unknown): Promise<undefined> {
    this.readUsed = true;
    if (this.#state === 'errored') throw this.#error;
    if (this.#state === 'closed') return;
    this.#queue.length = 0;
    this.#finish();
    await this.#source.cancel?.(reason);
  }

  /** Ends the reads that still wait, when their reader lets go of the stream. */
  release(reason: TypeError): void {
    for (const { reject } of this.#waiting) reject(reason);
    this.#waiting = [];
  }
}

const RELEASED = 'The reader has let go of its stream';

export class ReadableStreamDefaultReader<Chunk> {
  #channel: Channel<Chunk> | undefined;
  readonly #letGo: () => void;
  readonly #released = Promise.withResolvers<undefined>();
  #closed: Promise<undefined>;

  constructor(channel: Channel<Chunk>, letGo: () => void) {
    this.#channel = channel;
    this.#letGo = letGo;
    this.#closed = Promise.race([channel.closed.promise, this.#released.promise]);
    this.#closed.catch(() => {});
  }

  get closed(): Promise<undefined> {
    return this.#closed;
  }

  read(): Promise<Result<Chunk>> {
    return this.#channel?.read() ?? Promise.reject(new TypeError(RELEASED));
  }

  cancel(reason?: unknown): Promise<undefined> {
    return this.#channel?.cancel(reason) ?? Promise.reject(new TypeError(RELEASED));
  }

  releaseLock(): void {
    if (!this.#channel) return;
    this.#channel.release(new TypeError(RELEASED));
    this.#released.reject(new TypeError(RELEASED));
    // why: A reader that has let go says so even of a stream that had ended before.
    this.#closed = this.#released.promise;
    this.#channel = undefined;
    this.#letGo();
  }
}

export class ReadableStream<Chunk = unknown> {
  readonly #channel: Channel<Chunk>;
  #locked = false;

  constructor(source: StreamSource<Chunk> = {}) {
    this.#channel = new Channel(source);
  }

  /** Whether a chunk was read or the stream cancelled. */
  static used<Chunk>(stream: ReadableStream<Chunk>): boolean {
    return stream.#channel.readUsed;
  }

  get locked(): boolean {
    return this.#locked;
  }

  getReader(options?: { mode?: string }): ReadableStreamDefaultReader<Chunk> {
    if (options?.mode !== undefined) throw new TypeError('The stream has only the default reader');
    if (this.#locked) throw new TypeError('The stream is locked to a reader');
    this.#locked = true;
    return new ReadableStreamDefaultReader(this.#channel, () => {
      this.#locked = false;
    });
  }

  cancel(reason?: unknown): Promise<undefined> {
    if (this.#locked) return Promise.reject(new TypeError('The stream is locked to a reader'));
    return this.#channel.cancel(reason);
  }

  async *values(): AsyncGenerator<Chunk, void, void> {
    const reader = this.getReader();
    let over = false;
    try {
      for (;;) {
        const { done, value } = await reader.read().catch((err) => {
          over = true;
          throw err;
        });
        if (done) {
          over = true;
          return;
        }
        yield value;
      }
    } finally {
      const cancelled = over ? undefined : reader.cancel();
      reader.releaseLock();
      await cancelled;
    }
  }

  [Symbol.asyncIterator](): AsyncGenerator<Chunk, void, void> {
    return this.values();
  }
}
