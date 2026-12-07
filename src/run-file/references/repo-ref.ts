import { commitOf, isFullCommit } from "./git";
import { isRecord, type SetupReference } from "./reference";

// `setup.repo.ref` as a branch or a tag: pinned to its commit with the person's own git, so a
// private repository's branch works (the platform never reads a secret's value, so it cannot list a
// private repository's refs). When git cannot say, the ref is sent as written and the platform
// resolves a public repository itself.

const isHttps = (url: string): boolean => URL.canParse(url) && new URL(url).protocol === "https:";

export const repoRef: SetupReference = {
	async resolve(setup, context) {
		const repo = setup.repo;
		if (!isRecord(repo) || typeof repo.url !== "string" || typeof repo.ref !== "string")
			return setup;
		const ref = repo.ref.trim();
		// Only an https URL goes to git, and never a word git would read as an option.
		if (!ref || isFullCommit(ref) || ref.startsWith("-") || !isHttps(repo.url)) return setup;
		const where = `${context.where}.repo`;
		const listing = await context.git.lsRemote(repo.url, ref);
		if (listing === null) {
			context.note(
				`${where}: git could not read ${repo.url}, so "${ref}" is sent as written (ora resolves a public repository's branch or tag itself).`,
			);
			return setup;
		}
		const commit = commitOf(listing, ref);
		if (!commit) {
			context.note(`${where}: ${repo.url} has no branch or tag "${ref}"; it is sent as written.`);
			return setup;
		}
		context.note(`${where}: "${ref}" is commit ${commit}.`);
		return { ...setup, repo: { ...repo, ref: commit } };
	},
};
