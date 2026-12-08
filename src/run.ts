import { parseArgs } from "node:util";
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

const text = { type: "string" } as const;
const flag = { type: "boolean" } as const;
const output = { json: flag };
const agent = { domain: text, agent: text };
const watching = { wait: text, watch: flag };

async function dispatchRun(rawArgs: string[]): Promise<number> {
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
				return journeySetAgents({ json: Boolean(values.json) });
			}
			case "list": {
				const { values } = parseArgs({ args, options: output });
				return journeySetList({ json: Boolean(values.json) });
			}
			case "view": {
				const { values, positionals } = parseArgs({
					args,
					allowPositionals: true,
					options: { ...output, ...watching },
				});
				if (positionals.length !== 1) throw new UsageError(`ax run set view needs one set ID.`);
				return journeySetView({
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
				if (positionals.length !== 1) throw new UsageError(`ax run set cancel needs one set ID.`);
				return journeySetCancel({ id: positionals[0], json: Boolean(values.json) });
			}
			default:
				throw new UsageError(`Use ax run set create, list, view, cancel or agents.`);
		}
	}
	if (command === "view") {
		const { values, positionals } = parseArgs({
			args: rawArgs.slice(1),
			allowPositionals: true,
			options: { ...output, ...watching },
		});
		if (positionals.length !== 1) throw new UsageError(`ax run view needs one run ID.`);
		const wait = values.wait === undefined ? DEFAULT_WAIT_MINUTES : wholeNumber(values.wait);
		if (wait === undefined) throw new UsageError("--wait takes a positive number of minutes.");
		return viewRun(
			positionals[0],
			Boolean(values.json),
			values.watch || values.wait !== undefined ? wait : undefined,
		);
	}
	const { values, positionals } = parseArgs({
		args: rawArgs,
		allowPositionals: true,
		options: { ...output, ...agent, harness: text, model: text },
	});
	if (positionals.length !== 1 || !positionals[0].trim())
		throw new UsageError(`ax run takes one goal. Use ax run set create for a set.`);
	if (values.agent !== undefined) {
		if (values.harness !== undefined || values.model !== undefined)
			throw new UsageError(
				"Pass the harness and optional model together as --agent <harness[/model]>.",
			);
		if (!values.agent.trim() || values.agent.includes(","))
			throw new UsageError("--agent takes one agent as harness or harness/model.");
	}
	return journeyCommand({
		intent: positionals[0],
		domain: values.domain,
		agent: values.agent?.trim() ?? values.harness,
		model: values.model,
		json: Boolean(values.json),
	});
}

export const runUsage = () =>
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
		"Single runs and watched run views exit 0 on success, 1 on another terminal state, 2 on error or still active, and 130 on Ctrl-C.",
	].join("\n");

export async function executeRun(args: string[]): Promise<number> {
	const end = args.indexOf("--");
	const flags = end < 0 ? args : args.slice(0, end);
	if (flags.some((arg) => arg === "--help" || arg === "-h")) {
		console.log(runUsage());
		return 0;
	}
	return dispatch(args, "ax run --help", () => dispatchRun(args));
}
