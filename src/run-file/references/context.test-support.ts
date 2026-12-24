import { CWD, fakeGit, memorySource } from "../memory-deps.test-support";
import type { GitRunner } from "./git";
import type { ReferenceContext } from "./reference";

/** A context for one top-level setup, reading `files` and asking `git`; its notes are collected. */
export function contextFor(
	files: Record<string, string> = {},
	git: GitRunner = fakeGit(),
): ReferenceContext & { notes: string[] } {
	const notes: string[] = [];
	return {
		where: "setup",
		baseDir: CWD,
		readFile: memorySource(files).readFile,
		git,
		note: (line) => notes.push(line),
		notes,
	};
}
