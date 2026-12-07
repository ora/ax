import { parseArgs } from "node:util";
import { UsageError } from "../commands/dispatch";
import {
	journeySetAgents,
	journeySetCancel,
	journeySetList,
	journeySetRun,
	journeySetView,
} from "../commands/journey-set";
import { setRequestOf } from "../journey-set/args";
import { runExecutable } from "../report/next-line";
import { setBodyFromFile } from "../run-file/request-body";
import type { RunCliContext } from "./context";
import { agent, documentInput, flag, output, text, watching } from "./options";
import { printBody } from "./print-body";

// `ax run set <operation>`: each operation registered by name (the core never switches over them).

type SetOperation = (args: string[], context: RunCliContext) => Promise<number>;

const create: SetOperation = async (args, context) => {
	const { values, positionals } = parseArgs({
		args,
		allowPositionals: true,
		options: {
			...output,
			...agent,
			...watching,
			...documentInput,
			agents: text,
			levels: flag,
			brand: text,
			docs: text,
			exact: text,
			repeat: text,
			yes: flag,
		},
	});
	const flags = {
		domain: values.domain,
		agent: values.agent,
		agents: values.agents,
		levels: Boolean(values.levels),
		brand: values.brand,
		docs: values.docs,
		exact: values.exact,
		repeat: values.repeat,
	};
	const file = values.file;
	const document =
		file === undefined
			? undefined
			: { file, request: await setBodyFromFile(file, positionals, flags) };
	if (values["print-body"]) {
		const built = document ?? setRequestOf(positionals, flags);
		if ("problem" in built) throw new UsageError(built.problem);
		return printBody(built.request, ["run", "set", "create", ...args]);
	}
	return journeySetRun({
		makeClient: context.makeClient,
		goals: positionals,
		flags,
		document,
		yes: Boolean(values.yes),
		wait: values.wait,
		watch: Boolean(values.watch),
		json: Boolean(values.json),
	});
};

const agents: SetOperation = async (args, context) => {
	const { values } = parseArgs({ args, options: output });
	return journeySetAgents({ makeClient: context.makeClient, json: Boolean(values.json) });
};

const list: SetOperation = async (args, context) => {
	const { values } = parseArgs({ args, options: output });
	return journeySetList({ makeClient: context.makeClient, json: Boolean(values.json) });
};

const view: SetOperation = async (args, context) => {
	const { values, positionals } = parseArgs({
		args,
		allowPositionals: true,
		options: { ...output, ...watching },
	});
	if (positionals.length !== 1)
		throw new UsageError(`${runExecutable()} run set view needs one set ID.`);
	return journeySetView({
		makeClient: context.makeClient,
		id: positionals[0],
		wait: values.wait,
		watch: Boolean(values.watch),
		json: Boolean(values.json),
	});
};

const cancel: SetOperation = async (args, context) => {
	const { values, positionals } = parseArgs({ args, allowPositionals: true, options: output });
	if (positionals.length !== 1)
		throw new UsageError(`${runExecutable()} run set cancel needs one set ID.`);
	return journeySetCancel({
		makeClient: context.makeClient,
		id: positionals[0],
		json: Boolean(values.json),
	});
};

const OPERATIONS: ReadonlyMap<string, SetOperation> = new Map([
	["create", create],
	["agents", agents],
	["list", list],
	["view", view],
	["cancel", cancel],
]);

/** `ax run set <operation> ...`. */
export async function setCommand(args: string[], context: RunCliContext): Promise<number> {
	const [operation, ...rest] = args;
	const run = operation === undefined ? undefined : OPERATIONS.get(operation);
	if (!run)
		throw new UsageError(`Use ${runExecutable()} run set create, list, view, cancel or agents.`);
	return run(rest, context);
}
