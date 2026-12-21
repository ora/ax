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

const RUN_ID = "4ed3b1d0-cb9e-49c6-b7eb-3a09fdfb48f4";

const report = (originReceipts: OriginReceipts | null | undefined, live = false) =>
	words(
		originReceiptLines(
			originReceipts === undefined ? { runId: RUN_ID } : { runId: RUN_ID, originReceipts },
			live,
		),
	);

const counts = (over: Partial<OriginReceipts["counts"]> = {}): OriginReceipts["counts"] => ({
	total: 1,
	delivered: 1,
	failed: 0,
	pending: 0,
	...over,
});

describe("the site reads of a run, in the result", () => {
	it("says nothing for a run that had no gateway, or that is still live", () => {
		expect(report(undefined)).toEqual([]);
		expect(report(receipts(), true)).toEqual([]);
		expect(report(null, true)).toEqual([]);
	});

	it("says a finished run's receipts are not available yet and how to read them again, never that it read nothing", () => {
		expect(report(null)).toEqual([
			`  Site reads  not available yet: ax run view ${RUN_ID} reads them again`,
		]);
	});

	it("lists each verified read with its status and its size", () => {
		expect(report(receipts())).toEqual([
			"  Site reads  verified · 1 request · 1 delivered",
			"    GET https://shop.example.com/pricing  200 · 5.1 kB",
		]);
	});

	it("takes every number in the header from the platform's counts, never from the reads", () => {
		const reads = [read(), read({ sequence: 2, state: "failed", status: 502, bytes: 312 })];
		const lines = report(
			receipts({ reads, counts: counts({ total: 4, delivered: 2, failed: 1, pending: 1 }) }),
		);
		expect(lines[0]).toBe("  Site reads  verified · 4 requests · 2 delivered, 1 failed, 1 pending");
		expect(lines[0]).not.toContain("answered by the site");
	});

	it("says a verified run that made no request made none, by the platform's count", () => {
		expect(report(receipts({ reads: [], counts: counts({ total: 0, delivered: 0 }) }))).toEqual([
			"  Site reads  verified · the agent made no request to the site",
		]);
		expect(report(receipts({ reads: [], counts: counts({ total: 3, delivered: 3 }) }))).toEqual([
			"  Site reads  verified · 3 requests · 3 delivered",
			"    … and 3 more (--json lists every read)",
		]);
	});

	it("marks a path whose query string was removed", () => {
		expect(report(receipts({ reads: [read({ queryRemoved: true })] }))[1]).toBe(
			"    GET https://shop.example.com/pricing?…  200 · 5.1 kB",
		);
	});

	it("shows how a read that was not delivered ended, and keeps what the gateway recorded of it", () => {
		const bare = read({ state: "failed", status: undefined, bytes: undefined });
		expect(report(receipts({ reads: [bare] }))[1]).toBe(
			"    GET https://shop.example.com/pricing  failed",
		);
		const answered = read({ state: "failed", status: 502, bytes: 312 });
		expect(report(receipts({ reads: [answered] }))[1]).toBe(
			"    GET https://shop.example.com/pricing  failed · 502 · 312 B",
		);
	});

	it("says on its own line which read a stand-in answered", () => {
		const lines = report(
			receipts({ reads: [read(), read({ sequence: 2, answeredBy: "upstream" })] }),
		);
		expect(lines[1]).toBe("    GET https://shop.example.com/pricing  200 · 5.1 kB");
		expect(lines[2]).toBe(
			"    GET https://shop.example.com/pricing  200 · 5.1 kB · answered by a stand-in",
		);
	});

	it("says on its own line which read went to a route the run did not declare", () => {
		const lines = report(
			receipts({
				verified: false,
				gap: "undeclared_route",
				reads: [read(), read({ sequence: 2, path: "/admin", declaredRoute: false })],
			}),
		);
		expect(lines).toEqual([
			"  Site reads  not verified: a request went to a route the run did not declare",
			"    GET https://shop.example.com/pricing  200 · 5.1 kB",
			"    GET https://shop.example.com/admin  200 · 5.1 kB · undeclared route",
		]);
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
			"  Site reads  verified · 1 request · 1 delivered · stopped early: the reads up to then",
		);
	});

	it(`lists ${LISTED_READS} reads and counts the rest from the platform's total`, () => {
		const reads = Array.from({ length: LISTED_READS + 2 }, (_, i) =>
			read({ sequence: i + 1, path: `/p${i + 1}` }),
		);
		const total = LISTED_READS + 2;
		const lines = report(receipts({ reads, counts: counts({ total, delivered: total }) }));
		expect(lines).toHaveLength(1 + LISTED_READS + 1);
		expect(lines.at(-2)).toBe(`    GET https://shop.example.com/p${LISTED_READS}  200 · 5.1 kB`);
		expect(lines.at(-1)).toBe("    … and 2 more (--json lists every read)");
		const counted = report(receipts({ reads, counts: counts({ total: 250, delivered: 250 }) }));
		expect(counted.at(-1)).toBe("    … and 240 more (--json lists every read)");
	});

	it("writes no terminal control from a recorded address", () => {
		expect(report(receipts({ reads: [read({ path: "/a\u001b[2Jb" })] }))[1]).toBe(
			"    GET https://shop.example.com/a [2Jb  200 · 5.1 kB",
		);
	});

	it("drops characters that would reorder or hide a recorded address", () => {
		const path = "/a\u202eb\u2066c\u200bd\ufeff";
		expect(report(receipts({ reads: [read({ path })] }))[1]).toBe(
			"    GET https://shop.example.com/abcd  200 · 5.1 kB",
		);
	});
});

describe("a finished run without Ora, printed", () => {
	afterEach(() => vi.restoreAllMocks());

	const run = {
		runId: RUN_ID,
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
			"  Site reads  verified · 1 request · 1 delivered",
			"    GET https://shop.example.com/pricing  200 · 5.1 kB",
		]);
	});

	it("passes the receipts through --json as the platform served them", () => {
		const write = vi.spyOn(process.stdout, "write").mockReturnValue(true);
		printRun(run, true);
		expect(JSON.parse(String(write.mock.calls[0]?.[0])).originReceipts).toEqual(run.originReceipts);
	});
});
