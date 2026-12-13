import { afterEach, describe, expect, it, vi } from "vitest";
import type { OriginRead, OriginReceipts, StandaloneEvidence } from "../api/standalone";
import { printRun } from "./journey-run-result";
import { LISTED_READS, originReceiptLines } from "./origin-receipt-lines";

// biome-ignore lint/suspicious/noControlCharactersInRegex: ANSI escapes must go before asserting
const words = (lines: string[]) => lines.map((line) => line.replace(/\x1b\[[0-9;]*m/g, ""));

const read = (over: Partial<OriginRead> = {}): OriginRead => ({
	sequence: 1,
	method: "GET",
	origin: "https://shop.example.com",
	path: "/pricing",
	queryRemoved: false,
	answeredBy: "origin",
	declaredRoute: true,
	state: "delivered",
	status: 200,
	bytes: 5120,
	...over,
});

const receipts = (over: Partial<OriginReceipts> = {}): OriginReceipts => ({
	verified: true,
	stopped: false,
	collectedAt: "2026-12-13T09:02:05Z",
	counts: { total: 1, delivered: 1, failed: 0, pending: 0 },
	reads: [read()],
	...over,
});

const report = (originReceipts: OriginReceipts | null | undefined, live = false) =>
	words(originReceiptLines(originReceipts === undefined ? {} : { originReceipts }, live));

describe("the site reads of a run, in the result", () => {
	it("says nothing for a run that had no gateway, or that is still live", () => {
		expect(report(undefined)).toEqual([]);
		expect(report(receipts(), true)).toEqual([]);
		expect(report(null, true)).toEqual([]);
	});

	it("says a finished run's receipts could not be read, never that it read nothing", () => {
		expect(report(null)).toEqual([
			"  Site reads  not available: the run's receipts could not be read",
		]);
	});

	it("lists each verified read with who answered, its status and its size", () => {
		expect(report(receipts())).toEqual([
			"  Site reads  verified · 1 answered by the site",
			"    GET https://shop.example.com/pricing  200 · 5.1 kB",
		]);
	});

	it("counts a stand-in apart from the site", () => {
		const lines = report(
			receipts({ reads: [read(), read({ sequence: 2, answeredBy: "upstream" })] }),
		);
		expect(lines[0]).toBe("  Site reads  verified · 1 answered by the site, 1 by a stand-in");
	});

	it("says a verified run that made no request made none", () => {
		expect(report(receipts({ reads: [] }))).toEqual([
			"  Site reads  verified · the agent made no request to the site",
		]);
	});

	it("marks a path whose query string was removed", () => {
		expect(report(receipts({ reads: [read({ queryRemoved: true })] }))[1]).toBe(
			"    GET https://shop.example.com/pricing?…  200 · 5.1 kB",
		);
	});

	it("shows how a read that was not delivered ended", () => {
		const failed = read({ state: "failed", status: undefined, bytes: undefined });
		expect(report(receipts({ reads: [failed] }))[1]).toBe(
			"    GET https://shop.example.com/pricing  failed",
		);
	});

	it("names the gap and the gateway's reason when the journal is not evidence, and still lists the reads", () => {
		const lines = report(
			receipts({
				verified: false,
				gap: "journal_invalid",
				invalidReason: "receipt_capacity_exceeded",
			}),
		);
		expect(lines).toEqual([
			"  Site reads  not verified: the gateway ended its journal invalid (receipt_capacity_exceeded)",
			"    GET https://shop.example.com/pricing  200 · 5.1 kB",
		]);
	});

	it("shows a gap this version has no words for as the platform named it", () => {
		const gap = "journal_rewritten" as OriginReceipts["gap"];
		expect(report(receipts({ verified: false, gap }))[0]).toBe(
			"  Site reads  not verified: journal_rewritten",
		);
	});

	it("says a stopped run's reads are the ones up to the stop", () => {
		expect(report(receipts({ stopped: true }))[0]).toBe(
			"  Site reads  verified · 1 answered by the site · stopped early: the reads up to then",
		);
	});

	it(`lists ${LISTED_READS} reads and counts the rest`, () => {
		const reads = Array.from({ length: LISTED_READS + 2 }, (_, i) =>
			read({ sequence: i + 1, path: `/p${i + 1}` }),
		);
		const lines = report(receipts({ reads }));
		expect(lines).toHaveLength(1 + LISTED_READS + 1);
		expect(lines.at(-2)).toBe(`    GET https://shop.example.com/p${LISTED_READS}  200 · 5.1 kB`);
		expect(lines.at(-1)).toBe("    … and 2 more (--json lists every read)");
	});

	it("writes no terminal control from a recorded address", () => {
		expect(report(receipts({ reads: [read({ path: "/a\u001b[2Jb" })] }))[1]).toBe(
			"    GET https://shop.example.com/a [2Jb  200 · 5.1 kB",
		);
	});
});

describe("a finished run without Ora, printed", () => {
	afterEach(() => vi.restoreAllMocks());

	const run = {
		runId: "4ed3b1d0-cb9e-49c6-b7eb-3a09fdfb48f4",
		goal: "Find the pricing page.",
		site: "shop.example.com",
		harness: "claude-code",
		model: null,
		state: "succeeded",
		createdAt: "2026-12-13T09:00:00Z",
		reportUrl: null,
		outcome: "success",
		durationMs: 31900,
		numTurns: 4,
		totalTokens: null,
		inputTokens: null,
		outputTokens: null,
		costUsd: null,
		trajectory: { steps: [] },
		skipAgentFront: true,
		originReceipts: receipts(),
	} satisfies StandaloneEvidence;

	it("shows the site reads after the outcome line", () => {
		const log = vi.spyOn(console, "log").mockImplementation(() => {});
		printRun(run, false);
		const lines = words(log.mock.calls.map(([line]) => String(line)));
		const outcome = lines.findIndex((line) => line.includes("completed"));
		expect(lines[outcome]).toContain("without Ora");
		expect(lines.slice(outcome + 1)).toEqual([
			"  Site reads  verified · 1 answered by the site",
			"    GET https://shop.example.com/pricing  200 · 5.1 kB",
		]);
	});

	it("passes the receipts through --json as the platform served them", () => {
		const write = vi.spyOn(process.stdout, "write").mockReturnValue(true);
		printRun(run, true);
		expect(JSON.parse(String(write.mock.calls[0]?.[0])).originReceipts).toEqual(run.originReceipts);
	});
});
