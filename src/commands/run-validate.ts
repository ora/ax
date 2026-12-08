import { PlatformApiError } from "../api/platform-error";
import { platformBase } from "../api/platform-origins";
import type { RunPreview } from "../api/run-spec";
import { type AxClient, createSetsClient, type SetPreview, type SetRequest } from "../api/sets";
import type { StandaloneRequest } from "../api/standalone";
import { KeyRejectedError } from "../auth/errors";
import { RUNS_FEATURE } from "../auth/platform-features";
import { type PlatformCredentials, platformCredentials } from "../auth/resolve-credential";
import { previewProblem } from "../journey-set/render";
import { errorChain, servedBody } from "../report/error-chain";
import { reportError } from "../report/json-error";
import { axCall, type NextStep, printNext } from "../report/next-line";
import { renderRunPreview, renderSetPreview } from "../run-file/preview-render";
import { documentToValidate, nodeRunFileDeps, type RunFileDeps } from "../run-file/request-body";
import { commandFor, type DocumentKind } from "../run-file/shape";
import { credentialFailure } from "./credential-failure";
import { EXIT } from "./exit-codes";

// `ax run validate -f <file>`: the document sent to the preview of the command it is for. Nothing is
// started. ora decides whether it is valid; ax prints what ora answered (verbatim under --json).
// Exit 0 ora accepts it · 2 ora refuses it (400/422), or it cannot be sent · 3 any other failure.

export interface ValidateInput {
	file: string;
	/** Check it as a set, whatever its shape says. */
	set: boolean;
	json: boolean;
	makeClient?: (signal?: AbortSignal) => AxClient;
	/** Tests only. */
	deps?: RunFileDeps;
	credentials?: PlatformCredentials;
}

/** What validating each kind of document does (Strategy): which preview it asks, how its answer reads. */
interface Validator {
	preview(client: AxClient, body: Record<string, unknown>): Promise<unknown>;
	render(preview: unknown): string;
	/** Why ora's answer, though it answered, means the document cannot be started as it is. */
	problem(preview: unknown): { refused: boolean; message: string } | null;
}

const VALIDATORS: Readonly<Record<DocumentKind, Validator>> = {
	run: {
		preview: (client, body) => client.previewRun(body as unknown as StandaloneRequest),
		render: (preview) => renderRunPreview(preview as RunPreview),
		problem: () => null,
	},
	set: {
		preview: (client, body) => client.preview(body as unknown as SetRequest),
		render: (preview) => renderSetPreview(preview as SetPreview),
		problem: (preview) => {
			const found = previewProblem(preview as SetPreview);
			// Too many runs is the document's to fix; too few runs left on the plan is not.
			return found && { refused: found.reason === "size", message: found.message };
		},
	},
};

/** ora's refusals of a document: the caller's to fix. */
const REFUSED: ReadonlySet<number> = new Set([400, 422]);

function failed(error: unknown, json: boolean, next: NextStep): number {
	const credential = credentialFailure(error, { retry: next.call });
	if (credential) {
		reportError(credential, { json, served: servedBody(error) });
		return credential.refusedByOra ? EXIT.API : EXIT.USAGE;
	}
	if (error instanceof PlatformApiError) {
		const code = (error.payload as { code?: unknown } | null)?.code;
		reportError(
			{
				code: typeof code === "string" ? code : `HTTP_${error.status}`,
				message: error.message,
				next,
			},
			{ json, served: error.payload },
		);
		return REFUSED.has(error.status) ? EXIT.USAGE : EXIT.API;
	}
	const message = error instanceof Error ? error.message : String(error);
	// A platform key ora rejects: the key's own words say what to do, and it is the caller's to fix (as for a set).
	if ([...errorChain(error)].some((each) => each instanceof KeyRejectedError)) {
		reportError({ code: "KEY_REJECTED", message, next }, { json, served: servedBody(error) });
		return EXIT.USAGE;
	}
	reportError(
		{ code: "API_ERROR", message: `ora could not be reached: ${message}`, next },
		{ json },
	);
	return EXIT.API;
}

function clientOf(input: ValidateInput): AxClient {
	if (input.makeClient) return input.makeClient();
	const base = platformBase();
	const credential = (input.credentials ?? platformCredentials()).chain.resolve(base, RUNS_FEATURE);
	return createSetsClient({ base, credential });
}

export async function runValidate(input: ValidateInput): Promise<number> {
	const { json } = input;
	const { kind, body, label } = await documentToValidate(
		input.file,
		input.set,
		input.deps ?? nodeRunFileDeps,
	);
	const again: NextStep = {
		call: axCall([
			"run",
			"validate",
			"-f",
			label,
			...(input.set ? ["--set"] : []),
			...(json ? ["--json"] : []),
		]),
		why: "after correcting the document",
	};
	const validator = VALIDATORS[kind];
	let preview: unknown;
	try {
		preview = await validator.preview(clientOf(input), body);
	} catch (error) {
		return failed(error, json, again);
	}
	if (json) process.stdout.write(`${JSON.stringify(preview, null, 2)}\n`);
	else console.log(validator.render(preview));
	const problem = validator.problem(preview);
	if (problem) console.error(problem.message);
	printNext(problem?.refused ? again : { call: commandFor(kind, label) }, { stderr: json });
	return problem?.refused ? EXIT.USAGE : EXIT.OK;
}
