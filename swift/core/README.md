# The client core in JavaScriptCore

This folder is for the person who writes the Swift package. It says what native code must supply to run the web client (`web/src/client`) in Apple's JavaScript engine, and how to check that it runs correctly.

JavaScriptCore has the JavaScript language, but none of the functions that a browser adds. This folder makes those functions, such as `fetch`, `URL` and `WebSocket`. The client core then runs without a change.

```text
Swift ── sets theoremHost ──▶ start.ts ── adds fetch, URL, WebSocket, ... ──▶ web/src/client
```

## Start the core

1. Make a `JSContext`.
2. Set the global `theoremHost` to an object with the functions in the table below.
3. Run the bundle of `swift/core/start.ts`. It throws an error if `theoremHost` is missing.
4. Run the bundle of the client core. It must be a separate script, because it needs those functions while it loads.

`scripts/swift-core.ts` makes both bundles. `swift/runner/main.swift` shows the four steps in Swift.

## Supply the host

[`host.ts`](host.ts) is the full contract, with the order of each event. These are its parts:

| Part | What native code does |
| --- | --- |
| `baseUrl` | Gives the address of the app's own server. |
| `now` | Gives milliseconds on a clock that never goes back. |
| `setAlarm` | Calls one function once, after a delay. A second call replaces the first. All timers use it. |
| `randomBytes` | Gives random bytes that are safe for a secret. |
| `log` | Writes one line of the log. |
| `uncaught` | Receives an error that a timer or an event listener threw. |
| `fetch` | Sends one HTTP request, and passes each part of the reply on when it comes. |
| `openSocket` | Opens one WebSocket. |
| `openSound` | Plays samples at an exact time, for a live call. |
| `openMicrophone` | Passes on what the microphone hears. |

Three rules apply to every part:

- Call the core on one thread only.
- Tell no event before the function that asks for it has returned.
- Tell no event after `stop` or `close`.

## Limits

These functions do what the client core needs. Each limit below is deliberate.

- `structuredClone` cannot transfer a value.
- `Response` has no `clone` and no `formData`.
- `fetch` does not slow the network down when the core reads slowly.
- `URL` lets you set `hash` and `search` only.
- A `WebSocket` cannot send a `Blob`, and its `bufferedAmount` is always 0.
- `AudioContext` has no `decodeAudioData`. The client reads a WAV file itself.
- `getUserMedia` gives a microphone only. For a camera, pass `startVideo` to the live call.
- A domain name with a character that is newer than Unicode 17 is refused. The table in `built/domain-table.ts` comes from Unicode's own files, so it does not depend on your version of Deno. To use a newer Unicode, change `VERSION` in `scripts/swift-core-domains.ts`. Then run `deno run --allow-net=www.unicode.org --allow-write scripts/swift-core-domains.ts`.
- The system's JavaScript engine joins a letter and its marks into one character. An engine that is older than a character does not join it, so a domain name that needs it can be read in another way.

`TextDecoder` reads each encoding of the Encoding standard. Its tables are in `built/encoding-tables.ts`. To make them again, run `deno run --allow-net=encoding.spec.whatwg.org --allow-write scripts/swift-core-encodings.ts`.

## Check it

Play every shared scenario in the JavaScriptCore of your Mac. The command needs macOS and Xcode's command-line tools:

```bash
deno run -A scripts/swift-core.ts
```

It compares each result with `swift/scenarios/built`, which records what the web client does in Deno. It fails when a result differs, when nothing handles a rejected promise, or when a file is missing. Add `--no-jit` to run without the engine's compiler, as an app on an iPhone does.

`tests/web/swift-core.test.ts` compares each function with Deno's own on difficult input:

```bash
deno test -A --no-check tests/web/swift-core.test.ts
```
