import { RunFileError } from "../run-file-error";
import { commitOf, isFullCommit } from "./git";
import { isRecord, type SetupReference } from "./reference";

// `setup.repo.ref` as a branch or a tag: pinned to its commit with the person's own git, so a
// private repository's branch works (the platform never reads a secret's value, so it cannot list a
// private repository's refs). When git cannot say, the ref is sent as written and the platform
// resolves a public repository itself.

const isHttps = (url: string): boolean => URL.canParse(url) && new URL(url).protocol === "https:";

/**
 * A repository address with a username or password in it. That credential would reach git, every line
 * that names the address and the request (where the run keeps it), so the document is refused first, in
 * words that never repeat the address. A private repository's token is named in `repo.token` instead.
 */
const carriesCredential = (url: string): boolean => {
	if (!URL.canParse(url)) return false;
	const parsed = new URL(url);
	return parsed.username !== "" || parsed.password !== "";
};

/** How a line names a repository: its host and path, never a credential, a query or a fragment. */
const shown = (url: string): string => {
	const parsed = new URL(url);
	return `${parsed.host}${parsed.pathname}`;
};

export const repoRef: SetupReference = {
	async resolve(setup, context) {
		const repo = setup.repo;
		if (!isRecord(repo) || typeof repo.url !== "string") return setup;
		const where = `${context.where}.repo`;
		if (carriesCredential(repo.url))
			throw new RunFileError(
				`${where}.url: a repository address must not carry a username or password. Name a secret in repo.token instead.`,
			);
		if (typeof repo.ref !== "string") return setup;
		const ref = repo.ref.trim();
		// Only an https URL goes to git, and never a word git would read as an option.
		if (!ref || isFullCommit(ref) || ref.startsWith("-") || !isHttps(repo.url)) return setup;
		const listing = await context.git.lsRemote(repo.url, ref);
		if (listing === null) {
			context.note(
				`${where}: git could not read ${shown(repo.url)}, so "${ref}" is sent as written (ora resolves a public repository's branch or tag itself).`,
			);
			return setup;
		}
		const commit = commitOf(listing, ref);
		if (!commit) {
			context.note(
				`${where}: ${shown(repo.url)} has no branch or tag "${ref}"; it is sent as written.`,
			);
			return setup;
		}
		context.note(`${where}: "${ref}" is commit ${commit}.`);
		return { ...setup, repo: { ...repo, ref: commit } };
	},
};
