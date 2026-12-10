import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { kindOf } from "./shape";
import { renderRunSpec, runSpecOf } from "./spec";

const RUN = {
	goal: "Find how to create an issue: the API, not the UI",
	site: "linear.app",
	harness: "codex",
	model: "gpt-5.4-mini",
	params: { reasoningEffort: "high" as const },
	setup: { secrets: { LINEAR_API_KEY: "linear-api-key" }, env: ["LINEAR_API_KEY"] },
};

describe("renderRunSpec", () => {
	const text = renderRunSpec(RUN, "https://api.ora.test");

	it("starts with the line that points an editor at the run schema", () => {
		expect(text.split("\n")[0]).toBe(
			"# yaml-language-server: $schema=https://api.ora.test/studio/v1/schemas/run.json",
		);
	});

	it("is the run's own request as a run document", () => {
		expect(parse(text)).toEqual({
			version: 1,
			goal: RUN.goal,
			site: "linear.app",
			agent: "codex/gpt-5.4-mini",
			params: { reasoningEffort: "high" },
			setup: RUN.setup,
		});
		expect(kindOf(parse(text))).toBe("run");
	});
});

describe("runSpecOf", () => {
	it("keeps a run without Ora a run without Ora, and leaves the field out of any other", () => {
		expect(runSpecOf({ ...RUN, skipAgentFront: true })).toMatchObject({ skipAgentFront: true });
		expect(runSpecOf(RUN)).not.toHaveProperty("skipAgentFront");
	});

	it("leaves the site out when the run had none", () => {
		expect(runSpecOf({ ...RUN, site: null })).not.toHaveProperty("site");
	});

	it("names the harness alone when the run has no model", () => {
		expect(runSpecOf({ ...RUN, model: null }).agent).toBe("codex");
	});

	it("leaves params out when the run has none", () => {
		expect(runSpecOf({ ...RUN, params: null })).not.toHaveProperty("params");
	});

	it("leaves setup out when the run has none", () => {
		expect(runSpecOf({ ...RUN, setup: null })).not.toHaveProperty("setup");
	});

	it("leaves setup out on a platform that predates it", () => {
		const { setup: _setup, ...older } = RUN;
		expect(runSpecOf(older)).not.toHaveProperty("setup");
	});
});
