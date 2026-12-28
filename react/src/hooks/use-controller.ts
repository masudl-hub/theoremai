import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from 'react';

/** What every controller of `@theoremjs/web/client` offers a view. */
export type Controller<State, Options> = {
  getState: () => State;
  subscribe: (listener: () => void) => () => void;
  update: (options: Options) => void;
};

// why: Options reach the controller before the browser paints; a server render runs no effects.
const useOptionsEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/**
 * One controller for as long as the component lives, given each render's options, with its state.
 * `release` stops what it runs when the component goes.
 */
export function useController<State, Options, Made>(
  create: (options: Options) => Controller<State, Options> & Made,
  options: Options,
  release?: (controller: Controller<State, Options> & Made) => void,
): readonly [Controller<State, Options> & Made, State] {
  const [controller] = useState(() => create(options));
  useOptionsEffect(() => controller.update(options));
  const state = useSyncExternalStore(
    controller.subscribe,
    controller.getState,
    controller.getState,
  );
  const [atEnd] = useState(() => release);
  useEffect(() => () => atEnd?.(controller), [controller, atEnd]);
  return [controller, state];
}
