#!/usr/bin/env node
// CLI of the local dev host: node dev-host.mjs [--terminal] --origin <url>... [--tasks <registry.json>]
// The registry file is JSON: { name: { argv: [...], args?: {...} } } (see tasks.mjs). Prints the port and the launch token to the
// developer's own terminal once; the token is never logged and a new one is made each launch.
import fs from 'node:fs';
import { startDevHost } from './host.mjs';

const argv = process.argv.slice(2);
const opts = { terminal: false, origins: [], tasks: null };
for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--terminal') opts.terminal = true;
    else if (argv[i] === '--origin' && argv[i + 1]) opts.origins.push(argv[++i]);
    else if (argv[i] === '--tasks' && argv[i + 1]) opts.tasks = argv[++i];
    else { process.stderr.write(`dev-host: unknown option "${argv[i]}" (a bind address cannot be chosen: loopback only)\n`); process.exit(2); }
}
if (!opts.origins.length) { process.stderr.write('dev-host: pass at least one --origin <url> (the page that may connect)\n'); process.exit(2); }
const tasks = opts.tasks ? JSON.parse(fs.readFileSync(opts.tasks, 'utf8')) : {};
const h = await startDevHost({ tasks, terminal: opts.terminal, origins: opts.origins });
process.stdout.write(`dev host: ws://127.0.0.1:${h.port}  token: ${h.token}  terminal: ${h.terminal ? 'ON' : 'off'}\n`);
process.on('SIGINT', () => h.close().then(() => process.exit(0)));
