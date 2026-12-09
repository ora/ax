import { vi } from "vitest";
import type { DocumentSource } from "./document";
import type { GitRunner } from "./references";
import type { RunFileDeps } from "./request-body";

// Documents and scripts in memory, and a git that answers what a test says, for the run-file tests.

export const CWD = "/work";

/** A source holding `files` by absolute path (relative paths are read from CWD) and `stdin`. */
export function memorySource(files: Record<string, string>, stdin = ""): DocumentSource {
	return {
		readFile: async (path) => {
			const absolute = path.startsWith("/") ? path : `${CWD}/${path}`;
			if (absolute in files) return files[absolute];
			throw Object.assign(new Error(`ENOENT: ${absolute}`), { code: "ENOENT" });
		},
		readStdin: async () => stdin,
		cwd: () => CWD,
	};
}

/** A git whose `ls-remote` prints `listing` (null: git is missing or failed). */
export const fakeGit = (
	listing: string | null = null,
): GitRunner & { lsRemote: ReturnType<typeof vi.fn> } => ({
	lsRemote: vi.fn(async () => listing),
});

export function memoryDeps(
	files: Record<string, string>,
	options: { stdin?: string; git?: GitRunner } = {},
): RunFileDeps & { notes: string[] } {
	const notes: string[] = [];
	return {
		source: memorySource(files, options.stdin),
		git: options.git ?? fakeGit(),
		note: (line) => notes.push(line),
		notes,
	};
}
