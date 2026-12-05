---
type: added
issue: 1997
---
The Dev tools package ships a local dev host (`tools/dev-host/dev-host.mjs`) for the layout builder's coming Terminal panel: a loopback-only WebSocket server with a per-launch token, an Origin allow-list and size, rate and concurrency limits. It refuses every task unless started with `--terminal`, and then runs only tasks from a registry you supply (a fixed command, no shell, declared and validated arguments). There is no UI yet; the threat model is `docs/dev-host-threat-model.md`.
