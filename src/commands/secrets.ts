import { PlatformApiError } from "../api/platform-error";
import { platformBase } from "../api/platform-origins";
import {
	createSecretsClient,
	type SecretEntry,
	type SecretList,
	type SecretsClient,
} from "../api/secrets";
import { KeyRejectedError } from "../auth/errors";
import { SECRETS_FEATURE } from "../auth/platform-features";
import { type PlatformCredentials, platformCredentials } from "../auth/resolve-credential";
import { errorChain, servedBody } from "../report/error-chain";
import { type CommandError, reportError } from "../report/json-error";
import { axCall, type NextStep, placeholder, printNext, type Word } from "../report/next-line";
import {
	isEmptyValue,
	processValueInput,
	readSecretValue,
	type SecretValueInput,
} from "../secrets/value";
import { plain } from "../ui/ansi";
import { credentialFailure } from "./credential-failure";
import { EXIT } from "./exit-codes";

// `ax secrets list | create | delete`: the organization's named secrets on Studio's v1 API. A run
// or set document names a secret under `setup.secrets`; this is where one is made. ax never shows,
// prints or logs a value: create reads it from a hidden prompt or stdin and sends it in the request
// body, and the platform never serves it back. Lines for a person go to stderr under --json, where
// stdout carries the platform's answer as served.
// Exit 0 done · 2 the caller's to fix (a usage mistake, no credential, a refusal: a name taken,
// reserved or invalid, an unknown name, a rejected key) · 3 the platform failed · 130 Ctrl-C.

/** Ctrl-C at the hidden prompt. */
export const INTERRUPTED = 130;

export interface SecretsSeams {
	/** Which credential signs the calls: ax's own chain unless a test hands one in. */
	credentials?: PlatformCredentials;
	/** The fetch the client sends with. Tests hand in a fake server. */
	fetch?: typeof fetch;
	/** Where create reads the value. Tests hand in a stand-in. */
	valueInput?: SecretValueInput;
}

/** The platform's refusals that are the caller's to fix (exit 2); anything else is the platform failing (exit 3). */
const CALLERS_TO_FIX: ReadonlySet<number> = new Set([400, 403, 404, 409, 422]);

/** A code-shaped word (`secret_name_taken`), as the secrets door names its refusals in `error`. */
const CODE_WORD = /^[A-Za-z][A-Za-z0-9_.]*$/;

/** The code a refusal names: its `code`, else a code-shaped `error`, else the HTTP status. */
function refusalCode(error: PlatformApiError): string {
	const body = (error.payload ?? {}) as { code?: unknown; error?: unknown };
	if (typeof body.code === "string") return body.code;
	if (typeof body.error === "string" && CODE_WORD.test(body.error)) return body.error;
	return `HTTP_${error.status}`;
}

function fail(error: CommandError, exit: number, json: boolean, served?: unknown): number {
	reportError(error, { json, served });
	return exit;
}

/**
 * A failed call as an exit code, with the platform's own body under --json. A credential's failure
 * (none, a sign-in that ended, an address ax will not send one to) reads as it does for every
 * command. `next` is the way on; `nextFor` may name a better one for a refusal ora gave.
 */
function failedCall(
	error: unknown,
	json: boolean,
	next: NextStep,
	nextFor: (code: string, status: number) => NextStep | undefined = () => undefined,
): number {
	const credential = credentialFailure(error, { retry: next.call });
	if (credential)
		return fail(
			credential,
			credential.refusedByOra ? EXIT.API : EXIT.USAGE,
			json,
			servedBody(error),
		);
	if (error instanceof PlatformApiError) {
		const code = refusalCode(error);
		const exit = CALLERS_TO_FIX.has(error.status) ? EXIT.USAGE : EXIT.API;
		const step = nextFor(code, error.status) ?? next;
		return fail({ code, message: error.message, next: step }, exit, json, error.payload);
	}
	const message = error instanceof Error ? error.message : String(error);
	// A platform key ora rejects: the key's own words say what to do, and it is the caller's to fix.
	if ([...errorChain(error)].some((each) => each instanceof KeyRejectedError))
		return fail({ code: "KEY_REJECTED", message, next }, EXIT.USAGE, json, servedBody(error));
	return fail(
		{ code: "API_ERROR", message: `ora could not be reached: ${message}`, next },
		EXIT.API,
		json,
	);
}

/** A client signing with the first credential the chain holds for this platform; none is a NotSignedInError. */
function clientOf(seams: SecretsSeams): SecretsClient {
	const base = platformBase();
	const credential = (seams.credentials ?? platformCredentials()).chain.resolve(
		base,
		SECRETS_FEATURE,
	);
	return createSecretsClient({ base, credential, fetch: seams.fetch });
}

const withJson = (words: string[], json: boolean) => [...words, ...(json ? ["--json"] : [])];
const listStep = (json = false): NextStep => ({
	call: axCall(withJson(["secrets", "list"], json)),
});
const createStep = (name: Word): string => axCall(["secrets", "create", name]);

/** `2026-12-01T09:30:00.000Z` -> `2026-12-01`; anything else as served. */
function dateOf(served: string | undefined): string {
	if (served === undefined) return "";
	return /^\d{4}-\d{2}-\d{2}T/.test(served) ? served.slice(0, 10) : served;
}

/** The names, in the platform's order, each with the date it was created when the list says. */
export function renderSecretList(list: SecretList): string {
	if (list.secrets.length === 0) return "No secrets in your organization yet.";
	const names = list.secrets.map((secret) => plain(secret.name));
	const width = Math.max("NAME".length, ...names.map((name) => name.length));
	const dated = list.secrets.some((secret) => secret.createdAt !== undefined);
	const row = (name: string, created: string) =>
		dated ? `${name.padEnd(width)}  ${created}`.trimEnd() : name;
	return [
		row("NAME", "CREATED"),
		...list.secrets.map((secret, i) => row(names[i], plain(dateOf(secret.createdAt)))),
	].join("\n");
}

export async function secretsList(input: { json: boolean } & SecretsSeams): Promise<number> {
	const { json } = input;
	try {
		const list = await clientOf(input).list();
		if (json) process.stdout.write(`${JSON.stringify(list, null, 2)}\n`);
		else console.log(renderSecretList(list));
		printNext(
			list.secrets.length === 0
				? { call: createStep(placeholder("name")), why: "store one; its value is read hidden" }
				: {
						call: axCall(["run", "init"]),
						why: "a starter run document; it names a secret under setup.secrets",
					},
			{ stderr: json },
		);
		return EXIT.OK;
	} catch (error) {
		return failedCall(error, json, { ...listStep(json), why: "once that is fixed" });
	}
}

/** How a run or set document names a secret, printed once it exists. */
export function namingLines(name: string): string[] {
	return [
		"A run or set document names it under setup.secrets, by the environment variable the run reads it as:",
		"",
		"  setup:",
		"    secrets:",
		`      ENV: ${plain(name)}`,
	];
}

/** The way on after a create ora refused, by what it refused. */
function createRefusalStep(name: string) {
	return (code: string, status: number): NextStep | undefined => {
		if (status === 409)
			return {
				...listStep(),
				why: `the names in use: choose another, or delete ${name} first to replace its value`,
			};
		if (code === "secret_name_reserved")
			return {
				call: createStep(placeholder("name")),
				why: "with another name: this one is reserved for a platform service",
			};
		if (status === 422 || status === 400)
			return {
				call: createStep(placeholder("name")),
				why: "with a name ora accepts (its reasons above)",
			};
		return undefined;
	};
}

export async function secretsCreate(
	input: { name: string; json: boolean } & SecretsSeams,
): Promise<number> {
	const { name, json } = input;
	const retry: NextStep = {
		call: createStep(name),
		why: `with the value typed at the prompt, or piped in: printf %s "$VALUE" | ${createStep(name)}`,
	};
	let client: SecretsClient;
	try {
		// The credential first: nobody types a secret only to learn ax has nothing to send it with.
		client = clientOf(input);
	} catch (error) {
		return failedCall(error, json, retry);
	}
	const read = await readSecretValue(input.valueInput ?? processValueInput(), name);
	if ("interrupted" in read)
		return fail(
			{
				code: "INTERRUPTED",
				message: "Stopped: nothing was sent, no secret created.",
				next: retry,
			},
			INTERRUPTED,
			json,
		);
	if (isEmptyValue(read.value))
		return fail(
			{
				code: "EMPTY_VALUE",
				message: `The value for ${name} is empty: nothing was sent, no secret created.`,
				next: retry,
			},
			EXIT.USAGE,
			json,
		);
	try {
		const created = await client.create({ name, value: read.value });
		const said = [
			`Created the secret ${plain(name)}. Its value will never be shown again.`,
			...namingLines(name),
			"",
		];
		if (json) {
			process.stdout.write(`${JSON.stringify(created, null, 2)}\n`);
			console.error(said.join("\n"));
		} else console.log(said.join("\n"));
		printNext(
			{
				call: axCall(["run", "validate", "-f", placeholder("file")]),
				why: "once the document names it",
			},
			{ stderr: json },
		);
		return EXIT.OK;
	} catch (error) {
		return failedCall(
			error,
			json,
			{ ...listStep(json), why: `whether ${name} was created before trying again` },
			createRefusalStep(name),
		);
	}
}

export async function secretsDelete(
	input: { name: string; json: boolean } & SecretsSeams,
): Promise<number> {
	const { name, json } = input;
	const next: NextStep = { ...listStep(), why: "your organization's secrets, by name" };
	let found: SecretEntry | undefined;
	try {
		const client = clientOf(input);
		// The door deletes by id; a person names a secret. The list is where one becomes the other.
		found = (await client.list()).secrets.find((secret) => secret.name === name);
		if (found?.id !== undefined) await client.remove(found.id);
	} catch (error) {
		return failedCall(error, json, next);
	}
	if (!found)
		return fail(
			{
				code: "SECRET_NOT_FOUND",
				message: `Your organization has no secret named ${name}: nothing was deleted.`,
				next,
			},
			EXIT.USAGE,
			json,
		);
	if (found.id === undefined)
		return fail(
			{
				code: "SECRET_ID_WITHHELD",
				message: `ora lists ${name} without its id for this credential, as it does for a Viewer: deleting a secret needs a role that manages the organization's secrets.`,
				next: { call: axCall(["whoami"]), why: "the account and organization ax uses" },
			},
			EXIT.USAGE,
			json,
		);
	// DELETE answers 204 with no body: under --json that is `null`, as ax front prints one.
	if (json) process.stdout.write("null\n");
	else console.log(`Deleted the secret ${plain(name)}.`);
	printNext(listStep(json), { stderr: json });
	return EXIT.OK;
}
