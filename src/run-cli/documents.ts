import { parseArgs } from "node:util";
import { UsageError } from "../commands/dispatch";
import { runInit } from "../commands/run-init";
import { runSchema } from "../commands/run-schema";
import { runValidate } from "../commands/run-validate";
import { runExecutable } from "../report/next-line";
import type { RunCliContext } from "./context";
import { flag, output } from "./options";

// The request document's own subcommands: check one with ora, start one, and read the schema.

/** `ax run validate -f <file|-> [--set] [--json]`. */
export async function validateCommand(args: string[], context: RunCliContext): Promise<number> {
	const { values } = parseArgs({
		args,
		options: { ...output, file: { type: "string", short: "f" }, set: flag },
	});
	if (values.file === undefined)
		throw new UsageError(`${runExecutable()} run validate needs -f <file> (or -f - for stdin).`);
	return runValidate({
		file: values.file,
		set: Boolean(values.set),
		json: Boolean(values.json),
		makeClient: context.makeClient,
	});
}

/** `ax run init [path] [--set]`. */
export async function initCommand(args: string[], context: RunCliContext): Promise<number> {
	const { values, positionals } = parseArgs({
		args,
		allowPositionals: true,
		options: { set: flag },
	});
	if (positionals.length > 1)
		throw new UsageError(`${runExecutable()} run init takes at most one path.`);
	return runInit({ path: positionals[0], set: Boolean(values.set), origin: context.origin() });
}

/** `ax run schema [--set]`. */
export async function schemaCommand(args: string[], context: RunCliContext): Promise<number> {
	const { values } = parseArgs({ args, options: { set: flag } });
	return runSchema({ set: Boolean(values.set), origin: context.origin() });
}
