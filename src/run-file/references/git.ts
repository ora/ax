import { execFile } from "node:child_process";

// Asking git which commit a branch or tag names, without a shell: `git ls-remote -- <url> <ref> <ref>^{}`
// with the person's own git and credential helpers, never a prompt (no terminal to answer it on). The
// second pattern is load-bearing: git lists an annotated tag's commit (`refs/tags/v1^{}`) only when a
// pattern names it, and without it a tag would be pinned to the tag object instead of its commit.

/** Runs `git ls-remote`; the real one is git on this machine, tests hand in their own. */
export interface GitRunner {
	/** What `git ls-remote <url> <ref> <ref>^{}` printed, or null when git is missing or it failed. */
	lsRemote(url: string, ref: string): Promise<string | null>;
}

const LS_REMOTE_TIMEOUT_MS = 15_000;

export const nodeGit: GitRunner = {
	lsRemote: (url, ref) =>
		new Promise((resolve) => {
			execFile(
				"git",
				["ls-remote", "--", url, ref, `${ref}^{}`],
				{
					timeout: LS_REMOTE_TIMEOUT_MS,
					maxBuffer: 4 * 1024 * 1024,
					windowsHide: true,
					// No terminal prompt and no credential manager window: a repository git cannot read is
					// left for the platform, never waited on.
					env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never" },
				},
				(error, stdout) => resolve(error ? null : String(stdout)),
			);
		}),
};

const COMMIT = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/i;

/** A full commit id (SHA-1 or SHA-256), which needs no resolving. */
export const isFullCommit = (ref: string): boolean => COMMIT.test(ref);

/**
 * The refs `ref` may name, in the order they win: a branch, then an annotated tag's commit (peeled),
 * then the tag itself. A fully qualified `refs/...` names itself (peeled first, for a tag).
 */
function candidatesFor(ref: string): string[] {
	if (ref.startsWith("refs/")) return [`${ref}^{}`, ref];
	return [`refs/heads/${ref}`, `refs/tags/${ref}^{}`, `refs/tags/${ref}`];
}

/** The commit `ref` names in an `ls-remote` listing, or undefined when the listing names none. */
export function commitOf(listing: string, ref: string): string | undefined {
	const byName = new Map<string, string>();
	for (const line of listing.split("\n")) {
		const [commit, name] = line.trim().split(/\s+/);
		if (commit && name && isFullCommit(commit)) byName.set(name, commit);
	}
	for (const candidate of candidatesFor(ref)) {
		const commit = byName.get(candidate);
		if (commit) return commit;
	}
	return undefined;
}
