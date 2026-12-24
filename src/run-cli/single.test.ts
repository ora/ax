import { describe, expect, it } from "vitest";
import {
	type JourneyCommandInput,
	sameRun,
	standaloneRequestOf,
	type TypedRun,
} from "../commands/journey";
import { singleRunArgs } from "./single";

// The call a result or a failed launch suggests after `ax run -f <file>` with overrides typed beside it. Read
// back by the CLI's own parser, it must make the run the person started, never the one the document alone makes.
describe("the same run again, after a document run", () => {
	const typedArgs = [
		"-f",
		"run.yaml",
		"Find the docs instead",
		"--domain",
		"x.com",
		"--agent",
		"codex",
	];
	const first = singleRunArgs(typedArgs);
	const documentRun = (typed: TypedRun): JourneyCommandInput => ({
		intent: "the document's goal",
		json: false,
		document: { file: "run.yaml", request: { goal: "the document's goal" }, typed },
	});

	it("carries the goal, the site and the agent typed beside -f", () => {
		expect(sameRun(documentRun(first.typed))).toEqual(["run", ...typedArgs]);
	});

	it("reads back as the same document and the same overrides, so the same request", () => {
		const again = singleRunArgs(sameRun(documentRun(first.typed)).slice(1));
		expect(again.file).toBe("run.yaml");
		expect(again.typed).toEqual(first.typed);
		expect(standaloneRequestOf(again.typed)).toEqual(standaloneRequestOf(first.typed));
	});

	it("keeps --harness and --model as typed", () => {
		const typed = singleRunArgs(["-f", "run.yaml", "--harness", "codex", "--model", "gpt-5"]).typed;
		expect(singleRunArgs(sameRun(documentRun(typed)).slice(1)).typed).toEqual(typed);
	});

	it("types --skip-agent-front into the request, and back into the same call", () => {
		const typed = singleRunArgs([
			"Find the docs",
			"--domain",
			"x.com",
			"--agent",
			"claude-code",
			"--skip-agent-front",
		]).typed;
		expect(standaloneRequestOf({ ...typed, intent: typed.intent ?? "" })).toEqual({
			goal: "Find the docs",
			site: "x.com",
			agent: "claude-code",
			skipAgentFront: true,
		});
		const beside = singleRunArgs(["-f", "run.yaml", "--skip-agent-front"]).typed;
		expect(sameRun(documentRun(beside))).toEqual(["run", "-f", "run.yaml", "--skip-agent-front"]);
	});

	it("leaves the field out when the flag is not typed, so a document's own value stands", () => {
		const typed = singleRunArgs(["Find the docs", "--domain", "x.com"]).typed;
		expect(typed).not.toHaveProperty("skipAgentFront");
		expect(standaloneRequestOf({ ...typed, intent: typed.intent ?? "" })).toEqual({
			goal: "Find the docs",
			site: "x.com",
		});
	});

	it("names only the document when nothing was typed beside it", () => {
		expect(sameRun(documentRun(singleRunArgs(["-f", "run.yaml"]).typed))).toEqual([
			"run",
			"-f",
			"run.yaml",
		]);
	});
});
