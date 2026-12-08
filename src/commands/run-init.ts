import { writeFileSync } from "node:fs";
import { extname } from "node:path";
import { reportError } from "../report/json-error";
import { axCall, placeholder, printNext } from "../report/next-line";
import type { DocumentKind } from "../run-file/shape";
import { STARTER_FILE, starterDocument } from "../run-file/starter";
import { EXIT } from "./exit-codes";

/** The starter is YAML, so it is written only under a YAML name. */
const YAML_EXTENSIONS: ReadonlySet<string> = new Set([".yaml", ".yml"]);

// `ax run init [path] [--set]`: a commented starter request document, written where the person asks
// and never over a file that is already there. It is the person's document, not ax's configuration.

export interface InitInput {
	path?: string;
	set: boolean;
	/** The platform origin the document's schema line points at. */
	origin: string;
	/** Tests only: writes `content` to `path`, failing with EEXIST when it exists. */
	write?: (path: string, content: string) => void;
}

const writeNew = (path: string, content: string) => writeFileSync(path, content, { flag: "wx" });

export function runInit(input: InitInput): number {
	const kind: DocumentKind = input.set ? "set" : "run";
	const path = input.path ?? STARTER_FILE[kind];
	const retry = {
		call: axCall(["run", "init", placeholder("path"), ...(input.set ? ["--set"] : [])]),
	};
	if (!YAML_EXTENSIONS.has(extname(path).toLowerCase())) {
		reportError(
			{
				code: "INVALID_ARGUMENT",
				message: `ax run init writes YAML; name a .yaml or .yml file, not ${path}.`,
				next: retry,
			},
			{ json: false },
		);
		return EXIT.USAGE;
	}
	try {
		(input.write ?? writeNew)(path, starterDocument(kind, input.origin, path, "ax"));
	} catch (error) {
		const code = (error as { code?: unknown }).code;
		reportError(
			{
				code: code === "EEXIST" ? "FILE_EXISTS" : "WRITE_FAILED",
				message:
					code === "EEXIST"
						? `${path} already exists, and ax run init never overwrites a file. Name another path.`
						: `Could not write ${path}${typeof code === "string" ? ` (${code})` : ""}.`,
				next: retry,
			},
			{ json: false },
		);
		return EXIT.USAGE;
	}
	console.log(`Wrote ${path}: a starter ${kind === "set" ? "set" : "run"} to edit.`);
	printNext(
		{ call: axCall(["run", "validate", "-f", path]), why: "ora checks it; nothing is started" },
		{ stderr: false },
	);
	return EXIT.OK;
}
