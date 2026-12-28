/** State that a view reads and follows: what each controller of this package keeps its own in. */
export class Store<State> {
  #state: State;
  readonly #listeners = new Set<() => void>();
  /** Told when the first listener comes and when the last one goes. */
  readonly #onFollowed: ((followed: boolean) => void) | undefined;

  constructor(state: State, onFollowed?: (followed: boolean) => void) {
    this.#state = state;
    this.#onFollowed = onFollowed;
  }

  get = (): State => this.#state;

  subscribe = (listener: () => void): (() => void) => {
    // why: One function given twice is two listeners, and each leaves on its own.
    const heard = () => listener();
    this.#listeners.add(heard);
    if (this.#listeners.size === 1) this.#onFollowed?.(true);
    return () => {
      if (this.#listeners.delete(heard) && this.#listeners.size === 0) this.#onFollowed?.(false);
    };
  };

  /** Puts `change` over the state and tells the listeners, unless nothing in it is new. */
  set(change: Partial<State>): void {
    const next = { ...this.#state, ...change };
    const keys = Object.keys(change) as (keyof State)[];
    if (keys.every((key) => Object.is(this.#state[key], next[key]))) return;
    this.#state = next;
    for (const listener of [...this.#listeners]) listener();
  }
}
