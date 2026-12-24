# Discord cluster calls

Detritus 1.0.0-rc.2 disables remote evaluation by default. Each worker registers the handlers in `src/clustercalls.ts` before connecting its first shard. Keep evaluation disabled.

## Upgrade from RC1

Run `npm ci` and `npm test` with the updated lockfile, then rebuild and restart the manager and workers together. The manager and workers need matching IPC support. A command refresh alone leaves the old manager and installed dependencies in place.

## What to check

- Compare shard, usage and memory reports with two or more clusters. Missing workers show a question mark in the shard and memory tables and contribute nothing to totals.
- Search by emoji name and ID. Check a server on another shard and use the owner-only shared server lookup. Guild counts go directly to the owning shard. The existing permission check runs before the lookup.
- Run the owner refresh command on a test bot. Ready workers reload handlers and commands. Workers still starting report their stage. The five-minute timeout applies only to refresh. Only the voice flag crosses the process boundary. Pulling, compiling and requesting a rolling restart stay with the invoking command.

Named handlers are callable by every worker. Keep command permissions at the entry point, validate handler inputs and resolve files on the receiving worker. Check each broadcast result's `ok` flag and use its `clusterId` when reporting errors. A targeted call returns a single result or rejects.
