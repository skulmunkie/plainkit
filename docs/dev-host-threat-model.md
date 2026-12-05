# Local dev host: threat model (#1997 step 12)

`core/tools/dev-host/` (shipped in the `plainkit.tools` package as `tools/dev-host/`) is a small Node program the developer starts by hand:
`node dev-host.mjs --origin http://localhost:5341 [--terminal] [--tasks registry.json]`. A page (the layout builder's Terminal panel, later) connects over a
WebSocket and asks it to run named tasks. This step has no UI and no PTY.

## Assets

- The developer's machine and account: anything a started process can do (files, network, credentials in the environment).
- The per-launch token.

## Attackers

1. **Any web page open in the developer's browser** (a malicious site, an ad, another localhost app) that tries to connect to the port.
2. **DNS rebinding**: a hostile name that resolves to 127.0.0.1 so the browser treats the host as same-origin.
3. **Another local user or process** on the machine.
4. **A saved page or exported bundle** (`page.html`, `.pkscript`, bindings) that tries to make the host start something.
5. **The connected page itself** (compromised or buggy) sending hostile messages.

## Mitigations

| Threat | Control | Test |
| --- | --- | --- |
| Reachable from the network | Binds `127.0.0.1` or `::1` only; any other host (including `0.0.0.0`, `localhost`, a name) throws; the CLI has no bind option; port is random | `refusal: a non-loopback bind is refused` |
| Web page connects | The upgrade needs an `Origin` that is in the explicit allow-list; a missing or foreign one gets 403 | `wrong Origin`, `missing Origin` |
| DNS rebinding | The `Host` header must be exactly `127.0.0.1:<port>` or `[::1]:<port>` (421 otherwise) | `a rebinding Host header` |
| Anyone who finds the port | A 256-bit random token per launch, offered as the WebSocket subprotocol `pk-dev.<token>` (so it is not in a URL or a log) and carried in every message; compared in constant time (hash, then `timingSafeEqual`); a wrong token closes with 1008 and no reply | `wrong token at connect`, `wrong token on a message`, `a message with no token` |
| Remote code execution | Off unless `--terminal`: without it `hello` reports no tasks and every `run` is refused | `shell channel is off without --terminal` |
| Command injection | Only tasks from the registry the host app supplies run: a fixed `argv`, started with `shell: false`; client text is never part of a command line except as the value of an argument the registry declares, which must match its `pattern` or `oneOf` list and never starts with `-`; unknown names (also `__proto__`, paths) are refused | `unknown task`, `argument injection attempts`, `a declared, valid argument is passed as one argv element` |
| Saved page starts a process | The host never reads page files; a task is started only by a `run` frame with the token over a connection from an allowed Origin | by construction |
| Resource exhaustion | Frames over 4096 bytes close the connection (1009); at most 2 running tasks (`busy`); 20 messages per second (`rate`, then close); 4 connections; output per task capped at 256 KB (the task is killed) | `oversize frame`, `concurrent task limit`, `message rate limit`, `connection limit`, `output is capped` |
| Hostile output (escape sequences, bidi tricks) | Output frames are text only: CSI/OSC sequences, C0 (except newline, tab), DEL, C1 and bidi override characters are removed, and frames are at most 2048 characters; the client renders with `textContent` | `output frames are text only` |
| Protocol abuse | Binary, fragmented, unmasked, extension and 64-bit-length frames close the connection; invalid UTF-8 closes (1007) | `binary, fragmented and unmasked frames`, `not JSON, bad version and unknown type` |
| Token leak | Never logged (the SDK logger is given counts and codes only); printed once to the developer's own terminal at start; a new one each launch | `the token is not in the host log output` |

## What is NOT protected

- **The registry is trusted.** A task in it runs with the developer's full rights; a registry entry that itself runs a shell, or an argument pattern that
  lets through something dangerous for that program, is the host app's bug. Keep entries fixed and arguments to narrow patterns or `oneOf`.
- **A malicious local process of the same user** can read the terminal output where the token is printed, or spawn what it wants anyway.
- **The allowed Origin is trusted as a whole.** An XSS in a page served from an allowed origin can use the token that page holds. Allow only the dev server's origin.
- **No TLS** (loopback, plain `ws:`). Traffic on the loopback interface can be seen by an administrator.
- The task's own environment and working directory are inherited from the host; the child's output is not sandboxed.
- No PTY, no interactive input: a task cannot be fed text after it starts.
- A browser extension or another page that already holds the token is the same as the page.

## The page side: the layout builder's Terminal tab (#1997 step 13)

The Terminal tab (`core/modules/layout-builder/bottom-terminal.js`, lazy) is a client of protocol v1. The developer pastes the address and the token the host printed; both live only in the
panel's memory (no storage, no URL, no log) and the token field is emptied on Connect. The tab connects with the subprotocol `pk-dev.<token>` and puts the token, `v: 1` and a string `id` on every
frame. It only connects to `127.0.0.1` or `[::1]`, only ever sends `hello`, `run <task name from the host's own list>` and `cancel`, and shows every output frame with `textContent` (an escape
sequence or an HTML string is text). Nothing typed or read from the page becomes a command line. With no answer it reads "Not connected" and says how to start the host; a host started without `--terminal` reads "Terminal off".

The page that hosts the builder needs one opt-in CSP line for the socket, and nothing else changes: `connect-src 'self' ws://127.0.0.1:<port>` (the port is printed by the host; `script-src` and `style-src` stay `'self'`).
