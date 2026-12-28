import { TheoremError } from '../../guardrails/error.ts';
import type { ToolListRequest } from '../stages.ts';
import { toolPathProblem } from '../system-lines.ts';
import type { ToolListChange, TurnEvent } from '../turn-events.ts';
import type {
  ModelId,
  ModelProfile,
  Profile,
  ProfileToolsSpec,
  ToolId,
  TurnRequest,
} from '../types.ts';
import { isRecord } from '../util/record.ts';
import { inputSchemaForModel } from './model-view.ts';
import type { ToolRegistry } from './registry.ts';
import type {
  PromoteLoadedResult,
  RegisteredTool,
  ToolFailure,
  TurnToolSnapshot,
  WireFunctionTool,
} from './types.ts';

/** Callable by the host: registered, and not a provider-run builtin. */
function isExecutable(tools: ToolRegistry, id: ToolId): boolean {
  const tool = tools.get(id);
  return tool !== undefined && tool.type !== 'builtin';
}

export function pathMatches(catalogPaths?: string[], turnPath?: string): boolean {
  if (!catalogPaths || catalogPaths.includes('*')) {
    return true;
  }
  if (!turnPath) {
    return false;
  }
  return catalogPaths.includes(turnPath);
}

export function applyBuiltinMutualExclusions(tools: ToolRegistry, requested: string[]): string[] {
  return requested.filter((id) => {
    const tool = tools.get(id);
    if (tool?.type !== 'builtin') {
      return true;
    }
    const conflicts = tool.conflictsWith ?? [];
    return !conflicts.some((other) => requested.includes(other));
  });
}

export function profileToolAllow(profile: Profile): readonly ToolId[] {
  return 'tools' in profile ? profile.tools.allow : [];
}

export function profileToolsSpec(profile: Profile): ProfileToolsSpec | undefined {
  return profile.type === 'text' || profile.type === 'image' || profile.type === 'live'
    ? profile.tools
    : undefined;
}

/** `tools.parallel` as the profile sets it: whether a step's calls run side by side. */
export function profileToolsParallel(profile: Profile): boolean | undefined {
  return 'tools' in profile ? profile.tools.parallel : undefined;
}

/** `tools.showData` as the profile sets it: whether the people in the chat may read a tool call's input and output. */
export function profileToolsShowData(profile: Profile): boolean | undefined {
  return profileToolsSpec(profile)?.showData;
}

/** `tools.loopGuard` as the profile sets it: when a tool that repeats or fails is stopped. */
export function profileToolsLoopGuard(profile: Profile): ProfileToolsSpec['loopGuard'] {
  return profileToolsSpec(profile)?.loopGuard;
}

export function resolveAllowedCustomToolIds(
  tools: ToolRegistry,
  profile: Profile,
  req: TurnRequest,
): ToolId[] {
  return profileToolAllow(profile).filter((id) => {
    const tool = tools.get(id);
    if (!tool || tool.type === 'builtin') {
      return false;
    }
    return profile.type === 'host' || pathMatches(tool.paths, req.path);
  });
}

export function resolveModelBuiltinIds(
  tools: ToolRegistry,
  profile: ModelProfile,
  req: TurnRequest,
  modelId: ModelId,
): ToolId[] {
  const spec = profile.models[modelId];
  if (!spec) {
    return [];
  }
  return (spec.builtInTools ?? []).filter((id) => {
    const tool = tools.get(id);
    if (tool?.type !== 'builtin') {
      return false;
    }
    return pathMatches(tool.paths, req.path);
  });
}

export function wireForTool(
  tools: ToolRegistry,
  name: string,
  modelBackground?: boolean,
): WireFunctionTool | undefined {
  const tool = tools.get(name);
  if (!tool || tool.type === 'builtin') {
    return undefined;
  }
  return {
    type: 'function',
    name: tool.name,
    description: tool.description,
    parameters: inputSchemaForModel((modelBackground && tool.askInputSchema) || tool.inputSchema),
    ...(tool.live ? { live: { ...tool.live } } : {}),
  };
}

export function buildWire(
  tools: ToolRegistry,
  visible: ToolId[],
  modelBackground?: boolean,
): WireFunctionTool[] {
  const out: WireFunctionTool[] = [];
  for (const id of visible) {
    const wire = wireForTool(tools, id, modelBackground);
    if (wire) {
      out.push(wire);
    }
  }
  return out;
}

export function promoteTool(tools: ToolRegistry, state: TurnToolSnapshot, id: ToolId): void {
  if (state.visible.includes(id)) {
    return;
  }
  state.visible.push(id);
  const wire = wireForTool(tools, id, state.modelBackground);
  if (wire && !state.wire.some((w) => w.name === id)) {
    state.wire.push(wire);
  }
}

export function promoteBuiltin(tools: ToolRegistry, state: TurnToolSnapshot, id: ToolId): void {
  if (state.builtins.includes(id)) {
    return;
  }
  const tool = tools.get(id);
  if (tool?.type !== 'builtin') {
    return;
  }
  const conflicts = tool.conflictsWith ?? [];
  state.builtins = state.builtins.filter((existing) => {
    if (conflicts.includes(existing)) {
      return false;
    }
    const existingTool = tools.get(existing);
    return !(existingTool?.type === 'builtin' && existingTool.conflictsWith?.includes(id));
  });
  state.builtins.push(id);
}

/** A live profile with no `t1Policy` or `t2Loader` declares every allowed tool at setup, as it always has. */
function loadsEveryTool(profile: Profile): boolean {
  if (profile.type === 'host') return true;
  if (profile.type !== 'live') return false;
  const spec = profileToolsSpec(profile);
  return !spec?.t1Policy && !spec?.t2Loader;
}

export function initialVisible(tools: ToolRegistry, profile: Profile, gated: ToolId[]): ToolId[] {
  if (loadsEveryTool(profile)) {
    return [...gated];
  }
  return gated.filter((id) => tools.get(id)?.loadTier === 'T0');
}

export function initialBuiltins(tools: ToolRegistry, profile: Profile, gated: ToolId[]): ToolId[] {
  return applyBuiltinMutualExclusions(
    tools,
    gated.filter((id) => {
      const tool = tools.get(id);
      return tool?.type === 'builtin' && (loadsEveryTool(profile) || tool.loadTier === 'T0');
    }),
  );
}

// why: a tool can register after its profile, so the two lists of paths can only be compared here.
function assertToolPathsDeclared(tools: ToolRegistry, profile: Profile): void {
  if (profile.type !== 'text' && profile.type !== 'image' && profile.type !== 'live') return;
  const allowed = profileToolAllow(profile).flatMap((id) => tools.get(id) ?? []);
  const problem = toolPathProblem(profile.identity.options, allowed);
  if (problem) throw new TheoremError('config', `Profile ${profile.id}: ${problem}`); // labels-exempt: developer contract error
}

/**
 * A T2 loader is a function tool where the turn's tools are resolved, and changes the turn that
 * called it, so it must finish in that turn. A snapshot passed in as data skips this, as it skips
 * `applyT1Policy`: the process that resolved it checked its own loader.
 */
function assertLoaderAnswersInTurn(tools: ToolRegistry, profile: Profile): void {
  const loader = profileToolsSpec(profile)?.t2Loader;
  if (loader === undefined) return;
  const tool = tools.get(loader);
  if (tool?.type !== 'function') {
    throw new TheoremError(
      'config',
      `Profile ${profile.id} tools.t2Loader '${loader}' must be a registered type: 'function' tool`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  }
  if ((tool.background ?? 'never') === 'never') return;
  throw new TheoremError(
    'config',
    `Profile ${profile.id}: tools.t2Loader '${tool.name}' sets background, and a loader cannot detach`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  );
}

export function resolveTurnTools(
  tools: ToolRegistry,
  profile: Profile,
  req: TurnRequest,
  modelId: ModelId | undefined,
): TurnToolSnapshot {
  assertToolPathsDeclared(tools, profile);
  const customAllowed = resolveAllowedCustomToolIds(tools, profile, req);
  const modelBuiltins =
    profile.type === 'host' ||
    profile.type === 'decision' ||
    profile.type === 'embedding' ||
    modelId === undefined
      ? []
      : resolveModelBuiltinIds(tools, profile, req, modelId);
  const gated = [...customAllowed, ...modelBuiltins];
  const builtins = initialBuiltins(tools, profile, gated);
  const visible = initialVisible(tools, profile, gated);
  const executable = visible.filter((id) => isExecutable(tools, id));
  const modelBackground = req.background !== undefined;
  return {
    builtins,
    gated,
    visible,
    executable,
    path: req.path,
    sessionPermissions: req.sessionPermissions,
    wire: buildWire(tools, visible, modelBackground),
    ...(modelBackground ? { modelBackground } : {}),
    onDemand: gated.filter((id) => tools.get(id)?.loadTier === 'T2'),
  };
}

/**
 * Resolves the tools a turn may call into a snapshot, applies the profile's `t1Policy` to it, then
 * declares the request's `promoted` tools, as a turn does.
 */
export async function prepareTurnToolSnapshot(
  tools: ToolRegistry,
  profile: Profile,
  req: TurnRequest,
  modelId: ModelId | undefined,
): Promise<TurnToolSnapshot> {
  const snapshot = resolveTurnTools(tools, profile, req, modelId);
  assertLoaderAnswersInTurn(tools, profile);
  await expandT1Policy(tools, snapshot, profile, req);
  promoteTurnTools(tools, snapshot, req.promoted);
  return snapshot;
}

/** So concurrent host invokes do not share mutable state. */
export function cloneTurnToolSnapshot(state: TurnToolSnapshot): TurnToolSnapshot {
  return {
    builtins: [...state.builtins],
    gated: [...state.gated],
    visible: [...state.visible],
    executable: [...state.executable],
    path: state.path,
    sessionPermissions: state.sessionPermissions ? [...state.sessionPermissions] : undefined,
    wire: state.wire.map((w) => ({ ...w, parameters: structuredClone(w.parameters) })),
    ...(state.modelBackground ? { modelBackground: state.modelBackground } : {}),
    ...(state.onDemand ? { onDemand: [...state.onDemand] } : {}),
  };
}

/** Applies the profile's `t1Policy`. A policy that throws or answers wrongly leaves the T0 tools, and its error comes back. */
export async function applyT1Policy(
  tools: ToolRegistry,
  state: TurnToolSnapshot,
  profile: Profile,
  req: TurnRequest,
): Promise<{ crashed: unknown } | undefined> {
  assertLoaderAnswersInTurn(tools, profile);
  try {
    await expandT1Policy(tools, state, profile, req);
  } catch (crashed) {
    return { crashed };
  }
  return undefined;
}

export async function expandT1Policy(
  tools: ToolRegistry,
  state: TurnToolSnapshot,
  profile: Profile,
  req: TurnRequest,
): Promise<void> {
  const t1Policy = profileToolsSpec(profile)?.t1Policy;
  if (!t1Policy) {
    return;
  }
  let selected: ToolId[];
  try {
    selected = await t1Policy({
      profile,
      input: req.input,
      path: req.path,
      sessionPermissions: req.sessionPermissions,
      gated: state.gated,
      host: req.host,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new TheoremError('config', `Profile '${profile.id}' tools.t1Policy rejected: ${msg}`, {
      cause: err,
    });
  }
  if (!Array.isArray(selected)) {
    throw new TheoremError('config', `Profile '${profile.id}' tools.t1Policy must return ToolId[]`); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  }
  promoteTurnTools(tools, state, selected);
}

/** Takes `ids` off the list, builtins too, and returns the ones that were on it. */
export function removeTurnTools(state: TurnToolSnapshot, ids: readonly ToolId[]): ToolId[] {
  const removed = [...new Set(ids)].filter(
    (id) => state.visible.includes(id) || state.builtins.includes(id),
  );
  const stays = (id: ToolId) => !removed.includes(id);
  state.visible = state.visible.filter(stays);
  state.executable = state.executable.filter(stays);
  state.builtins = state.builtins.filter(stays);
  state.wire = state.wire.filter((wire) => stays(wire.name));
  return removed;
}

/**
 * Changes the turn's tool list as a stage's `promote` and `demote` ask, and returns what changed. A
 * tool that is not on demand (`loadTier: 'T2'`), or that the turn may not call, is left as it is.
 */
export function changeTurnTools(
  tools: ToolRegistry,
  state: TurnToolSnapshot,
  { promote = [], demote = [] }: ToolListRequest,
): ToolListChange {
  const visible = new Set(state.visible);
  const { builtins } = state;
  promoteTurnTools(tools, state, promote);
  // why: A builtin put on the list takes off the ones it conflicts with.
  const displaced = builtins.filter((id) => !state.builtins.includes(id));
  const removed = removeTurnTools(
    state,
    // why: A process with no registry reads the tier from the snapshot.
    demote.filter((id) => state.onDemand?.includes(id)),
  );
  return {
    loaded: state.wire
      .filter((wire) => !visible.has(wire.name))
      .map((wire) => structuredClone(wire)),
    unloaded: [...displaced, ...removed],
  };
}

/** One change the events of a run report: ids put on the list, with any declarations sent, then taken off. */
export interface ToolListStep {
  loaded: ToolId[];
  declared: WireFunctionTool[];
  unloaded: ToolId[];
}

/**
 * The tool list changes `events` report, in the order the run made them: a loader's `loaded` ids and
 * a stage's `tools`. A loader promotes before its call's `post_tool`, and its `complete` event comes
 * after, so what that stage took off is not put back.
 */
export function toolListSteps(events: readonly TurnEvent[]): ToolListStep[] {
  const afterLoad = new Map<string, readonly ToolId[]>();
  return events.flatMap((event): ToolListStep[] => {
    if (event.type === 'stage' && event.tools) {
      const { loaded, unloaded } = event.tools;
      if (event.stage === 'post_tool' && event.callId) afterLoad.set(event.callId, unloaded);
      return [{ loaded: loaded.map((wire) => wire.name), declared: loaded, unloaded }];
    }
    if (event.type !== 'tool' || event.tool.phase !== 'complete') return [];
    const { callId, output, loadedTools = [] } = event.tool;
    const removed = afterLoad.get(callId) ?? [];
    const loaded = (extractLoadedIds(output) ?? []).filter((id) => !removed.includes(id));
    const declared = loadedTools.filter((wire) => !removed.includes(wire.name));
    return loaded.length || declared.length ? [{ loaded, declared, unloaded: [] }] : [];
  });
}

/** Puts the T2 tools among `ids` that the turn may call on its list; any other id is left out. */
export function promoteTurnTools(
  tools: ToolRegistry,
  state: TurnToolSnapshot,
  ids: readonly ToolId[] = [],
): void {
  for (const id of ids) {
    if (!state.gated.includes(id)) {
      continue;
    }
    const tool = tools.get(id);
    if (tool?.loadTier !== 'T2') {
      continue;
    }
    if (tool.type === 'builtin') {
      promoteBuiltin(tools, state, id);
    } else {
      promoteTool(tools, state, id);
    }
  }
  state.executable = state.visible.filter((id) => isExecutable(tools, id));
}

const LOADED_ID_BLOCKLIST = new Set(['__proto__', 'constructor', 'prototype']);

export function extractLoadedIds(output: unknown): string[] | undefined {
  if (!isRecord(output)) {
    return undefined;
  }
  const { loaded } = output;
  if (!Array.isArray(loaded) || !loaded.every((id) => typeof id === 'string')) {
    return undefined;
  }
  return loaded;
}

export function promoteLoadedTools(
  tools: ToolRegistry,
  state: TurnToolSnapshot,
  loaded: string[],
  profile: Profile,
): PromoteLoadedResult {
  if (loadsEveryTool(profile)) {
    return { promoted: [], declared: [] };
  }
  const resolved = resolveLoadedTools(tools, state, loaded, profile);
  if ('failure' in resolved) return { promoted: [], declared: [], failure: resolved.failure };
  const applied = applyLoadedTools(state, resolved.declared, profile);
  state.executable = state.visible.filter((id) => isExecutable(tools, id));
  return applied;
}

/**
 * The declarations of the tools a loader loaded, read from the registry that holds them. A tool
 * the path does not grant this turn is left out; any other id that cannot load fails the call.
 */
function resolveLoadedTools(
  tools: ToolRegistry,
  state: TurnToolSnapshot,
  loaded: string[],
  profile: Profile,
): { declared: WireFunctionTool[] } | { failure: ToolFailure } {
  const declared: WireFunctionTool[] = [];
  for (const id of loaded) {
    if (typeof id !== 'string' || LOADED_ID_BLOCKLIST.has(id)) {
      return promotionRefused(
        'tools.t2Loader loaded ids must be plain strings', // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
      );
    }
    const target = promotionTarget(tools, id, profile);
    if ('failure' in target) return target;
    const { tool } = target;
    if (!pathMatches(tool.paths, state.path) || !state.gated.includes(id)) continue;
    const wire = wireForTool(tools, id, state.modelBackground);
    if (wire) declared.push(wire);
  }
  return { declared };
}

/**
 * Declare the tools another run added on the snapshot, from their declarations alone, so a process
 * without the tool registry promotes them as the process that ran the call did.
 */
export function applyLoadedTools(
  state: TurnToolSnapshot,
  declared: readonly WireFunctionTool[],
  profile: Profile,
): PromoteLoadedResult {
  for (const wire of declared) {
    if (!profileToolAllow(profile).includes(wire.name)) {
      return {
        promoted: [],
        declared: [],
        ...promotionRefused(
          `tool '${wire.name}' cannot be added: it is outside profile allow`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
        ),
      };
    }
    if (!state.gated.includes(wire.name)) {
      return {
        promoted: [],
        declared: [],
        ...promotionRefused(
          `tool '${wire.name}' cannot be added: this session's snapshot does not grant it`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
        ),
      };
    }
  }
  declareTurnTools(state, declared);
  return {
    promoted: declared.map((wire) => wire.name),
    declared: declared.map((wire) => structuredClone(wire)),
  };
}

/** Puts tools on the list from their declarations, which the caller has checked the turn may call. */
export function declareTurnTools(
  state: TurnToolSnapshot,
  declared: readonly WireFunctionTool[],
): void {
  for (const wire of declared) {
    if (!state.visible.includes(wire.name)) state.visible.push(wire.name);
    if (!state.wire.some((w) => w.name === wire.name)) state.wire.push(structuredClone(wire));
    if (!state.executable.includes(wire.name)) state.executable.push(wire.name);
  }
}

function promotionRefused(message: string): { failure: ToolFailure } {
  return { failure: { code: 'invalid_output', kind: 'bad_response', message } };
}

export function promotionTarget(
  tools: ToolRegistry,
  id: string,
  profile: Profile,
): { tool: RegisteredTool } | { failure: ToolFailure } {
  if (!profileToolAllow(profile).includes(id)) {
    return promotionRefused(
      `tools.t2Loader attempted to promote tool '${id}' outside profile allow`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  }
  const tool = tools.get(id);
  if (!tool) {
    return promotionRefused(
      `tools.t2Loader attempted to promote unknown tool '${id}'`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  }
  if (tool.type === 'builtin') {
    return promotionRefused(
      `tools.t2Loader attempted to promote builtin '${id}' — only custom tools may be promoted`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  }
  if (tool.loadTier !== 'T2') {
    return promotionRefused(
      `tools.t2Loader attempted to promote tool '${id}' with loadTier '${tool.loadTier}' — only T2 tools may be promoted`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  }
  return { tool };
}
