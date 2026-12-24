import { describe, expect, it } from "vitest";
import { CWD, memoryDeps } from "./memory-deps.test-support";
import { documentToValidate, runBodyFromFile, setBodyFromFile } from "./request-body";

const RUN = "goal: Find pricing\nsite: linear.app\nagent: codex\nmodel: gpt-5.4-mini\n";
const SET = "site: linear.app\ngoals: [Find pricing]\nagents: [codex]\nrepeat: 2\n";
const runDeps = () => memoryDeps({ [`${CWD}/run.yaml`]: RUN });
const setDeps = () => memoryDeps({ [`${CWD}/set.yaml`]: SET });
const noFlags = { levels: false };

describe("runBodyFromFile", () => {
	it("sends the document as written when no flag is given", async () => {
		expect(await runBodyFromFile("run.yaml", {}, runDeps())).toEqual({
			goal: "Find pricing",
			site: "linear.app",
			agent: "codex",
			model: "gpt-5.4-mini",
		});
	});

	it("replaces the goal with the one typed", async () => {
		const body = await runBodyFromFile("run.yaml", { goal: "Find the docs" }, runDeps());
		expect(body.goal).toBe("Find the docs");
	});

	it("replaces the site with --domain", async () => {
		const body = await runBodyFromFile("run.yaml", { site: "stripe.com" }, runDeps());
		expect(body.site).toBe("stripe.com");
	});

	it("replaces the agent with --agent", async () => {
		const body = await runBodyFromFile("run.yaml", { agent: "claude-code" }, runDeps());
		expect(body.agent).toBe("claude-code");
	});

	it("replaces the model with --model", async () => {
		const body = await runBodyFromFile("run.yaml", { model: "gpt-5.5" }, runDeps());
		expect(body.model).toBe("gpt-5.5");
	});

	it("refuses a set document, naming the set command", async () => {
		await expect(runBodyFromFile("set.yaml", {}, setDeps())).rejects.toThrow(
			"ax run set create -f set.yaml",
		);
	});
});

describe("setBodyFromFile", () => {
	it("adds each --check to the document's goal it numbers, keeping the checks the document gives", async () => {
		const deps = memoryDeps({
			[`${CWD}/set.yaml`]:
				"site: linear.app\ngoals:\n  - Find pricing\n  - text: Find the API\n    checks: [{ name: cites-source }]\n",
		});
		const flags = { ...noFlags, check: ["2:names-endpoint=Names the endpoint", "1:cites-source"] };
		const body = await setBodyFromFile("set.yaml", [], flags, deps);
		expect(body.goals).toEqual([
			{ text: "Find pricing", checks: [{ name: "cites-source" }] },
			{
				text: "Find the API",
				checks: [
					{ name: "cites-source" },
					{ name: "names-endpoint", instructions: "Names the endpoint" },
				],
			},
		]);
	});

	it("numbers --check against the goals typed when they replace the document's", async () => {
		const body = await setBodyFromFile(
			"set.yaml",
			["a", "b"],
			{ ...noFlags, check: ["2:x"] },
			setDeps(),
		);
		expect(body.goals).toEqual(["a", { text: "b", checks: [{ name: "x" }] }]);
	});

	it("refuses a --check whose goal number is past the goals", async () => {
		await expect(
			setBodyFromFile("set.yaml", [], { ...noFlags, check: ["2:x"] }, setDeps()),
		).rejects.toThrow("numbered 1 to 1");
	});

	it("sends the document as written when no flag is given", async () => {
		expect(await setBodyFromFile("set.yaml", [], noFlags, setDeps())).toEqual({
			site: "linear.app",
			goals: ["Find pricing"],
			agents: ["codex"],
			repeat: 2,
		});
	});

	it("replaces the goals with the ones typed", async () => {
		const body = await setBodyFromFile("set.yaml", ["a", "b"], noFlags, setDeps());
		expect(body.goals).toEqual(["a", "b"]);
	});

	it("replaces the agents with --agents", async () => {
		const flags = { ...noFlags, agents: "claude-code, codex/gpt-5.4-mini" };
		const body = await setBodyFromFile("set.yaml", [], flags, setDeps());
		expect(body.agents).toEqual(["claude-code", "codex/gpt-5.4-mini"]);
	});

	it("replaces the agents with the one --agent names", async () => {
		const body = await setBodyFromFile(
			"set.yaml",
			[],
			{ ...noFlags, agent: "claude-code" },
			setDeps(),
		);
		expect(body.agents).toEqual(["claude-code"]);
	});

	it("replaces the site with --domain", async () => {
		const body = await setBodyFromFile(
			"set.yaml",
			[],
			{ ...noFlags, domain: "stripe.com" },
			setDeps(),
		);
		expect(body.site).toBe("stripe.com");
	});

	it("replaces the repeat with --repeat, as a number", async () => {
		const body = await setBodyFromFile("set.yaml", [], { ...noFlags, repeat: "5" }, setDeps());
		expect(body.repeat).toBe(5);
	});

	it("adds levels with --levels", async () => {
		const body = await setBodyFromFile("set.yaml", [], { levels: true }, setDeps());
		expect(body.levels).toBe(true);
	});

	it("refuses a --repeat that is no number", async () => {
		const flags = { ...noFlags, repeat: "many" };
		await expect(setBodyFromFile("set.yaml", [], flags, setDeps())).rejects.toThrow("--repeat");
	});

	it("refuses a run document, naming the run command", async () => {
		await expect(setBodyFromFile("run.yaml", [], noFlags, runDeps())).rejects.toThrow(
			"ax run -f run.yaml",
		);
	});
});

describe("documentToValidate", () => {
	it("checks a set document as a set", async () => {
		expect((await documentToValidate("set.yaml", false, setDeps())).kind).toBe("set");
	});

	it("checks a run document as a run", async () => {
		expect((await documentToValidate("run.yaml", false, runDeps())).kind).toBe("run");
	});

	it("checks a document of neither shape as a run, or as a set when --set says so", async () => {
		const deps = () => memoryDeps({ [`${CWD}/setup.yaml`]: "setup:\n  env: [A]\n" });
		expect((await documentToValidate("setup.yaml", false, deps())).kind).toBe("run");
		expect((await documentToValidate("setup.yaml", true, deps())).kind).toBe("set");
	});

	it("refuses --set for a run document", async () => {
		await expect(documentToValidate("run.yaml", true, runDeps())).rejects.toThrow("single run");
	});
});
