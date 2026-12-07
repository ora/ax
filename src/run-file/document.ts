import { readFile } from "node:fs/promises";
import { dirname, extname, resolve } from "node:path";
import { parse as parseYaml } from "yaml";
import { RunFileError } from "./run-file-error";

// A request document as ax reads it: the file IS the request body, in JSON or YAML. Nothing here
// checks a field (the platform refuses what it does not take); it reads the text, parses it in the
// format the file names, and says where a relative reference in it starts from.

/** Where a document's text comes from. The real one reads the disk and stdin; tests hand in their own. */
export interface DocumentSource {
	readFile(path: string): Promise<string>;
	readStdin(): Promise<string>;
	cwd(): string;
}

export interface LoadedDocument {
	/** The request fields, as the document wrote them. */
	body: Record<string, unknown>;
	/** Where a relative path in the document starts: the document's own directory, or the working directory for stdin. */
	baseDir: string;
	/** The document as the person named it, for messages: its path, or `-` for stdin. */
	label: string;
}

/** One format a document can be written in (Strategy): which extensions name it and how it parses. */
interface DocumentFormat {
	readonly name: string;
	readonly extensions: readonly string[];
	parse(text: string): unknown;
}

const FORMATS: readonly DocumentFormat[] = [
	{ name: "JSON", extensions: [".json"], parse: (text) => JSON.parse(text) },
	{ name: "YAML", extensions: [".yaml", ".yml"], parse: (text) => parseYaml(text) },
];

export const STDIN = "-";

export const nodeDocumentSource: DocumentSource = {
	readFile: (path) => readFile(path, "utf8"),
	async readStdin() {
		const chunks: Buffer[] = [];
		for await (const chunk of process.stdin) chunks.push(Buffer.from(chunk));
		return Buffer.concat(chunks).toString("utf8");
	},
	cwd: () => process.cwd(),
};

const firstLine = (error: unknown): string =>
	(error instanceof Error ? error.message : String(error)).split("\n")[0];

/**
 * The formats to try, in order: the one the extension names, else JSON and then YAML (stdin, or an
 * extension that names neither). The last one's error is the one reported.
 */
function formatsFor(path: string): readonly DocumentFormat[] {
	const extension = extname(path).toLowerCase();
	const named = FORMATS.find((format) => format.extensions.includes(extension));
	return named ? [named] : FORMATS;
}

function parseIn(text: string, formats: readonly DocumentFormat[], label: string): unknown {
	let failure: unknown;
	for (const format of formats) {
		try {
			return format.parse(text);
		} catch (error) {
			failure = error;
		}
	}
	const names = formats.map((format) => format.name).join(" or ");
	throw new RunFileError(`${label} is not valid ${names}: ${firstLine(failure)}`);
}

/** Read and parse the document `path` names (`-` for stdin). Its top level must be a mapping of fields. */
export async function loadDocument(
	path: string,
	source: DocumentSource = nodeDocumentSource,
): Promise<LoadedDocument> {
	const stdin = path === STDIN;
	let text: string;
	try {
		text = stdin ? await source.readStdin() : await source.readFile(path);
	} catch (error) {
		const code = (error as { code?: unknown }).code;
		throw new RunFileError(
			`Cannot read ${stdin ? "stdin" : path}${typeof code === "string" ? ` (${code})` : `: ${firstLine(error)}`}`,
		);
	}
	const name = stdin ? "stdin" : path;
	const body = parseIn(text, stdin ? FORMATS : formatsFor(path), name);
	if (body === null || typeof body !== "object" || Array.isArray(body))
		throw new RunFileError(
			`${name} must hold one mapping of request fields (goal, site, agent, setup, ...), not ${Array.isArray(body) ? "a list" : body === null ? "nothing" : `a ${typeof body}`}`,
		);
	// `$schema` names the JSON Schema an editor completes the file with; it is not a request field,
	// and the platform refuses fields it does not know.
	const { $schema: _schema, ...fields } = body as Record<string, unknown>;
	return {
		body: fields,
		baseDir: stdin ? source.cwd() : dirname(resolve(source.cwd(), path)),
		label: path,
	};
}
