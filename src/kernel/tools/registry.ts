import type { z } from 'zod';
import { TheoremError } from '../../guardrails/error.ts';
import { profileInputs } from '../registry/catalog.ts';
import { toolFieldProblems } from '../schema.ts';
import type { Profile, ProfileId } from '../types.ts';
import { TOOL_ACCESS } from '../vocabulary.ts';
import { activityLabelProblem } from './activity-label.ts';
import { agentToolInputFor, agentToolOutput, agentToolProfile, normalizeAgent } from './agent.ts';
import { assertBackgroundSetting, backgroundField, type ToolBackground } from './background.ts';
import { withCallOrder, withModelField } from './call-order.ts';
import {
  REPLACES_FIELD,
  renderedInputFields,
  renderedOutputFields,
  rendersInput,
  replacesField,
} from './client-renderable.ts';
import { assertToolLive, type ToolLive } from './live.ts';
import { createMcpSessionCache, type McpSessionCache } from './mcp-sessions.ts';
import { assertModelMarks } from './model-view.ts';
import { pageAnswerHandler } from './page-answer.ts';
import {
  assertFixedEndpointOrigin,
  type JsonSchema,
  jsonSchemaFromZod,
  validateToolSchema,
} from './schema.ts';
import type {
  FunctionToolDef,
  FunctionToolInput,
  HttpToolDef,
  HttpToolLimit,
  McpToolDef,
  RegisteredTool,
  ToolAuthConfig,
  ToolDefinitionInput,
  ToolHandler,
  ToolLabels,
  ToolStepDef,
} from './types.ts';

/** Each zod pair's JSON Schemas, as converted and checked: a zod schema is never changed. */
const converted = new WeakMap<
  z.ZodType,
  WeakMap<z.ZodType, { inputSchema: JsonSchema; outputSchema: JsonSchema }>
>();

/** The pair's JSON Schemas, converted and checked once; registering the same schemas again reads them back. */
function checkedSchemas(input: z.ZodType, output: z.ZodType) {
  let byOutput = converted.get(input);
  if (!byOutput) {
    byOutput = new WeakMap();
    converted.set(input, byOutput);
  }
  let schemas = byOutput.get(output);
  if (!schemas) {
    const inputSchema = jsonSchemaFromZod(input, 'input');
    validateToolSchema(inputSchema, 'input');
    const outputSchema = jsonSchemaFromZod(output, 'output');
    validateToolSchema(outputSchema, 'output');
    schemas = { inputSchema, outputSchema };
    byOutput.set(output, schemas);
  }
  return schemas;
}

/** Each label fills only from what its call has: the input, and the output once it completed. */
function assertLabels(
  owner: string,
  labels: ToolLabels | undefined,
  inputSchema: JsonSchema,
  outputSchema: JsonSchema,
): void {
  const reads = {
    activity: { input: inputSchema },
    activityPast: { input: inputSchema, output: outputSchema },
    activityFailed: { input: inputSchema },
    request: { input: inputSchema },
  };
  for (const field of ['activity', 'activityPast', 'activityFailed', 'request'] as const) {
    const template = labels?.[field];
    const problem = template ? activityLabelProblem(template, reads[field]) : undefined;
    if (problem) {
      throw new TheoremError(
        'config',
        `${owner} ${field} label: ${problem}`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
      );
    }
  }
}

/** A function tool's steps are worded as its calls are, so their labels are checked the same way. */
function assertSteps(name: string, steps: Record<string, ToolStepDef> | undefined): void {
  for (const [step, def] of Object.entries(steps ?? {})) {
    const { inputSchema, outputSchema } = checkedSchemas(def.input, def.output);
    assertLabels(`Tool "${name}" step "${step}"`, def.labels, inputSchema, outputSchema);
  }
}

function schemasFromZod<TIn, TOut>(def: {
  name: string;
  input: z.ZodType<TIn>;
  output: z.ZodType<TOut>;
  labels?: ToolLabels;
}) {
  // why: A studio compile registers each tool once for every agent that uses it, again on each edit that settles.
  const { inputSchema, outputSchema } = checkedSchemas(def.input, def.output);
  assertModelMarks(inputSchema, `Tool "${def.name}" input`, 'input');
  assertModelMarks(outputSchema, `Tool "${def.name}" output`, 'output');
  assertLabels(`Tool "${def.name}"`, def.labels, inputSchema, outputSchema);
  // invariant: Each registration gets its own copy, so nothing a tool does to its schemas reaches another.
  return { inputSchema: structuredClone(inputSchema), outputSchema: structuredClone(outputSchema) };
}

/**
 * The sign-in a tool uses for one call: its `auth`, or what its `auth` function picks from the
 * call's input, checked as a registered one is. Input the schema refuses picks none. Throws what
 * the function throws, or a `config` error for a pick that fails the checks.
 */
export function toolAuthForCall(tool: RegisteredTool, input: unknown): ToolAuthConfig | undefined {
  if (!('auth' in tool)) return undefined;
  if (typeof tool.auth !== 'function') return tool.auth;
  const parsed = tool.input.safeParse(input);
  if (!parsed.success) return undefined;
  const auth = tool.auth(parsed.data);
  assertAuthService(tool.name, auth);
  assertQueryParam(tool.name, auth);
  return auth;
}

/** The person is told which service they sign in to; the tool's builder names it, never the model or the server. */
function assertAuthService(name: string, auth: ToolAuthConfig | undefined): void {
  if (auth && (typeof auth.service !== 'string' || !auth.service.trim())) {
    throw new TheoremError(
      'config',
      `Tool "${name}" signs in with slot "${auth.slot}" but names no service`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  }
}

/** A key in the URL goes in one named query parameter, and nowhere a header or the model's input could also put it. */
function assertQueryParam(
  name: string,
  auth: ToolAuthConfig | undefined,
  inputQueryParams: readonly string[] = [],
): void {
  if (auth?.queryParam === undefined) return;
  const problem = !auth.queryParam.trim()
    ? 'is blank'
    : auth.type !== 'api_key'
      ? `is set on a '${auth.type}' sign-in; only an API key goes in the URL` // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
      : auth.headerName !== undefined || auth.headerPrefix !== undefined
        ? 'is set with headerName or headerPrefix; the key goes in one place' // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
        : inputQueryParams.includes(auth.queryParam)
          ? `"${auth.queryParam}" is also one of mapping.queryParams` // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
          : undefined;
  if (problem) {
    throw new TheoremError(
      'config',
      `Tool "${name}" auth.queryParam ${problem}`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  }
}

/**
 * An access picked per call lists each access it can pick once, from the three there are, and
 * picks with a function. Only a tool with an input schema to pick from can pick per call.
 */
function assertAccess(def: { name: string; type?: string; access?: unknown }): void {
  const { access } = def;
  if (typeof access !== 'object' || access === null) return;
  const { values, of } = access as { values?: unknown; of?: unknown };
  const problem =
    def.type === 'builtin' || def.type === 'agent'
      ? `picks per call on a '${def.type}' tool, which has no input schema to pick from` // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
      : !Array.isArray(values) || values.length === 0
        ? 'values needs at least one access' // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
        : values.some((value) => !(TOOL_ACCESS as readonly unknown[]).includes(value))
          ? `values takes only ${TOOL_ACCESS.map((value) => `'${value}'`).join(', ')}` // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
          : new Set(values).size !== values.length
            ? 'values names an access twice' // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
            : typeof of !== 'function'
              ? "of needs a function from the call's input to its access" // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
              : undefined;
  if (problem) {
    throw new TheoremError(
      'config',
      `Tool "${def.name}" access ${problem}`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  }
}

/** A limit is a whole number of requests in a window of some time. */
function assertLimit(name: string, limit: HttpToolLimit | undefined): void {
  if (limit === undefined) return;
  const whole = Number.isInteger(limit.requests) && limit.requests > 0;
  if (whole && Number.isFinite(limit.windowMs) && limit.windowMs > 0) return;
  throw new TheoremError(
    'config',
    `Tool "${name}" limit needs a whole number of requests above 0 and a window above 0 ms`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  );
}

/** A timeout is some time: a finite number of ms above 0. */
function assertTimeout(name: string, timeoutMs: number | undefined): void {
  if (timeoutMs === undefined || (Number.isFinite(timeoutMs) && timeoutMs > 0)) return;
  throw new TheoremError(
    'config',
    `Tool "${name}" timeoutMs needs a finite number of ms above 0`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  );
}

/** A count or size limit is a whole number above 0. */
function assertWhole(name: string, field: string, value: number | undefined): void {
  if (value === undefined || (Number.isInteger(value) && value > 0)) return;
  throw new TheoremError(
    'config',
    `Tool "${name}" ${field} needs a whole number above 0`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  );
}

/** What a remote tool may set on how much it reads: its body, and the pictures it names. */
function assertReadLimits(
  def: Pick<HttpToolDef, 'name' | 'maxResponseBytes' | 'imageLimits'>,
): void {
  assertWhole(def.name, 'maxResponseBytes', def.maxResponseBytes);
  const images = def.imageLimits;
  if (!images) return;
  assertWhole(def.name, 'imageLimits.count', images.count);
  assertWhole(def.name, 'imageLimits.bytes', images.bytes);
  assertWhole(def.name, 'imageLimits.totalBytes', images.totalBytes);
  assertTimeout(def.name, images.timeoutMs);
}

/** The settings of a tool's definition that are plain values: every check `register` makes without running or converting anything. */
function assertToolSettings(
  def: Pick<HttpToolDef, 'name'> &
    Partial<
      Pick<HttpToolDef, 'endpoint' | 'mapping' | 'limit' | 'timeoutMs'> &
        Pick<FunctionToolDef, 'auth'> &
        Pick<HttpToolDef, 'maxResponseBytes' | 'imageLimits'> &
        Pick<McpToolDef, 'session'> &
        Pick<FunctionToolDef, 'answeredBy' | 'keepsMedia'>
    > & {
      type?: string;
      background?: ToolBackground;
      access?: unknown;
      live?: ToolLive;
      clientRenderable?: unknown;
    },
): void {
  assertAccess(def);
  if (def.clientRenderable && def.type !== 'function') {
    throw new TheoremError(
      'config',
      `Tool '${def.name}' sets clientRenderable; only a function tool can`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  }
  assertToolLive(def.name, def.live);
  if (def.type !== 'builtin') {
    assertBackgroundSetting({
      name: def.name,
      ...(def.background !== undefined ? { background: def.background } : {}),
      ...(def.answeredBy ? { answeredBy: def.answeredBy } : {}),
      ...(def.keepsMedia !== undefined ? { keepsMedia: def.keepsMedia } : {}),
    });
  }
  if (def.type === 'builtin' || def.type === 'agent') return;
  // why: A sign-in a function picks per call is checked on each call, by `toolAuthForCall`.
  const auth = typeof def.auth === 'function' ? undefined : def.auth;
  assertAuthService(def.name, auth);
  if (def.type === 'http') {
    if (def.endpoint?.trim()) assertFixedEndpointOrigin(def.endpoint);
    assertQueryParam(def.name, auth, def.mapping?.queryParams);
    assertLimit(def.name, def.limit);
    assertTimeout(def.name, def.timeoutMs);
  } else {
    assertQueryParam(def.name, auth);
  }
  if (def.type === 'http' || def.type === 'mcp') assertReadLimits(def);
  if (def.type === 'mcp') {
    assertWhole(def.name, 'session.idleMs', def.session?.idleMs);
    assertWhole(def.name, 'session.max', def.session?.max);
  }
  const [problem] = toolFieldProblems(def);
  if (problem) {
    throw new TheoremError('config', `Tool "${def.name}" ${problem.path} ${problem.message}`); // labels-exempt: developer contract / internal diagnostic
  }
}

function normalizeHttp<TIn = unknown, TOut = unknown>(
  def: Omit<HttpToolDef<TIn, TOut>, 'inputSchema' | 'outputSchema'> & {
    input: z.ZodType<TIn>;
    output: z.ZodType<TOut>;
  },
): HttpToolDef<TIn, TOut> {
  assertFixedEndpointOrigin(def.endpoint);
  return { ...def, type: 'http', ...schemasFromZod(def) };
}

function normalizeMcp<TIn = unknown, TOut = unknown>(
  def: Omit<McpToolDef<TIn, TOut>, 'inputSchema' | 'outputSchema'> & {
    input: z.ZodType<TIn>;
    output: z.ZodType<TOut>;
  },
): McpToolDef<TIn, TOut> {
  return { ...def, type: 'mcp', ...schemasFromZod(def) };
}

function normalizeFunction<TIn = unknown, TOut = unknown>(
  def: FunctionToolInput<TIn, TOut>,
): FunctionToolDef<TIn, TOut> {
  const handler =
    def.answeredBy === 'page'
      ? (pageAnswerHandler(def.name) as ToolHandler<TIn, NoInfer<TOut>>)
      : def.handler;
  if (typeof handler !== 'function') {
    throw new TheoremError(
      'config',
      `Tool '${def.name}' needs a handler, or answeredBy: 'page'`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  }
  assertSteps(def.name, def.steps);
  const schemas = schemasFromZod(def);
  assertClientRenderable(def, schemas);
  return { ...def, handler, type: 'function', ...schemas, ...schemaWithReplaces(def) };
}

/** The input schema the model gets for a tool whose arguments it can draw again. */
function schemaWithReplaces(
  def: Pick<FunctionToolDef, 'name' | 'input' | 'output' | 'clientRenderable'>,
): { inputSchema?: JsonSchema } {
  if (!rendersInput(def)) return {};
  const input: z.ZodType = def.input;
  const numbered = withModelField(def.name, input, REPLACES_FIELD, replacesField, 'first');
  return { inputSchema: checkedSchemas(numbered, def.output).inputSchema };
}

/** Each field a tool shows is one it declares, and its call settles in the turn that shows it. */
function assertClientRenderable(
  def: Pick<FunctionToolDef, 'name' | 'clientRenderable' | 'background'>,
  schemas: { inputSchema: JsonSchema; outputSchema: JsonSchema },
): void {
  if (!def.clientRenderable) return;
  if ((def.background ?? 'never') !== 'never') {
    throw new TheoremError(
      'config',
      `Tool '${def.name}' sets clientRenderable and background; what it shows belongs to its turn`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  }
  const missing = [
    ...renderedInputFields(def).filter((field) => !declaresField(schemas.inputSchema, field)),
    ...renderedOutputFields(def).filter((field) => !declaresField(schemas.outputSchema, field)),
  ];
  if (missing.length > 0) {
    throw new TheoremError(
      'config',
      `Tool '${def.name}' sets clientRenderable for fields its schema does not have: ${missing.join(', ')}`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  }
}

/** Whether an object schema, or an option of a union, has `field`. */
function declaresField(schema: JsonSchema, field: string): boolean {
  const { properties, oneOf, anyOf } = schema as Record<string, unknown>;
  if (properties && typeof properties === 'object' && Object.hasOwn(properties, field)) return true;
  return [oneOf, anyOf].some(
    (options) =>
      Array.isArray(options) &&
      options.some((option) => declaresField(option as JsonSchema, field)),
  );
}

/** Gives an `ask` tool the schema a turn with the service sends. */
function withBackground<TIn, TOut>(tool: RegisteredTool<TIn, TOut>): RegisteredTool<TIn, TOut> {
  if (tool.type === 'builtin' || tool.background !== 'ask') return tool;
  const input: z.ZodType = tool.input;
  const asked = withModelField(tool.name, input, 'background', backgroundField);
  return { ...tool, askInputSchema: checkedSchemas(asked, tool.output).inputSchema };
}

function normalizeToolDefinition<TIn = unknown, TOut = unknown>(
  def: ToolDefinitionInput<TIn, TOut>,
  findProfile: (id: ProfileId) => Profile | undefined,
  findTool: (name: string) => RegisteredTool | undefined,
): RegisteredTool<TIn, TOut> {
  assertToolSettings(def as Parameters<typeof assertToolSettings>[0]);
  return withBackground(normalizeDefinition(def, findProfile, findTool));
}

function normalizeDefinition<TIn = unknown, TOut = unknown>(
  def: ToolDefinitionInput<TIn, TOut>,
  findProfile: (id: ProfileId) => Profile | undefined,
  findTool: (name: string) => RegisteredTool | undefined,
): RegisteredTool<TIn, TOut> {
  if (def.type === 'builtin') {
    return def;
  }
  if (def.type === 'agent') {
    const profile = agentToolProfile(def, findProfile, findTool);
    const inputs = profileInputs(profile);
    const taken = agentToolInputFor({ type: profile.type, ...(inputs ? { inputs } : {}) }, def);
    const input = def.after ? withCallOrder(def.name, taken) : taken;
    const schemas = schemasFromZod({ ...def, input, output: agentToolOutput });
    return normalizeAgent(def, input, schemas);
  }
  const ordered = def.after ? { ...def, input: withCallOrder(def.name, def.input) } : def;
  if (ordered.type === 'http') {
    return normalizeHttp(ordered);
  }
  if (ordered.type === 'mcp') {
    return normalizeMcp(ordered);
  }
  return normalizeFunction(ordered);
}

/** The tools a scope has registered: register, look up, and list them, find a profile for agent tools, and reset. */
interface ToolRegistry {
  /** Replaces a tool of the same name. */
  register<TIn, TOut>(def: ToolDefinitionInput<TIn, TOut>): RegisteredTool<TIn, TOut>;
  registerMany(defs: ToolDefinitionInput[]): RegisteredTool[];
  get(name: string): RegisteredTool | undefined;
  /** Throws when there is none. */
  require(name: string): RegisteredTool;
  has(name: string): boolean;
  list(): RegisteredTool[];
  /** A profile in this scope, for the agent tools that run one. */
  findProfile(id: ProfileId): Profile | undefined;
  /** The reply schemas a profile in this scope can give, read when an agent tool's call settles. */
  structuredReplies(id: ProfileId): JsonSchema[];
  /** Also forgets the MCP sessions. */
  reset(): void;
  /** Sessions for this scope's MCP servers that require one; never shared across scopes. */
  readonly mcpSessions: McpSessionCache;
}

/**
 * Registration is not synchronized: register a scope's tools before its turns or invokes run.
 * `findProfile` is the scope's profiles, which an agent tool names; without it none registers.
 */
function createToolRegistry(
  findProfile: (id: ProfileId) => Profile | undefined = () => undefined,
  structuredReplies: (id: ProfileId) => JsonSchema[] = () => [],
): ToolRegistry {
  const tools = new Map<string, RegisteredTool>();
  const mcpSessions = createMcpSessionCache();
  const get = (name: string) => tools.get(name);
  const register = <TIn, TOut>(def: ToolDefinitionInput<TIn, TOut>) => {
    const normalized = normalizeToolDefinition(def, findProfile, get);
    tools.set(normalized.name, normalized as RegisteredTool);
    return normalized;
  };
  return {
    register,
    registerMany: (defs) => defs.map((def) => register(def)),
    get,
    require(name) {
      const tool = get(name);
      if (!tool) {
        throw new TheoremError('config', `Tool '${name}' is not registered`); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
      }
      return tool;
    },
    has: (name) => tools.has(name),
    list: () => [...tools.values()],
    findProfile,
    structuredReplies,
    reset: () => {
      tools.clear();
      mcpSessions.clear();
    },
    mcpSessions,
  };
}

export type { ToolRegistry };
export { assertToolSettings, createToolRegistry };
