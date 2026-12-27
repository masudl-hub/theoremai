import type { DecisionQuestion } from '@theoremjs/agents';
import type {
  ClientRenderable,
  StructuredSpec,
  ToolAuthConfig,
  ToolBackground,
  ToolLabels,
} from '@theoremjs/agents/kernel';
import type {
  HttpMethod,
  ToolAccess,
  ToolLoadTier,
  ToolPermission,
} from '@theoremjs/agents/schema';

/** The kernel's auth config; the host's OAuth endpoints are never set from the studio. */
export type StudioToolAuth = Omit<ToolAuthConfig, 'preResolved'>;

export type StudioToolLabels = Pick<
  ToolLabels,
  'activity' | 'activityPast' | 'activityFailed' | 'request'
>;

export type StructuredRegistration = {
  id: string;
  spec: StructuredSpec;
  /** The shapes a slot's value picks, beside the fallback `id`. */
  also?: { id: string; spec: StructuredSpec }[];
};

export type FunctionToolRegistration = {
  type: 'function';
  name: string;
  description: string;
  category: string;
  access: ToolAccess;
  permission: ToolPermission;
  loadTier: ToolLoadTier;
  paths: string[];
  inputSchema: Record<string, unknown>;
  outputSchema: Record<string, unknown>;
  labels?: StudioToolLabels;
  /** The model can name tools of its step that finish before this one starts. */
  after?: boolean;
  /** When the model gets its reply while the body goes on. */
  background?: ToolBackground;
  /**Overrides the generic stub. */
  stubResponse?: Record<string, unknown>;
  /** The fields of a call that are made for the person. */
  clientRenderable?: ClientRenderable;
  /** The page answers the call: the kernel supplies the handler, and the page sends the output. */
  answeredBy?: 'page';
  /** The decision profile that reads this tool's output at `post_tool`. */
  stageAgent?: string;
  /** What `stageAgent` asks of each passage, by id. A run fills it from that agent. */
  stageQuestions?: Record<string, DecisionQuestion>;
};

export type HttpToolRegistration = {
  type: 'http';
  name: string;
  description: string;
  category: string;
  access: ToolAccess;
  permission: ToolPermission;
  loadTier: ToolLoadTier;
  paths: string[];
  endpoint: string;
  method: HttpMethod;
  headers?: Record<string, string>;
  mapping?: {
    pathParams?: string[];
    queryParams?: string[];
    bodyParam?: string;
  };
  auth?: StudioToolAuth;
  maxResponseBytes?: number;
  inputSchema: Record<string, unknown>;
  outputSchema: Record<string, unknown>;
  labels?: StudioToolLabels;
  /** The model can name tools of its step that finish before this one starts. */
  after?: boolean;
  /** When the model gets its reply while the body goes on. */
  background?: ToolBackground;
  /** The decision profile that reads this tool's output at `post_tool`. */
  stageAgent?: string;
  /** What `stageAgent` asks of each passage, by id. A run fills it from that agent. */
  stageQuestions?: Record<string, DecisionQuestion>;
};

export type McpToolRegistration = {
  type: 'mcp';
  name: string;
  description: string;
  category: string;
  access: ToolAccess;
  permission: ToolPermission;
  loadTier: ToolLoadTier;
  paths: string[];
  serverUrl: string;
  mcpToolName: string;
  headers?: Record<string, string>;
  auth?: StudioToolAuth;
  maxResponseBytes?: number;
  session?: { idleMs?: number; max?: number };
  inputSchema: Record<string, unknown>;
  outputSchema: Record<string, unknown>;
  labels?: StudioToolLabels;
  /** The model can name tools of its step that finish before this one starts. */
  after?: boolean;
  /** When the model gets its reply while the body goes on. */
  background?: ToolBackground;
  /** The decision profile that reads this tool's output at `post_tool`. */
  stageAgent?: string;
  /** What `stageAgent` asks of each passage, by id. A run fills it from that agent. */
  stageQuestions?: Record<string, DecisionQuestion>;
};

/** Runs one turn of another registered agent; its schemas are the kernel's fixed ones. */
export type AgentToolRegistration = {
  type: 'agent';
  name: string;
  description: string;
  category: string;
  access: ToolAccess;
  permission: ToolPermission;
  loadTier: ToolLoadTier;
  paths: string[];
  /** The agent's profile id, registered before this tool. */
  profile: string;
  maxCallsPerTurn?: number;
  /** The model's words on each field of the agent's input, by field. */
  fieldText?: Record<string, string>;
  /** The fields of the agent's input the host fills: the model never sees them. */
  hostOnly?: string[];
  /** The fields the model fills for the host and the agent never reads, as JSON Schema by field. */
  hostFields?: Record<string, Record<string, unknown>>;
  inputSchema: Record<string, unknown>;
  outputSchema: Record<string, unknown>;
  labels?: StudioToolLabels;
  /** The model can name tools of its step that finish before this one starts. */
  after?: boolean;
  /** When the model gets its reply while the body goes on. */
  background?: ToolBackground;
};

export type ToolRegistration =
  | FunctionToolRegistration
  | HttpToolRegistration
  | McpToolRegistration
  | AgentToolRegistration;
