# Auth & Credentials

Tools that read private user data or mutate external services must act on behalf of the signed-in user, not with ambient environment credentials or shared server keys.

Theorem decouples credential management from tool definitions:
* **Zero Model Exposure**: Credentials are never placed in prompt context, tool definitions, or browser bundles.
* **Automatic Echo Scrubbing**: If an external API reflects credentials in its response body or headers, Theorem strips the value and substitutes `[omitted - credential]` before emitting trace events or returning data to the model.
* **Origin-Locked Dispatch**: Credentials are delivered exclusively to the tool's verified origin and never forwarded across HTTP redirects.

---

## Declaring Tool Auth (`auth`)

Add an `auth` block to any tool definition (`function`, `http`, or `mcp`) to specify how it authenticates:

```ts
import { registerTool } from '@theoremjs/agents';

registerTool({
  type: 'http',
  name: 'list_user_shipments',
  endpoint: 'https://api.tracker.example/shipments',
  method: 'GET',
  // ... access, loadTier, input, output

  auth: {
    slot: 'tracker',
    type: 'oauth2',
    service: 'FreightTracker',
    scopes: ['shipments.read'],
    onUnauthenticated: 'gate',
  },
});
```

* **`slot`**: Logical identifier naming where this credential is saved. Multiple tools targeting the same service share a slot.
* **`type`**: Credential shape: `'bearer'`, `'api_key'`, or `'oauth2'`.
* **`service`**: Human-readable service name displayed on the sign-in prompt.
* **`scopes`**: OAuth scopes required for execution.
* **`preResolved`**: Optional endpoints (`authorizationEndpoint`, `tokenEndpoint`) for providers lacking RFC 8414 discovery metadata.

---

## Credential Placement

By default, bearer tokens and API keys are sent in the `Authorization` header:

```ts
// Default header placement
auth: {
  slot: 'metrics',
  type: 'bearer', // Header: "Authorization: Bearer <token>"
  service: 'MetricsService',
}
```

### Custom Headers

For services expecting non-standard authorization headers (e.g., `X-API-Key`):

```ts
auth: {
  slot: 'custom_gateway',
  type: 'api_key',
  service: 'Gateway',
  headerName: 'X-API-Key',
  headerPrefix: '', // Omit standard "Bearer " prefix
}
```

### URL Query Parameters

Some services require API keys in the URL query string rather than HTTP headers (e.g., `?key=...`). Set `queryParam`:

```ts
auth: {
  slot: 'geocoding',
  type: 'api_key',
  service: 'MappingService',
  queryParam: 'key', // Appends ?key=<token> to request URL
}
```

When `queryParam` is set, Theorem sends the key exclusively in the query string and emits no authorization headers. `registerTool` rejects configurations that declare both `queryParam` and header settings.

---

## Unauthenticated Policies (`onUnauthenticated`)

The `onUnauthenticated` policy dictates what happens when a credential slot is empty or expired:

| Policy | Behavior | Typical Use Case |
| :--- | :--- | :--- |
| **`'gate'`** (Default) | Turn halts with `stop: { kind: 'gate' }` and `kind: 'auth'`. | Standard user sign-in flows. |
| **`'report_to_model'`** | Turn continues; model is informed that the user is not signed in. | Optional tools where the agent can adapt its plan. |
| **`'fail'`** | Call fails immediately with `not_authorized`. | Machine-to-machine keys held by server operators. |

### A turn that no person waits on

A scheduled turn has no person to sign in, so a gate would stop it with its work not done. Set `signInGate: 'fail'` on that turn. A tool with the `'gate'` policy then fails with `not_authorized`, and the model reads the failure and continues. The failure's `details` contain the `slot` and the `service` of the sign-in. The tools keep their policy for every other turn.

```ts
const events = runTurn({
  profile: 'harbor.desk',
  input: { text: 'Write the 8 am shipping summary.' },
  credentials: userCredentials,
  signInGate: 'fail',
});
```

---

## Supplying Credentials (`ToolCredentialSource`)

The host supplies credentials per turn or per session using a `ToolCredentialSource`. The kernel reads slots on demand when a tool runs:

```ts
import { runTurn } from '@theoremjs/agents';
import type { ToolCredential, ToolCredentialSource } from '@theoremjs/agents/kernel';

const userCredentials: ToolCredentialSource = {
  get: async (slot: string): Promise<ToolCredential | undefined> => {
    return await secureVault.load(currentUserId, slot);
  },
  set: async (slot: string, credential: ToolCredential): Promise<void> => {
    await secureVault.save(currentUserId, slot, credential);
  },
  delete: async (slot: string): Promise<void> => {
    await secureVault.remove(currentUserId, slot);
  },
  clientSecret: async (clientId: string): Promise<string | undefined> => {
    return process.env.OAUTH_CLIENT_SECRET;
  },
};

const events = runTurn({
  profile: 'harbor.desk',
  input: { text: 'List my shipments.' },
  credentials: userCredentials,
});
```

For test environments and local development, initialize an in-memory store using `memoryCredentialSource({ slot: credential })`.

### Keep keys out of the run (sealed source)

A run that reads a `ToolCredentialSource` holds each key while a tool runs. To keep keys out of the run's process, run the keys in a second process (for example its own Worker) and give the run a sealed source. The run never reads a key: it asks the sealed side to make a slot ready, then sends each request through it. The sealed side places the key, sends the request, and replaces the key wherever the service echoes it.

On the side that holds the keys:

```ts
import { sealedCredentialHost } from '@theoremjs/agents';

const keys = sealedCredentialHost({
  source: userCredentials, // the ToolCredentialSource above
  slots: {
    // Each slot names the only place its key may go.
    weather: { resource: 'https://api.weather.example/', queryParam: 'appid' },
    tracker: { resource: 'https://api.tracker.example/' },
  },
});
```

On the run's side, pass a source with `sealed: true` whose `prepare` and `send` forward to `keys.prepare` and `keys.send` (over a service binding or an RPC of your own) as `credentials`. A request outside a slot's `resource` is refused before the key is read. An expiring OAuth token is refreshed and saved on the sealed side; pass `timeoutMs` to `sealedCredentialHost` to limit how long each refresh request may take (no limit without it). Gates and refusals work as with a source the run reads. A key typed at a sign-in gate is refused under a sealed source: collect it on a page that sends it to the side that holds the keys.

---

## Interactive Key & Token Sign-In

When an `api_key` or `bearer` tool halts on an auth gate, the frontend collects the secret from the user. The backend builds and stores the typed credential using `credentialForSignInGate()`:

```ts
import { credentialForSignInGate, invokeTool } from '@theoremjs/agents';

// 1. Build typed credential from user input
const { slot, credential } = credentialForSignInGate(gateEvent.tool.gate.auth, userSecretInput);
await userCredentials.set(slot, credential);

// 2. Resume the held call
const resumeEvents = invokeTool({
  profile: 'harbor.desk',
  name: 'list_user_shipments',
  snapshot: gateEvent.tools,
  resume: { granted: true, signIn: true },
  credentials: userCredentials,
  input: {},
});
```

Because typed secrets are validated server-side, client code cannot tamper with the credential kind or target slot.

---

## Scope Protection & Network Safety

Theorem enforces strict boundaries around tool authentication:

* **Scope Boundaries**: If a service attempts to grant or demand scopes not declared in `auth.scopes`, Theorem emits an `auth_scope_refused` event and rejects the token.
* **SSRF Prevention**: All authentication handshakes and tool requests are evaluated against network guardrails. Requests to private networks, loopback addresses, or cloud metadata endpoints (`169.254.169.254`) are refused unless explicitly permitted via `resolveHost`.
* **Redirect Protection**: Authenticated requests and OAuth code exchanges never follow redirects that leave the resource server's origin.

---

## OAuth PKCE Sign-In

For services requiring OAuth 2.0 with PKCE (e.g., GitHub, Slack, Google), Theorem provides stateless authorization helpers and automatic token refresh:

* See the dedicated guide: **[OAuth PKCE Flow](3-3-1-oauth-pkce.md)** for complete implementation patterns, callback exchanges, and session-binding security.

---

## Authenticated Function Tools (`signedInFetch`)

For custom `function` tools that declare `auth`, Theorem provides `ctx.signedInFetch`. The handler never touches the raw secret:

```ts
registerTool({
  type: 'function',
  name: 'sync_user_vault',
  // ... access, loadTier, input, output
  auth: { slot: 'user_vault', type: 'bearer', service: 'UserVault' },

  handler: async (input, ctx) => {
    // signedInFetch injects Authorization header exclusively to the service origin
    const response = await ctx.signedInFetch(`https://vault.example.com/${input.path}`, {
      method: 'POST',
    });
    return { synced: response.ok };
  },
});
```

### Pick the Sign-in from the Call

A tool can act on one of several accounts that the input names. Give `auth` a function of the input. It returns the sign-in for that call, or `undefined` when the call needs none:

```ts
registerTool({
  type: 'function',
  name: 'read_inbox',
  // ... access, loadTier, output
  input: z.object({ account: z.enum(['work', 'home']) }),
  auth: ({ account }) => ({
    slot: `mail_${account}`,
    type: 'oauth2',
    service: account === 'work' ? 'Work mail' : 'Home mail',
  }),
  handler: async (input, ctx) => {
    const response = await ctx.signedInFetch('https://mail.example.com/v1/inbox');
    return { messages: await response.json() };
  },
});
```

The call then signs in as a tool with that `auth` does: an empty slot gates the turn with that slot and service, and the call resumes when the person signs in. If the function throws, the call fails and the turn goes on.

---

## Related Guides

* **[OAuth PKCE Flow](3-3-1-oauth-pkce.md)**: Managing PKCE flows, encrypted state, and automatic token refresh.
* **[Tools & Execution Pipeline](3-1-tools.md)**: Declaring function, HTTP, and MCP tools.
* **[Tool Permissions & Gates](3-2-tool-gates.md)**: Handling permission gates and `invokeTool()` resumption.
* **[Network Safety & Guardrails](4-4-network-safety.md)**: Restricting outbound destination domains and IP ranges.
