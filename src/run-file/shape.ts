import { axCall } from "../report/next-line";
import { RunFileError } from "./run-file-error";

// Which command a document is for. A set lists goals (or variants, or several agents); a single run
// has one goal. This is routing only: every other field is the platform's to accept or refuse.

export type DocumentKind = "run" | "set";

const isSetShaped = (body: Record<string, unknown>): boolean =>
	"goals" in body || "variants" in body || Array.isArray(body.agents);
const isRunShaped = (body: Record<string, unknown>): boolean => "goal" in body;

/** The command a document is for, by its shape; undefined when it shows neither (or both, see {@link assertKind}). */
export function kindOf(body: Record<string, unknown>): DocumentKind | undefined {
	const set = isSetShaped(body);
	const run = isRunShaped(body);
	if (set === run) return undefined;
	return set ? "set" : "run";
}

/** The command a document of each kind is sent with. */
export const commandFor = (kind: DocumentKind, label: string): string =>
	axCall(kind === "set" ? ["run", "set", "create", "-f", label] : ["run", "-f", label]);

/** Refuse a document shaped for the other command, naming the command it is for. */
export function assertKind(body: Record<string, unknown>, expected: DocumentKind, label: string) {
	const set = isSetShaped(body);
	const run = isRunShaped(body);
	if (set && run)
		throw new RunFileError(
			`${label} has both goal and a set's fields (goals, variants or a list of agents). A single run has one goal; a set lists goals.`,
		);
	if (expected === "run" && set)
		throw new RunFileError(
			`${label} is a set (it has goals, variants or a list of agents). Start it with ${commandFor("set", label)}`,
		);
	if (expected === "set" && run)
		throw new RunFileError(
			`${label} is a single run (it has goal). Start it with ${commandFor("run", label)}`,
		);
}
