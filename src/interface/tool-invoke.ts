import {
  cloneTurnToolSnapshot,
  declareTurnTools,
  removeTurnTools,
  toolListSteps,
} from '../kernel/tools/resolve.ts';
import type { ToolId, TurnEvent, TurnToolSnapshot } from '../kernel/types.ts';
import { findLast } from '../kernel/util/find-last.ts';

/**
 * The ids of the tools put on the model's list, after `events` changed `from` in order: a loader's
 * `loaded` and a stage's `tools.loaded` add, and a stage's `tools.unloaded` takes off.
 */
function promotedToolIdsFromEvents(
  events: readonly TurnEvent[],
  from: readonly ToolId[] = [],
): ToolId[] {
  const ids = new Set<ToolId>(from);
  for (const { loaded, unloaded } of toolListSteps(events)) {
    for (const id of loaded) ids.add(id);
    for (const id of unloaded) ids.delete(id);
  }
  return [...ids];
}

/**
 * `snapshot` after the tool list changes in `events`, for a host that sends the snapshot a call
 * opened with to each run. A tool the snapshot does not grant is left out. An added provider tool is
 * not in the events, so it is not added here.
 */
function toolSnapshotAfterEvents(
  snapshot: TurnToolSnapshot,
  events: readonly TurnEvent[],
): TurnToolSnapshot {
  const next = cloneTurnToolSnapshot(snapshot);
  for (const { declared, unloaded } of toolListSteps(events)) {
    declareTurnTools(
      next,
      declared.filter((wire) => next.gated.includes(wire.name)),
    );
    removeTurnTools(next, unloaded);
  }
  return next;
}

/** The tool snapshot on the last `done` event that carries one, which only a turn stopped on a tool or gate does. */
function toolSnapshotFromEvents(events: readonly TurnEvent[]): TurnToolSnapshot | undefined {
  const done = findLast(events, holdsSnapshot);
  return done?.type === 'done' ? done.tools : undefined;
}

// why: Only a `done` that stopped on `tool` or `gate` carries one (`DoneEvent`).
const holdsSnapshot = (event: TurnEvent) => event.type === 'done' && event.tools !== undefined;

/** What a reply that goes on after a pause carries into its next run. */
export type ReplyCarried = { promoted: ToolId[]; stepsTaken: number };

/**
 * What a paused reply holds: the list it paused with, as its calls have changed it since, and the
 * steps its last run counted.
 */
function replyCarriedFromEvents(events: readonly TurnEvent[]): ReplyCarried {
  const paused = events.map(holdsSnapshot).lastIndexOf(true);
  const done = findLast(events, (event) => event.type === 'done' && event.steps !== undefined);
  return {
    promoted: promotedToolIdsFromEvents(
      events.slice(paused + 1),
      toolSnapshotFromEvents(events)?.visible,
    ),
    stepsTaken: done?.type === 'done' ? (done.steps ?? 0) : 0,
  };
}

export {
  promotedToolIdsFromEvents,
  replyCarriedFromEvents,
  toolSnapshotAfterEvents,
  toolSnapshotFromEvents,
};
