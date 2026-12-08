import { stripVTControlCharacters } from "node:util";
import { afterEach, describe, expect, it, vi } from "vitest";
import { journeyCommand, viewRun } from "./journey";

const goal = "Find the API endpoint for creating an issue";
const input = { intent: goal, agent: "codex", json: true };
const reportUrl = "https://app.ora.ai/review/evaluations/runs/run-one";
const created = {
	runId: "run-one",
	goal,
	site: null,
	harness: "codex",
	model: "gpt-5.4-mini",
	state: "pending",
	createdAt: "2026-11-24T12:00:00Z",
	reportUrl,
};
const evidence = {
	...created,
	state: "succeeded",
	outcome: "success",
	totalTokens: 731,
	costUsd: 0,
	numTurns: 2,
	durationMs: 3000,
	trajectory: {
		totalSteps: 5,
		steps: [
			{ type: "text", kind: "reasoning", text: "Check the docs." },
			{ type: "tool_call", id: 2, tool: "WebSearch", input_display: "API docs", result_count: 3 },
			{
				type: "tool_call",
				id: 3,
				tool: "WebFetch",
				input_display: "https://Example.com/docs?q=a%20b#start",
				status: 200,
				attribution: { referrer: { step_id: 2 } },
			},
		],
	},
	transcript: [
		{ role: "user", text: goal },
		{
			role: "tool",
			name: "WebFetch",
			arguments: { url: "https://Example.com/docs?q=a%20b#start" },
			output: "Documentation",
		},
		{ role: "assistant", text: "See the docs." },
	],
};

function server(refusal?: { status: number; body: unknown } | Error, state = evidence.state) {
	vi.stubEnv("ORA_PLATFORM_URL", "http://localhost:29123");
	vi.stubEnv("ORA_API_KEY", "ora_sk_local_test");
	const requests: { method: string; path: string; body?: unknown }[] = [];
	vi.stubGlobal(
		"fetch",
		vi.fn(async (url: string, init: RequestInit) => {
			const path = new URL(url).pathname;
			requests.push({
				path,
				method: init.method ?? "GET",
				body: init.body && JSON.parse(String(init.body)),
			});
			if (path === "/auth/token") return Response.json({ token: "bearer-for-ax" });
			expect(new Headers(init.headers).get("authorization")).toBe("Bearer bearer-for-ax");
			switch (path) {
				case "/studio/v1/runs":
					if (refusal instanceof Error) throw refusal;
					if (refusal) return Response.json(refusal.body, { status: refusal.status });
					return Response.json(created, { status: 201 });
				case "/ax/v1/sets/run-one":
					return Response.json({ code: "SET_NOT_FOUND" }, { status: 404 });
				case "/studio/v1/runs/run-one/events":
					return new Response(
						`event: trajectory\ndata: ${JSON.stringify(evidence.trajectory)}\n\n`,
					);
				case "/studio/v1/runs/run-one":
					return Response.json({ ...evidence, state });
				default:
					throw new Error(`unexpected request: ${path}`);
			}
		}),
	);
	const stdout = vi.spyOn(process.stdout, "write").mockReturnValue(true);
	vi.spyOn(console, "error").mockImplementation(() => {});
	const human = vi.spyOn(console, "log").mockImplementation(() => {});
	return { requests, stdout, human };
}

afterEach(() => {
	vi.unstubAllEnvs();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe("a standalone evaluation on Ora's front", () => {
	it("runs a domain-free goal once, follows the real run, and prints native evidence and its report", async () => {
		const { requests, stdout } = server();
		expect(await journeyCommand(input)).toBe(0);
		expect(requests.map((r) => r.path)).toEqual([
			"/auth/token",
			"/studio/v1/runs",
			"/studio/v1/runs/run-one/events",
			"/studio/v1/runs/run-one",
		]);
		expect(requests[1]).toMatchObject({ method: "POST", body: { goal, agent: "codex" } });
		expect(JSON.parse(String(stdout.mock.calls[0][0]))).toEqual(evidence);
	});

	it("lets the platform choose a permitted harness when the caller omits it", async () => {
		const { requests } = server();
		await journeyCommand({ intent: goal, json: true });
		expect(requests[1].body).toEqual({ goal });
	});

	it("passes the site and precise model and draws the recorded journey and prints the report in the terminal", async () => {
		const { requests, human } = server();
		expect(
			await journeyCommand({
				...input,
				domain: "linear.app",
				agent: "codex/gpt-5.4-mini",
				json: false,
			}),
		).toBe(0);
		expect(requests[1].body).toEqual({
			goal,
			site: "linear.app",
			agent: "codex/gpt-5.4-mini",
		});
		const lines = stripVTControlCharacters(human.mock.calls.flat().join("\n"));
		expect(lines).toContain(goal);
		expect(lines).toContain("5 steps");
		expect(lines).toContain("Check the docs.");
		expect(lines).toContain("3 results");
		expect(lines).toContain("Example.com/docs?q=a%20b#start");
		expect(lines).toContain("╰──");
		expect(lines).toContain(reportUrl);
	});

	it("draws a saved snapshot with the original spacing and settled boxes even while a run is active", async () => {
		const { human } = server();
		vi.mocked(fetch).mockImplementation(async (url) =>
			String(url).endsWith("/auth/token")
				? Response.json({ token: "bearer-for-ax" })
				: Response.json({ ...evidence, state: "in_progress" }),
		);
		await viewRun("run-one", false);
		const lines = human.mock.calls.map(([line]) => stripVTControlCharacters(String(line)));
		const tally = lines.findIndex((line) => line.includes("5 steps"));
		expect(tally).toBeGreaterThanOrEqual(0);
		expect(lines[tally + 1]).toMatch(/╭/);
		expect(lines.join("\n")).toContain("Example.com/docs?q=a%20b#start");
		expect(lines.find((line) => line.includes("Example.com/docs?q=a%20b#start"))).toContain(
			"✓ 200",
		);
		expect(lines).toContain("  in_progress");
	});

	it("opens an existing regular run by ID without launching a new one", async () => {
		const { requests, stdout } = server();
		expect(await viewRun("run-one", true)).toBe(0);
		const result = JSON.parse(String(stdout.mock.calls[0][0]));
		expect(result.runId).toBe("run-one");
		expect(result).not.toHaveProperty("setId");
		expect(requests.filter((r) => r.method === "POST" && r.path.startsWith("/ax/"))).toEqual([]);
	});

	it.each([
		["succeeded", 0],
		["failed", 1],
		["timeout", 1],
		["error", 1],
		["canceled", 1],
		["queued", 2],
		["pending", 2],
		["in_progress", 2],
	] as const)("returns the %s outcome only when the caller waits", async (state, expected) => {
		const { requests } = server(undefined, state);
		expect(await viewRun("run-one", true)).toBe(0);
		expect(requests.some(({ path }) => path.endsWith("/events"))).toBe(false);
		expect(await viewRun("run-one", true, 1)).toBe(expected);
	});

	it.each([
		new TypeError("connection reset"),
		new DOMException("deadline", "TimeoutError"),
		{ status: 503, body: { message: "response unavailable" } },
		{ status: 408, body: {} },
		{ status: 201, body: {} },
	])("points an unconfirmed launch to read-only history", async (failure) => {
		const { requests } = server(failure);
		vi.stubEnv("ORA_API_URL", "https://audit.example.test");
		expect(await journeyCommand(input)).toBe(2);
		expect(requests.map((r) => r.path)).toEqual(["/auth/token", "/studio/v1/runs"]);
		for (const [url] of vi.mocked(fetch).mock.calls)
			expect(new URL(String(url)).origin).toBe("http://localhost:29123");
		const next = vi
			.mocked(console.error)
			.mock.calls.map(([line]) => String(line))
			.find((line) => line.startsWith("Next:"));
		expect(next).toContain("GET /studio/v1/runs");
		expect(next).toContain("ax run view <run-id>");
		expect(next).not.toContain(input.intent);
	});

	it("returns a platform refusal without trying another product or creating a second run", async () => {
		const { requests, stdout } = server({
			status: 403,
			body: { code: "PRODUCT_REQUIRED", message: "Access to Ora's front is required." },
		});
		expect(await journeyCommand(input)).toBe(2);
		expect(requests.map((r) => r.path)).toEqual(["/auth/token", "/studio/v1/runs"]);
		expect(JSON.parse(String(stdout.mock.calls[0][0])).code).toBe("PRODUCT_REQUIRED");
	});

	it("points a quota refusal to the workspace Usage page", async () => {
		const body = { code: "LIMIT_EXCEEDED", message: "No runs remain." };
		const { stdout } = server({ status: 402, body });
		vi.stubEnv("ORA_PLATFORM_URL", "http://api.ora.localhost:8081");
		expect(await journeyCommand(input)).toBe(2);
		expect(console.error).toHaveBeenCalledWith(
			expect.stringContaining(
				"http://app.ora.localhost:8081/d?to=%2F%5Borg%5D%2Fsettings%3Ftab%3Dusage",
			),
		);
		expect(JSON.parse(String(stdout.mock.calls[0][0]))).toEqual(body);
	});
});
