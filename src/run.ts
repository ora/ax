import { dispatch } from "./commands/dispatch";
import { runCliContext } from "./run-cli/context";
import { dispatchRunArgs } from "./run-cli/registry";

export const runUsage = () =>
	[
		'ax run "<goal>" [--domain <site>] [--agent <harness[/model]>] [--skip-agent-front] [--print-body] [--json]',
		'ax run -f <run.yaml|-> ["<goal>"] [--domain <site>] [--agent <harness[/model]>] [--skip-agent-front] [--print-body] [--json]',
		"ax run view <run-id> [--watch] [--wait <minutes>] [--json] [--spec]",
		'ax run set create "<goal>" ["<goal>" ...] --domain <site> [--agent <harness[/model]> | --agents <list>]',
		"           [--levels] [--brand <name>] [--docs <url>] [--exact <url>] [--repeat <n>]",
		'           [--check "<goal number>:<name>[=<instructions>]" ...]',
		"           [--yes] [--watch] [--wait <minutes>] [--print-body] [--json]",
		'ax run set create -f <set.yaml|-> ["<goal>" ...] [the same flags, which override the file\'s fields]',
		"ax run set list [--json]",
		"ax run set checks [--json]",
		"ax run set agents [--json]",
		"ax run set view <set-id> [--watch] [--wait <minutes>] [--json]",
		"ax run set cancel <set-id> [--json]",
		"ax run validate -f <file|-> [--set] [--json]",
		"ax run init [path] [--set]",
		"ax run schema [--set]",
		"",
		"Sign in to Ora's front with ax login or set ORA_API_KEY. Omit agent selection to use your plan’s default agent.",
		"Set creation previews the run count and asks before launching. Use --yes to confirm.",
		"Single runs and watched run views exit 0 on success, 1 on another terminal state, 2 on error or still active, and 130 on Ctrl-C.",
		"--skip-agent-front runs without Ora: on a site connected to Ora the agent is given the site's own pages.",
		"It needs --domain and an agent that fetches pages itself, such as claude-code; any other run is refused, naming the agents that do.",
		"",
		"A request document (-f, YAML or JSON; - reads stdin) is the request body: goal or goals, site, agent(s),",
		"params, setup (secrets by name, repo, packages, mcp, skills, env) and, for a set, variants.",
		"Flags override its fields. A branch or tag is pinned to its commit before",
		"sending. --print-body prints the body and sends nothing. validate asks ora without starting anything",
		"(exit 0 accepted, 2 refused, 3 API failure). init writes a starter document; schema prints its JSON Schema.",
		"view --spec prints a run as the document that starts it again.",
	].join("\n");

export async function executeRun(args: string[]): Promise<number> {
	const end = args.indexOf("--");
	const flags = end < 0 ? args : args.slice(0, end);
	if (flags.some((arg) => arg === "--help" || arg === "-h")) {
		console.log(runUsage());
		return 0;
	}
	return dispatch(args, "ax run --help", () => dispatchRunArgs(args, runCliContext()));
}
