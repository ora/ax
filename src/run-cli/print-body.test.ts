import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { executeRun } from "../run";

// --print-body through the command itself: the body a run or a set would send, flags and local
// references resolved, printed on stdout, and nothing sent.

let dir: string;
let stdout: ReturnType<typeof vi.spyOn>;

const printed = () =>
	JSON.parse(stdout.mock.calls.map((call: unknown[]) => String(call[0])).join(""));

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "ax-print-body-"));
	vi.stubGlobal("fetch", vi.fn());
	stdout = vi.spyOn(process.stdout, "write").mockReturnValue(true);
	vi.spyOn(console, "error").mockImplementation(() => {});
	vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe("--print-body", () => {
	it("prints a run document's body, its script read, and sends nothing", async () => {
		writeFileSync(join(dir, "setup.sh"), "echo ready\n");
		const file = join(dir, "run.yaml");
		writeFileSync(file, "goal: Find pricing\nsetup:\n  script:\n    file: ./setup.sh\n");
		expect(await executeRun(["-f", file, "--print-body"])).toBe(0);
		expect(printed()).toEqual({
			goal: "Find pricing",
			setup: { script: { run: "echo ready\n", runtime: "bash" } },
		});
		expect(fetch).not.toHaveBeenCalled();
	});

	it("prints the flags laid over the document", async () => {
		const file = join(dir, "run.json");
		writeFileSync(file, '{"goal":"Find pricing","site":"linear.app"}');
		expect(await executeRun(["-f", file, "--domain", "stripe.com", "--print-body"])).toBe(0);
		expect(printed()).toEqual({ goal: "Find pricing", site: "stripe.com" });
	});

	it("prints the body a typed goal and flags make, without a document", async () => {
		expect(await executeRun(["Find pricing", "--agent", "codex", "--print-body"])).toBe(0);
		expect(printed()).toEqual({ goal: "Find pricing", agent: "codex" });
		expect(fetch).not.toHaveBeenCalled();
	});

	it("prints a set document's body with the goals typed", async () => {
		const file = join(dir, "set.yaml");
		writeFileSync(file, "site: linear.app\ngoals: [a]\nrepeat: 2\n");
		expect(await executeRun(["set", "create", "-f", file, "b", "c", "--print-body"])).toBe(0);
		expect(printed()).toEqual({ site: "linear.app", goals: ["b", "c"], repeat: 2 });
		expect(fetch).not.toHaveBeenCalled();
	});

	it("refuses a set document given to ax run, as a usage error naming the set command", async () => {
		const file = join(dir, "set.yaml");
		writeFileSync(file, "site: linear.app\ngoals: [a]\n");
		expect(await executeRun(["-f", file, "--print-body"])).toBe(2);
		expect(console.error).toHaveBeenCalledWith(
			expect.stringContaining(`ax run set create -f ${file}`),
		);
		expect(stdout).not.toHaveBeenCalled();
	});

	it("refuses a local skill folder before printing anything", async () => {
		const file = join(dir, "run.yaml");
		writeFileSync(file, "goal: a\nsetup:\n  skills: [./my-skill]\n");
		expect(await executeRun(["-f", file, "--print-body"])).toBe(2);
		expect(console.error).toHaveBeenCalledWith(
			expect.stringContaining("Uploading local skill folders is not supported yet"),
		);
	});
});
