import { parseArgs } from "node:util";
import { defineCommand } from "citty";
import { executeRun, runUsage } from "../run";
import { dispatch, UsageError } from "./dispatch";

export { runUsage };

import { reportError } from "../report/json-error";
import { axCall, placeholder } from "../report/next-line";
import { deepJourneyCommand } from "./deep-journey";
import { EXIT } from "./exit-codes";

const text = { type: "string" } as const;
const flag = { type: "boolean" } as const;
const output = { json: flag };

/** citty exposes --no-stream as stream: false for the deep-journey alias. */
export function noStreamFlag(args: Record<string, unknown>): boolean {
	return args.stream === false || args["no-stream"] === true;
}

export const journey = defineCommand({
	meta: {
		name: "journey",
		description: "Run a curated task or a partner task on ora's public journey API.",
	},
	async run({ rawArgs }) {
		process.exitCode = await dispatch(rawArgs, "ax journey --help", async () => {
			const { values, positionals } = parseArgs({
				args: rawArgs,
				allowPositionals: true,
				options: {
					...output,
					domain: text,
					intent: text,
					agent: text,
					"api-key": text,
					"no-stream": flag,
				},
			});
			if (!values.domain?.trim()) {
				const json = Boolean(values.json);
				const next = {
					call: axCall(["journey", "--domain", placeholder("domain"), ...(json ? ["--json"] : [])]),
					why: "ora picks the task",
				};
				reportError(
					{ code: "INVALID_TARGET", message: "--domain names the site the agent works on", next },
					{ json },
				);
				return EXIT.USAGE;
			}
			if (positionals.length > 1)
				throw new UsageError(
					"journey takes one public task. To run a set on Ora's front, use ax run set create.",
				);
			return deepJourneyCommand({
				url: values.domain,
				task: positionals[0],
				intent: values.intent,
				agent: values.agent,
				apiKey: values["api-key"],
				noStream: Boolean(values["no-stream"]),
				json: Boolean(values.json),
				via: "journey",
			});
		});
	},
});

export const run = defineCommand({
	meta: { name: "run", description: "Run an evaluation on Ora's front." },
	async run({ rawArgs }) {
		process.exitCode = await executeRun(rawArgs);
	},
});

export const journeyUsage = () =>
	[
		"ax journey --domain <site> [--intent <id>] [--agent <id>] [--no-stream] [--json]",
		'ax journey "<partner task>" --domain <site> [--api-key <key>] [--agent <id>] [--no-stream] [--json]',
		"",
		"Curated tasks are free. A custom task needs an ora partner key (--api-key or ORA_PARTNER_API_KEY).",
		"The ax deep-journey <url> alias also accepts --task.",
	].join("\n");
