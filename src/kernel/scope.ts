import { admitTurnRequest } from '../guardrails/sanitize.ts';
import type { TraceSink } from '../observability/trace-sink.ts';
import { type RunDecisionOptions, runDecisionInRegistry } from './engine/decision.ts';
import { type RunEmbeddingOptions, runEmbeddingInRegistry } from './engine/embedding.ts';
import { compactHistoryInRegistry, runTurnInRegistry } from './engine/runner/mod.ts';
import { type RunSessionOptions, runSessionInRegistry } from './engine/session/mod.ts';
import type { ProviderHostOptions } from './protocols/runtime.ts';
import { resolveRegisteredTurnModel } from './provider-dispatch.ts';
import { createKernelRegistry, type KernelRegistry } from './registry/kernel-registry.ts';
import { projectProfileInRegistry, resolveTurnInRegistry } from './registry/resolve.ts';
import { invokeTool, invokeToolStep, startInvoke, startInvokeStep } from './tools/invoke.ts';
import {
  type RunToolStepRequest,
  settledCall,
  settledCalls,
  type ToolCallResult,
  type ToolStepCallResult,
} from './tools/run.ts';
import type { InvokeToolRequest, InvokeToolStepRequest } from './tools/types.ts';
import type {
  CompactHistoryRequest,
  CompactionResult,
  DecisionRequest,
  DecisionResult,
  EmbeddingRequest,
  EmbeddingResult,
  LiveSession,
  ProjectedProfile,
  SessionRequest,
  TurnEvent,
  TurnRequest,
} from './types.ts';

/** A kernel scope: its registries and the operations that run against them (turns, live sessions, history compaction, tool invocation, turn resolution, profile projection, and decisions). */
interface KernelScope extends KernelRegistry {
  runTurn(
    req: TurnRequest,
    options?: ProviderHostOptions,
    sinkOverride?: TraceSink,
  ): AsyncGenerator<TurnEvent>;
  runSession(
    req: SessionRequest,
    options: RunSessionOptions,
    sinkOverride?: TraceSink,
  ): Promise<LiveSession>;
  compactHistory(
    req: CompactHistoryRequest,
    options?: ProviderHostOptions,
    sinkOverride?: TraceSink,
  ): Promise<CompactionResult | undefined>;
  invokeTool(request: InvokeToolRequest, sinkOverride?: TraceSink): AsyncGenerator<TurnEvent>;
  invokeToolStep(
    request: InvokeToolStepRequest,
    sinkOverride?: TraceSink,
  ): AsyncGenerator<TurnEvent>;
  runTool(request: InvokeToolRequest, sinkOverride?: TraceSink): Promise<ToolCallResult>;
  runToolStep(
    request: RunToolStepRequest,
    sinkOverride?: TraceSink,
  ): AsyncGenerator<ToolStepCallResult>;
  resolveTurn(req: TurnRequest): ReturnType<typeof resolveTurnInRegistry>;
  projectProfile(id: string): ProjectedProfile;
  runDecision(request: DecisionRequest, options: RunDecisionOptions): Promise<DecisionResult>;
  runEmbedding(request: EmbeddingRequest, options?: RunEmbeddingOptions): Promise<EmbeddingResult>;
}

/** Isolated from every other scope: a host that registers per request gives each its own. */
function selectedTurnProvider(
  registry: KernelRegistry,
  req: TurnRequest,
  options: ProviderHostOptions,
): import('./types.ts').TurnModel {
  try {
    return resolveRegisteredTurnModel(registry, req.profile, req.model, options, req);
  } catch (error) {
    return {
      complete() {
        throw error;
      },
    };
  }
}

function createKernelScope(): KernelScope {
  const registry = createKernelRegistry();
  return {
    providers: registry.providers,
    tools: registry.tools,
    profiles: registry.profiles,
    schemas: registry.schemas,
    runTurn: (req, options = {}, sinkOverride) =>
      runTurnInRegistry(registry, req, selectedTurnProvider(registry, req, options), sinkOverride),
    runSession: (req, options, sinkOverride) =>
      runSessionInRegistry(registry, req, options, sinkOverride),
    compactHistory: (req, options = {}, sinkOverride) =>
      compactHistoryInRegistry(
        registry,
        req,
        resolveRegisteredTurnModel(registry, req.profile, req.model, options),
        sinkOverride,
      ),
    invokeTool: (request, sinkOverride) => invokeTool(registry, request, sinkOverride),
    invokeToolStep: (request, sinkOverride) => invokeToolStep(registry, request, sinkOverride),
    runTool: (request, sinkOverride) => settledCall(startInvoke(registry, request, sinkOverride)),
    runToolStep: ({ onEvent, ...request }, sinkOverride) =>
      settledCalls(startInvokeStep(registry, request, sinkOverride), onEvent),
    resolveTurn: (req) => {
      // invariant: A host's request is read here, as `runTurn` and `runSession` read theirs: `resolveTurnInRegistry` takes only a request already read.
      const { request, refusal } = admitTurnRequest(req, registry.profiles.get(req.profile));
      if (refusal) throw refusal;
      return resolveTurnInRegistry(registry, request);
    },
    projectProfile: (id) => projectProfileInRegistry(registry, id),
    runDecision: (request, options) => runDecisionInRegistry(registry, request, options),
    runEmbedding: (request, options = {}) => runEmbeddingInRegistry(registry, request, options),
  };
}

/** The process-wide scope behind the package's global API. */
const defaultKernelScope: KernelScope = createKernelScope();

export type { KernelScope };
export { createKernelScope, defaultKernelScope };
