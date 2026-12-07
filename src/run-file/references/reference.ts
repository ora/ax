import type { GitRunner } from "./git";

// A local reference in a request document: something on this machine (a script file, a branch a
// private repository resolves) that the platform cannot read, turned into what the request sends.
// Transport only: a reference is resolved to the same thing, written out, never judged.

/** One setup's fields, as the document wrote them. */
export type SetupFields = Record<string, unknown>;

export interface ReferenceContext {
	/** Where the setup sits in the document, for messages: `setup` or `variants[1].setup`. */
	where: string;
	/** Where a relative path in the document starts. */
	baseDir: string;
	readFile(path: string): Promise<string>;
	git: GitRunner;
	/** A line for the person (stderr): what was resolved, or why it was left as written. */
	note(line: string): void;
}

/** One kind of local reference (Strategy). Registered in `SETUP_REFERENCES`; the core never names one. */
export interface SetupReference {
	/** The setup to send, with this kind of reference resolved. The input is never changed. */
	resolve(setup: SetupFields, context: ReferenceContext): Promise<SetupFields>;
}

export const isRecord = (value: unknown): value is Record<string, unknown> =>
	value !== null && typeof value === "object" && !Array.isArray(value);
