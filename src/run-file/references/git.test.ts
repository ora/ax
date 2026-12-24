import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { commitOf, nodeGit } from "./git";

// A real repository on this machine, asked through the real `git ls-remote`. An annotated tag is the case a
// hand-written listing hides: git lists its commit (`refs/tags/v1^{}`) only when a pattern names it.
describe("nodeGit with a real repository", () => {
	let dir = "";
	let url = "";
	let tagged = "";
	let tagObject = "";
	let head = "";
	const git = (...args: string[]): string =>
		execFileSync(
			"git",
			[
				"-c",
				"user.name=ax",
				"-c",
				"user.email=ax@example.com",
				"-c",
				"commit.gpgSign=false",
				"-c",
				"tag.gpgSign=false",
				...args,
			],
			{ cwd: dir, encoding: "utf8" },
		).trim();

	beforeAll(() => {
		dir = mkdtempSync(join(tmpdir(), "ax-git-"));
		git("init", "-q");
		git("symbolic-ref", "HEAD", "refs/heads/main");
		git("commit", "-q", "--allow-empty", "-m", "first");
		tagged = git("rev-parse", "HEAD");
		git("tag", "-a", "v1", "-m", "release");
		tagObject = git("rev-parse", "v1");
		git("commit", "-q", "--allow-empty", "-m", "second");
		head = git("rev-parse", "HEAD");
		url = pathToFileURL(dir).href;
	});
	afterAll(() => rmSync(dir, { recursive: true, force: true }));

	it("pins an annotated tag to its commit, not to the tag object", async () => {
		expect(tagObject).not.toBe(tagged);
		expect(commitOf((await nodeGit.lsRemote(url, "v1")) ?? "", "v1")).toBe(tagged);
	});

	it("pins a fully qualified tag to its commit too", async () => {
		const listing = await nodeGit.lsRemote(url, "refs/tags/v1");
		expect(commitOf(listing ?? "", "refs/tags/v1")).toBe(tagged);
	});

	it("still pins a branch to its newest commit", async () => {
		expect(commitOf((await nodeGit.lsRemote(url, "main")) ?? "", "main")).toBe(head);
	});
});
