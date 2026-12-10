// The flags `run` subcommands share, as `node:util` parseArgs options.

export const text = { type: "string" } as const;
export const flag = { type: "boolean" } as const;
export const output = { json: flag };
export const agent = { domain: text, agent: text };
/** `--skip-agent-front`: the run reads its site without Ora (the request's `skipAgentFront`). */
export const withoutOra = { "skip-agent-front": flag };
export const watching = { wait: text, watch: flag };
/** A request document (`-f <path|->`) and printing the body it resolves to instead of sending it. */
export const documentInput = { file: { type: "string", short: "f" }, "print-body": flag } as const;
