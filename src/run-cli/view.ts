import { parseArgs } from "node:util";
import { UsageError } from "../commands/dispatch";
import { viewRun } from "../commands/journey";
import { DEFAULT_WAIT_MINUTES } from "../commands/journey-set";
import { runSpecPrinter } from "../commands/run-spec";
import { wholeNumber } from "../journey-set/args";
import { runExecutable } from "../report/next-line";
import type { RunCliContext } from "./context";
import { flag, output, watching } from "./options";

/** `ax run view <run-id> [--watch] [--wait <minutes>] [--json] [--spec]`. */
export async function viewCommand(args: string[], context: RunCliContext): Promise<number> {
	const { values, positionals } = parseArgs({
		args,
		allowPositionals: true,
		options: { ...output, ...watching, spec: flag },
	});
	if (positionals.length !== 1)
		throw new UsageError(`${runExecutable()} run view needs one run ID.`);
	if (values.spec && (values.json || values.watch || values.wait !== undefined))
		throw new UsageError(
			"--spec prints the run's request document as YAML; leave out --json, --watch and --wait.",
		);
	const wait = values.wait === undefined ? DEFAULT_WAIT_MINUTES : wholeNumber(values.wait);
	if (wait === undefined) throw new UsageError("--wait takes a positive number of minutes.");
	return viewRun(
		positionals[0],
		Boolean(values.json),
		values.watch || values.wait !== undefined ? wait : undefined,
		context.makeClient,
		values.spec ? runSpecPrinter(context.origin()) : undefined,
	);
}
