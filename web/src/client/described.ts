import { type ClientFailure, clientFailure } from './failure.ts';

/** What a host said of a profile, or why it could not. */
export type Description<Iface> = {
  /** The profile as the page sees it; null until the host describes it. */
  iface: Iface | null;
  /** Why the host could not describe the profile. */
  describeFailure: ClientFailure | null;
};

export type Describing<Iface> = { describe: (signal?: AbortSignal) => Promise<Iface> };

/**
 * Asks a transport what it describes, once, while someone follows. A new transport is asked too,
 * and what the last one said stays until it answers, so swapping one in (a recompiled profile)
 * changes the page in place instead of blanking it to a spinner.
 */
export class Describer<Iface> {
  #transport: Describing<Iface>;
  #asking: AbortController | null = null;
  #asked = false;
  #followed = false;
  readonly #tell: (description: Description<Iface>) => void;

  constructor(transport: Describing<Iface>, tell: (description: Description<Iface>) => void) {
    this.#transport = transport;
    this.#tell = tell;
  }

  follow = (followed: boolean): void => {
    this.#followed = followed;
    if (followed) {
      this.#ask();
      return;
    }
    if (!this.#asking) return;
    this.#asking.abort();
    this.#asking = null;
    this.#asked = false;
  };

  setTransport(transport: Describing<Iface>): void {
    if (transport === this.#transport) return;
    this.#transport = transport;
    this.#asking?.abort();
    this.#asking = null;
    this.#asked = false;
    if (this.#followed) this.#ask();
  }

  #ask(): void {
    if (this.#asked) return;
    this.#asked = true;
    const asking = new AbortController();
    this.#asking = asking;
    const settle = (description: Description<Iface>) => {
      if (asking.signal.aborted) return;
      this.#asking = null;
      this.#tell(description);
    };
    this.#transport.describe(asking.signal).then(
      (iface) => settle({ iface, describeFailure: null }),
      (err: unknown) => settle({ iface: null, describeFailure: clientFailure(err) }),
    );
  }
}
