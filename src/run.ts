import { KEY_REFUSAL } from "./auth/api-key-credential";
import type { RefusalWords } from "./auth/credential.js";
import { RUNS_FEATURE, SECRET_BINDING_FEATURE } from "./auth/platform-features.js";
import { SIGN_IN_REFUSAL } from "./auth/sign-in-credential";
import { withCliUsage } from "./cli-usage";
import { dispatch } from "./commands/dispatch";
import { type RunBinary, runBinary } from "./report/next-line.js";
import { type RunConnection, runCliContext } from "./run-cli/context.js";
import { dispatchRunArgs } from "./run-cli/registry";

export { KeyRejectedError, NotSignedInError, SignInEndedError } from "./auth/errors.js";
export type { RunConnection } from "./run-cli/context.js";
export const runScopes: readonly string[] = [
	...RUNS_FEATURE.scopes,
	...SECRET_BINDING_FEATURE.scopes,
];
export const runRefusals: Readonly<Record<"replace-key" | "sign-in-again", RefusalWords>> = {
	"replace-key": KEY_REFUSAL,
	"sign-in-again": SIGN_IN_REFUSAL,
};

function dispatchRun(rawArgs: string[], connection?: RunConnection): Promise<number> {
	return dispatchRunArgs(rawArgs, runCliContext(connection));
}

export const runUsage = (bin = "ax") =>
	[
		'ax run "<goal>" [--domain <site>] [--agent <harness[/model]>] [--print-body] [--json]',
		'ax run -f <run.yaml|-> ["<goal>"] [--domain <site>] [--agent <harness[/model]>] [--print-body] [--json]',
		"ax run view <run-id> [--watch] [--wait <minutes>] [--json] [--spec]",
		'ax run set create "<goal>" ["<goal>" ...] --domain <site> [--agent <harness[/model]> | --agents <list>]',
		"           [--levels] [--brand <name>] [--docs <url>] [--exact <url>] [--repeat <n>]",
		"           [--yes] [--watch] [--wait <minutes>] [--print-body] [--json]",
		'ax run set create -f <set.yaml|-> ["<goal>" ...] [the same flags, which override the file\'s fields]',
		"ax run set list [--json]",
		"ax run set agents [--json]",
		"ax run set view <set-id> [--watch] [--wait <minutes>] [--json]",
		"ax run set cancel <set-id> [--json]",
		"ax run validate -f <file|-> [--set] [--json]",
		"ax run init [path] [--set]",
		"ax run schema [--set]",
		"",
		"Sign in to Ora's front with ax login or set ORA_API_KEY. Omit agent selection to use your plan’s default agent.",
		"Set creation previews the run count and asks before launching. Use --yes to confirm.",
		"",
		"A request document (-f, YAML or JSON; - reads stdin) is the request body: goal or goals, site, agent(s),",
		"params, setup (secrets by name, repo, script, packages, mcp, skills, env) and, for a set, variants.",
		"Flags override its fields. A script file is read and a branch or tag is pinned to its commit before",
		"sending. --print-body prints the body and sends nothing. validate asks ora without starting anything",
		"(exit 0 accepted, 2 refused, 3 API failure). init writes a starter document; schema prints its JSON Schema.",
		"view --spec prints a run as the document that starts it again.",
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
