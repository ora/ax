import { describe, expect, it } from "vitest";
import { fakeGit } from "../memory-deps.test-support";
import { contextFor } from "./context.test-support";
import { commitOf } from "./git";
import { repoRef } from "./repo-ref";

const SHA_MAIN = "1".repeat(40);
const SHA_TAG_OBJECT = "2".repeat(40);
const SHA_TAG_COMMIT = "3".repeat(40);
const SHA_256 = "a".repeat(64);
const REPO_URL = "https://github.com/acme/private-app";

const repo = (ref: string, url = REPO_URL) => ({ repo: { url, ref, path: "app" } });

describe("repoRef", () => {
	it("pins a branch to the commit git lists for it", async () => {
		const git = fakeGit(
			`${SHA_MAIN}\trefs/heads/main\n${"9".repeat(40)}\trefs/heads/feature/main\n`,
		);
		const context = contextFor({}, git);
		const resolved = await repoRef.resolve(repo("main"), context);
		expect(resolved).toEqual({ repo: { url: REPO_URL, ref: SHA_MAIN, path: "app" } });
		expect(git.lsRemote).toHaveBeenCalledWith(REPO_URL, "main");
		expect(context.notes).toEqual([`setup.repo: "main" is commit ${SHA_MAIN}.`]);
	});

	it("leaves a full commit as it is, without asking git", async () => {
		const git = fakeGit(`${SHA_MAIN}\trefs/heads/main\n`);
		expect(await repoRef.resolve(repo(SHA_TAG_COMMIT), contextFor({}, git))).toEqual(
			repo(SHA_TAG_COMMIT),
		);
		expect(git.lsRemote).not.toHaveBeenCalled();
	});

	it("leaves a SHA-256 commit as it is, without asking git", async () => {
		const git = fakeGit();
		await repoRef.resolve(repo(SHA_256), contextFor({}, git));
		expect(git.lsRemote).not.toHaveBeenCalled();
	});

	it("leaves the ref as written when git cannot read the repository", async () => {
		const context = contextFor({}, fakeGit(null));
		expect(await repoRef.resolve(repo("main"), context)).toEqual(repo("main"));
		expect(context.notes[0]).toContain("git could not read");
	});

	it("leaves the ref as written when the repository has no such branch or tag", async () => {
		const context = contextFor({}, fakeGit(`${SHA_MAIN}\trefs/heads/main\n`));
		expect(await repoRef.resolve(repo("develop"), context)).toEqual(repo("develop"));
		expect(context.notes[0]).toContain('no branch or tag "develop"');
	});

	it("never hands git a URL that is not https", async () => {
		const git = fakeGit(`${SHA_MAIN}\trefs/heads/main\n`);
		await repoRef.resolve(repo("main", "ext::sh -c touch% /tmp/x"), contextFor({}, git));
		expect(git.lsRemote).not.toHaveBeenCalled();
	});

	it("never hands git a ref it would read as an option", async () => {
		const git = fakeGit(`${SHA_MAIN}\trefs/heads/main\n`);
		await repoRef.resolve(repo("--upload-pack=touch"), contextFor({}, git));
		expect(git.lsRemote).not.toHaveBeenCalled();
	});
});

describe("commitOf", () => {
	const listing = [
		`${SHA_MAIN}\trefs/heads/v1`,
		`${SHA_TAG_OBJECT}\trefs/tags/v1`,
		`${SHA_TAG_COMMIT}\trefs/tags/v1^{}`,
		`${SHA_TAG_OBJECT}\trefs/tags/v2`,
		`${SHA_TAG_COMMIT}\trefs/tags/v2^{}`,
		`${SHA_TAG_OBJECT}\trefs/tags/v3`,
	].join("\n");

	it("prefers a branch over a tag of the same name", () => {
		expect(commitOf(listing, "v1")).toBe(SHA_MAIN);
	});

	it("prefers an annotated tag's commit over the tag object", () => {
		expect(commitOf(listing, "v2")).toBe(SHA_TAG_COMMIT);
	});

	it("takes a lightweight tag's commit", () => {
		expect(commitOf(listing, "v3")).toBe(SHA_TAG_OBJECT);
	});

	it("reads a fully qualified ref as itself, peeled first", () => {
		expect(commitOf(listing, "refs/tags/v2")).toBe(SHA_TAG_COMMIT);
	});

	it("finds nothing for a name the listing only ends with", () => {
		expect(commitOf(`${SHA_MAIN}\trefs/heads/feature/main\n`, "main")).toBeUndefined();
	});
});
