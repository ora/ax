import type { RunCliContext } from "./context";
import { initCommand, schemaCommand, validateCommand } from "./documents";
import { setCommand } from "./set";
import { singleRunCommand } from "./single";
import { viewCommand } from "./view";

// `ax run ...`: the first word names a subcommand registered here; any other first word is a goal,
// and the arguments start a single run.

type RunSubcommand = (args: string[], context: RunCliContext) => Promise<number>;

const SUBCOMMANDS: ReadonlyMap<string, RunSubcommand> = new Map([
	["set", setCommand],
	["view", viewCommand],
	["validate", validateCommand],
	["init", initCommand],
	["schema", schemaCommand],
]);

export function dispatchRunArgs(rawArgs: string[], context: RunCliContext): Promise<number> {
	const [first, ...rest] = rawArgs;
	const subcommand = first === undefined ? undefined : SUBCOMMANDS.get(first);
	return subcommand ? subcommand(rest, context) : singleRunCommand(rawArgs, context);
}
