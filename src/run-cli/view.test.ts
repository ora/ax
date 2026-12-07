import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parse } from "yaml";
import type { AxClient } from "../api/sets";
import { executeRun } from "../run";
import { viewCommand } from "./view";

const RUN = {
	runId: "run-one",
	goal: "Find pricing",
	site: null,
	harness: "claude-code",
	model: "claude-haiku-5-5",
	state: "succeeded",
	params: null,
	setup: { skills: ["triage"] },
};

let stdout: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
	stdout = vi.spyOn(process.stdout, "write").mockReturnValue(true);
	vi.spyOn(console, "log").mockImplementation(() => {});
	vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("ax run view --spec", () => {
	it("prints the run as the document that starts it again", async () => {
		const getRun = vi.fn(async () => RUN);
		const context = {
			origin: () => "https://api.ora.test",
			makeClient: () => ({ getRun }) as unknown as AxClient,
		};
		expect(await viewCommand(["run-one", "--spec"], context)).toBe(0);
		expect(getRun).toHaveBeenCalledWith("run-one");
		expect(parse(String(stdout.mock.calls[0][0]))).toEqual({
			version: 1,
			goal: "Find pricing",
			agent: "claude-code/claude-haiku-5-5",
			setup: { skills: ["triage"] },
		});
	});

	it("refuses --spec with --json, as a usage error", async () => {
		expect(await executeRun(["view", "run-one", "--spec", "--json"])).toBe(2);
	});
});
