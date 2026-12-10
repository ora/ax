import type { SetGoalInput, SetRequest } from "../api/sets";
import type { StandaloneRequest } from "../api/standalone";
import { goalsWithChecks, type SetFlags, setFieldsOf } from "../journey-set/args";
import {
	type DocumentSource,
	type LoadedDocument,
	loadDocument,
	nodeDocumentSource,
} from "./document";
import { type GitRunner, nodeGit, resolveReferences } from "./references";
import { RunFileError } from "./run-file-error";
import { assertKind, type DocumentKind, kindOf } from "./shape";

// A request document becomes the body ax sends: read, routed to its command, the flags given laid
// over its same-named fields, and its local references resolved. The fields themselves are the
// platform's to accept or refuse (an unknown one is refused there, not here).

/** What reading a document needs; tests hand in their own. */
export interface RunFileDeps {
	source: DocumentSource;
	git: GitRunner;
	/** A line for the person: what a local reference resolved to. */
	note(line: string): void;
}

export const nodeRunFileDeps: RunFileDeps = {
	source: nodeDocumentSource,
	git: nodeGit,
	note: (line) => console.error(line),
};

/** The flags `ax run` lays over a document: the goal typed, `--domain`, `--agent` (or `--harness`), `--model`, `--skip-agent-front`. */
export interface RunOverrides {
	goal?: string;
	site?: string;
	agent?: string;
	model?: string;
	skipAgentFront?: boolean;
}

const given = (fields: Record<string, unknown>): Record<string, unknown> =>
	Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined));

function resolved(document: LoadedDocument, body: Record<string, unknown>, deps: RunFileDeps) {
	return resolveReferences(body, {
		baseDir: document.baseDir,
		readFile: (path) => deps.source.readFile(path),
		git: deps.git,
		note: deps.note,
	});
}

/** `ax run -f <file>`: the single run's body. */
export async function runBodyFromFile(
	file: string,
	overrides: RunOverrides,
	deps: RunFileDeps = nodeRunFileDeps,
): Promise<StandaloneRequest> {
	const document = await loadDocument(file, deps.source);
	assertKind(document.body, "run", document.label);
	const body = { ...document.body, ...given({ ...overrides }) };
	return (await resolved(document, body, deps)) as unknown as StandaloneRequest;
}

/** `ax run set create -f <file>`: the set's body; goals typed replace the document's. */
export async function setBodyFromFile(
	file: string,
	goals: readonly string[],
	flags: SetFlags,
	deps: RunFileDeps = nodeRunFileDeps,
): Promise<SetRequest> {
	const document = await loadDocument(file, deps.source);
	assertKind(document.body, "set", document.label);
	const fields = setFieldsOf(flags);
	if ("problem" in fields) throw new RunFileError(fields.problem);
	const body: Record<string, unknown> = {
		...document.body,
		...fields.fields,
		...(goals.length > 0 ? { goals: [...goals] } : {}),
	};
	// A `--check` names a goal by its number in the goals the set ends up with: typed, or the document's.
	if (flags.check?.length) {
		if (!Array.isArray(body.goals))
			throw new RunFileError(`--check needs goals, typed or in ${document.label}, to number.`);
		const withChecks = goalsWithChecks(body.goals as SetGoalInput[], flags.check);
		if ("problem" in withChecks) throw new RunFileError(withChecks.problem);
		body.goals = withChecks.goals;
	}
	return (await resolved(document, body, deps)) as unknown as SetRequest;
}

/**
 * `ax run validate -f <file>`: the body and the command it is for. `set` asks for a set; otherwise the
 * document's shape says, and a document that shows neither is a single run.
 */
export async function documentToValidate(
	file: string,
	set: boolean,
	deps: RunFileDeps = nodeRunFileDeps,
): Promise<{ kind: DocumentKind; body: Record<string, unknown>; label: string }> {
	const document = await loadDocument(file, deps.source);
	const kind: DocumentKind = set ? "set" : (kindOf(document.body) ?? "run");
	assertKind(document.body, kind, document.label);
	return { kind, body: await resolved(document, document.body, deps), label: document.label };
}
