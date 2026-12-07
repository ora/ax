import { parseArgs } from "node:util";
import { createSetsClient, type SetsClientOptions } from "./api/sets.js";
import { KEY_REFUSAL } from "./auth/api-key-credential";
import type { RefusalWords } from "./auth/credential.js";
import { type PlatformFeature, RUNS_FEATURE, SETS_FEATURE } from "./auth/platform-features.js";
import { SIGN_IN_REFUSAL } from "./auth/sign-in-credential";
import { withCliUsage } from "./cli-usage";
import { dispatch, UsageError } from "./commands/dispatch";
import { journeyCommand, viewRun } from "./commands/journey";
import {
	DEFAULT_WAIT_MINUTES,
	journeySetAgents,
	journeySetCancel,
	journeySetList,
	journeySetRun,
	journeySetView,
} from "./commands/journey-set";
import { wholeNumber } from "./journey-set/args";
import { type RunBinary, runBinary, runExecutable } from "./report/next-line.js";

export { KeyRejectedError, NotSignedInError, SignInEndedError } from "./auth/errors.js";
export const runScopes: readonly string[] = [...RUNS_FEATURE.scopes, ...SETS_FEATURE.scopes];
export const runRefusals: Readonly<Record<"replace-key" | "sign-in-again", RefusalWords>> = {
	"replace-key": KEY_REFUSAL,
	"sign-in-again": SIGN_IN_REFUSAL,
};
export type RunConnection = (feature: PlatformFeature) => Omit<SetsClientOptions, "signal">;

const text = { type: "string" } as const;
const flag = { type: "boolean" } as const;
const output = { json: flag };
const agent = { domain: text, agent: text };
const watching = { wait: text, watch: flag };

async function dispatchRun(rawArgs: string[], connection?: RunConnection): Promise<number> {
	const feature = rawArgs[0] === "set" ? SETS_FEATURE : RUNS_FEATURE;
	const client = connection
		? { makeClient: (signal?: AbortSignal) => createSetsClient({ ...connection(feature), signal }) }
		: {};
	const [command, operation] = rawArgs;
	if (command === "set") {
		const args = rawArgs.slice(2);
		switch (operation) {
			case "create": {
				const { values, positionals } = parseArgs({
					args,
					allowPositionals: true,
					options: {
						...output,
						...agent,
						...watching,
						agents: text,
						levels: flag,
						brand: text,
						docs: text,
						exact: text,
						repeat: text,
						yes: flag,
					},
				});
				return journeySetRun({
					...client,
					goals: positionals,
					flags: {
						domain: values.domain,
						agent: values.agent,
						agents: values.agents,
						levels: Boolean(values.levels),
						brand: values.brand,
						docs: values.docs,
						exact: values.exact,
						repeat: values.repeat,
					},
					yes: Boolean(values.yes),
					wait: values.wait,
					watch: Boolean(values.watch),
					json: Boolean(values.json),
				});
			}
			case "agents": {
				const { values } = parseArgs({ args, options: output });
				return journeySetAgents({ ...client, json: Boolean(values.json) });
			}
			case "list": {
				const { values } = parseArgs({ args, options: output });
				return journeySetList({ ...client, json: Boolean(values.json) });
			}
			case "view": {
				const { values, positionals } = parseArgs({
					args,
					allowPositionals: true,
					options: { ...output, ...watching },
				});
				if (positionals.length !== 1)
					throw new UsageError(`${runExecutable()} run set view needs one set ID.`);
				return journeySetView({
					...client,
					id: positionals[0],
					wait: values.wait,
					watch: Boolean(values.watch),
					json: Boolean(values.json),
				});
			}
			case "cancel": {
				const { values, positionals } = parseArgs({
					args,
					allowPositionals: true,
					options: output,
				});
				if (positionals.length !== 1)
					throw new UsageError(`${runExecutable()} run set cancel needs one set ID.`);
				return journeySetCancel({ ...client, id: positionals[0], json: Boolean(values.json) });
			}
			default:
				throw new UsageError(
					`Use ${runExecutable()} run set create, list, view, cancel or agents.`,
				);
		}
	}
	if (command === "view") {
		const { values, positionals } = parseArgs({
			args: rawArgs.slice(1),
			allowPositionals: true,
			options: { ...output, ...watching },
		});
		if (positionals.length !== 1)
			throw new UsageError(`${runExecutable()} run view needs one run ID.`);
		const wait = values.wait === undefined ? DEFAULT_WAIT_MINUTES : wholeNumber(values.wait);
		if (wait === undefined) throw new UsageError("--wait takes a positive number of minutes.");
		return viewRun(
			positionals[0],
			Boolean(values.json),
			values.watch || values.wait !== undefined ? wait : undefined,
			client.makeClient,
		);
	}
	const { values, positionals } = parseArgs({
		args: rawArgs,
		allowPositionals: true,
		options: { ...output, ...agent, harness: text, model: text },
	});
	if (positionals.length !== 1 || !positionals[0].trim())
		throw new UsageError(
			`${runExecutable()} run takes one goal. Use ${runExecutable()} run set create for a set.`,
		);
	if (values.agent !== undefined) {
		if (values.harness !== undefined || values.model !== undefined)
			throw new UsageError(
				"Pass the harness and optional model together as --agent <harness[/model]>.",
			);
		if (!values.agent.trim() || values.agent.includes(","))
			throw new UsageError("--agent takes one agent as harness or harness/model.");
	}
	return journeyCommand({
		...client,
		intent: positionals[0],
		domain: values.domain,
		agent: values.agent?.trim() ?? values.harness,
		model: values.model,
		json: Boolean(values.json),
	});
}

export const runUsage = (bin = "ax") =>
	[
		'ax run "<goal>" [--domain <site>] [--agent <harness[/model]>] [--json]',
		"ax run view <run-id> [--watch] [--wait <minutes>] [--json]",
		'ax run set create "<goal>" ["<goal>" ...] --domain <site> [--agent <harness[/model]> | --agents <list>]',
		"           [--levels] [--brand <name>] [--docs <url>] [--exact <url>] [--repeat <n>]",
		"           [--yes] [--watch] [--wait <minutes>] [--json]",
		"ax run set list [--json]",
		"ax run set agents [--json]",
		"ax run set view <set-id> [--watch] [--wait <minutes>] [--json]",
		"ax run set cancel <set-id> [--json]",
		"",
		"Sign in to Ora's front with ax login or set ORA_API_KEY. Omit agent selection to use your plan’s default agent.",
		"Set creation previews the run count and asks before launching. Use --yes to confirm.",
	]
		.join("\n")
		.replace(/\bax (?=run|login)/g, `${bin} `);

/** Run the same command with the invoking CLI's credential and API origin. */
export async function executeRun(
	args: string[],
	options: { connection?: RunConnection; bin?: RunBinary; version?: string } = {},
): Promise<number> {
	const bin = options.bin ?? "ax";
	const end = args.indexOf("--");
	const flags = end < 0 ? args : args.slice(0, end);
	if (flags.some((arg) => arg === "--help" || arg === "-h")) {
		console.log(runUsage(bin));
		return 0;
	}
	const invoke = () =>
		dispatch(args, `${bin} run --help`, () => dispatchRun(args, options.connection));
	return runBinary.run(bin, () =>
		options.version ? withCliUsage(options.version, ["run", ...args], invoke, bin) : invoke(),
	);
}
