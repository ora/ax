import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PlatformApiError } from "../api/platform-error";
import type { RunPreview } from "../api/run-spec";
import type { AxClient } from "../api/sets";
import { KeyRejectedError } from "../auth/errors";
import preview from "../journey-set/__fixtures__/preview.json";
import { CWD, memoryDeps } from "../run-file/memory-deps.test-support";
import { runValidate } from "./run-validate";

const RUN_PREVIEW: RunPreview = {
	goal: "Find pricing",
	site: "linear.app",
	agent: {
		id: "codex/gpt-5.4-mini",
		harness: "codex",
		model: "gpt-5.4-mini",
		params: { reasoningEffort: "high" },
	},
	setup: { env: ["LINEAR_API_KEY"] },
	notes: ["The site is named in the prompt."],
};
const files = {
	[`${CWD}/run.yaml`]: "goal: Find pricing\nsite: linear.app\n",
	[`${CWD}/set.yaml`]: "site: linear.app\ngoals: [Find pricing]\n",
};

function client(answer: Partial<AxClient>): AxClient {
	return answer as AxClient;
}

let stdout: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
	stdout = vi.spyOn(process.stdout, "write").mockReturnValue(true);
	vi.spyOn(console, "log").mockImplementation(() => {});
	vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const validate = (file: string, fake: Partial<AxClient>, json = false) =>
	runValidate({ file, set: false, json, makeClient: () => client(fake), deps: memoryDeps(files) });

describe("runValidate", () => {
	it("asks the run preview and prints what ora made of it (exit 0)", async () => {
		const previewRun = vi.fn(async () => RUN_PREVIEW);
		expect(await validate("run.yaml", { previewRun })).toBe(0);
		expect(previewRun).toHaveBeenCalledWith({ goal: "Find pricing", site: "linear.app" });
		const text = vi.mocked(console.log).mock.calls.flat().join("\n");
		expect(text).toContain("Agent: codex/gpt-5.4-mini");
		expect(text).toContain("env: LINEAR_API_KEY");
		expect(text).toContain("The site is named in the prompt.");
	});

	it("prints the preview as ora served it under --json", async () => {
		await validate("run.yaml", { previewRun: async () => RUN_PREVIEW }, true);
		expect(JSON.parse(String(stdout.mock.calls[0][0]))).toEqual(RUN_PREVIEW);
	});

	it("asks the set preview for a set document, and prints its planned run count", async () => {
		const setPreview = vi.fn(async () => preview);
		expect(await validate("set.yaml", { preview: setPreview as never })).toBe(0);
		expect(setPreview).toHaveBeenCalledWith({ site: "linear.app", goals: ["Find pricing"] });
		expect(vi.mocked(console.log).mock.calls.flat().join("\n")).toContain("Runs: 10");
	});

	it("exits 2 when ora refuses the document, with ora's body under --json", async () => {
		const body = { code: "INVALID_REQUEST", message: "setup.repo.url must be https" };
		const previewRun = async () => {
			throw new PlatformApiError(body.message, { status: 422, payload: body });
		};
		expect(await validate("run.yaml", { previewRun }, true)).toBe(2);
		expect(JSON.parse(String(stdout.mock.calls[0][0]))).toEqual(body);
	});

	it("exits 2 with KEY_REJECTED when ora rejects the platform key, as set creation does", async () => {
		const previewRun = async () => {
			throw new Error("the request failed", {
				cause: new KeyRejectedError("ora did not accept your credential: check ORA_API_KEY."),
			});
		};
		expect(await validate("run.yaml", { previewRun }, true)).toBe(2);
		expect(JSON.parse(String(stdout.mock.calls[0][0]))).toMatchObject({
			error: { code: "KEY_REJECTED" },
		});
	});

	it("exits 3 when the preview fails some other way", async () => {
		const previewRun = async () => {
			throw new PlatformApiError("unavailable", { status: 503, payload: null });
		};
		expect(await validate("run.yaml", { previewRun })).toBe(3);
	});
});
