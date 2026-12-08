import { parseArgs } from "node:util";
import { defineCommand } from "citty";
import { SECRETS_FEATURE, scopeList } from "../auth/platform-features";
import { dispatch, UsageError } from "./dispatch";
import { secretsCreate, secretsDelete, secretsList } from "./secrets";

// `ax secrets <operation>`: each operation registered by name (the core never switches over them).
// There is deliberately no flag that takes a value: a secret's value on the command line would land
// in shell history and in every process listing.

export const secretsUsage = () =>
	[
		"ax secrets list [--json]",
		"ax secrets create <name> [--json]       # the value: a hidden prompt, or stdin",
		"ax secrets delete <name> [--json]",
		"",
		"Your organization's named secrets on Ora's front. A run or set document names one under",
		"setup.secrets (ENV: <name>); ora reads its value when the run starts and never shows it again.",
		"create reads the value from a hidden prompt at a terminal, else from stdin:",
		'  printf %s "$TOKEN" | ax secrets create linear-api-key',
		"Never on the command line. One trailing line break is dropped; an empty value is refused.",
		"delete finds the secret by its name in the list, then deletes it.",
		"--json prints ora's answer as served (null for a delete, which has no body).",
		"",
		`Sign in with ax login, or set ORA_API_KEY to a key with ${scopeList(SECRETS_FEATURE)}.`,
		"Secrets are also created in Studio, under Settings → Secrets.",
		"Exit codes: 0 done · 2 usage, no credential, or ora refused (a name taken, reserved or invalid,",
		"no secret by that name, a rejected key) · 3 the API failed · 130 Ctrl-C at the prompt.",
	].join("\n");

type SecretsOperation = (args: string[]) => Promise<number>;

const output = { json: { type: "boolean" } } as const;

/** The one name an operation acts on. */
function nameOf(positionals: string[], operation: string): string {
	if (positionals.length === 1 && positionals[0].length > 0) return positionals[0];
	// The words are never echoed: a value typed in the wrong place must not reach the screen or a log.
	if (positionals.length > 1)
		throw new UsageError(
			`ax secrets ${operation} takes one name. A value is never given on the command line: create reads it from a hidden prompt or stdin.`,
		);
	throw new UsageError(`ax secrets ${operation} needs the secret's name.`);
}

const OPERATIONS: ReadonlyMap<string, SecretsOperation> = new Map<string, SecretsOperation>([
	[
		"list",
		async (args) => {
			const { values } = parseArgs({ args, options: output });
			return secretsList({ json: Boolean(values.json) });
		},
	],
	[
		"create",
		async (args) => {
			const { values, positionals } = parseArgs({ args, allowPositionals: true, options: output });
			return secretsCreate({ name: nameOf(positionals, "create"), json: Boolean(values.json) });
		},
	],
	[
		"delete",
		async (args) => {
			const { values, positionals } = parseArgs({ args, allowPositionals: true, options: output });
			return secretsDelete({ name: nameOf(positionals, "delete"), json: Boolean(values.json) });
		},
	],
]);

/** `ax secrets <operation> ...`, usage mistakes reported as every command reports them (exit 2). */
export function executeSecrets(args: string[]): Promise<number> {
	return dispatch(args, "ax secrets --help", async () => {
		const [operation, ...rest] = args;
		const run = operation === undefined ? undefined : OPERATIONS.get(operation);
		if (!run) throw new UsageError("Use ax secrets list, create <name> or delete <name>.");
		return run(rest);
	});
}

export const secrets = defineCommand({
	meta: {
		name: "secrets",
		description:
			"List, create or delete your organization's named secrets on Ora's front (exit codes: 0 done, 2 usage or refused, 3 API error, 130 Ctrl-C)",
	},
	async run({ rawArgs }) {
		process.exitCode = await executeSecrets(rawArgs);
	},
});
