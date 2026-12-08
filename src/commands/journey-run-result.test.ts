import { afterEach, describe, expect, it, vi } from "vitest";
import type { StandaloneEvidence, TranscriptEntry } from "../api/standalone";
import { finalAnswer, printRun } from "./journey-run-result";

// biome-ignore lint/suspicious/noControlCharactersInRegex: ANSI escapes must go before asserting
const plain = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, "");

// The transcript of a live run on 2026-12-08: reasoning, tool calls, and the answer last.
const TRANSCRIPT: TranscriptEntry[] = [
	{ role: "user", text: "Say hello to the team in one short sentence." },
	{ role: "assistant", kind: "reasoning", text: "I see there's a skill called ahoy." },
	{ role: "tool", name: "Skill" },
	{ role: "assistant", kind: "reasoning", text: "The skill just requires starting with Ahoy." },
	{ role: "assistant", text: "Ahoy, team! Ready to ship some code." },
];

function evidence(over: Partial<StandaloneEvidence>): StandaloneEvidence {
	return {
		runId: "4ed3b1d0-cb9e-49c6-b7eb-3a09fdfb48f4",
		goal: "Say hello to the team in one short sentence.",
		state: "succeeded",
		createdAt: "2026-12-08T17:40:00Z",
		reportUrl: null,
		outcome: "success",
		durationMs: 18300,
		numTurns: 3,
		totalTokens: 66200,
		inputTokens: null,
		outputTokens: null,
		costUsd: null,
		trajectory: { steps: [] },
		transcript: TRANSCRIPT,
		...over,
	} as StandaloneEvidence;
}

describe("finalAnswer", () => {
	it("is the last assistant message that is not reasoning", () => {
		expect(finalAnswer(TRANSCRIPT)).toBe("Ahoy, team! Ready to ship some code.");
	});

	it("skips reasoning that comes after the answer", () => {
		const trailing: TranscriptEntry[] = [
			...TRANSCRIPT,
			{ role: "assistant", kind: "reasoning", text: "Done." },
		];
		expect(finalAnswer(trailing)).toBe("Ahoy, team! Ready to ship some code.");
	});

	it("is undefined with no answer, or no transcript", () => {
		expect(finalAnswer(TRANSCRIPT.slice(0, 4))).toBeUndefined();
		expect(finalAnswer([{ role: "assistant", text: "   " }])).toBeUndefined();
		expect(finalAnswer(undefined)).toBeUndefined();
	});
});

describe("printRun", () => {
	afterEach(() => vi.restoreAllMocks());

	function printed(run: StandaloneEvidence): string {
		const lines: string[] = [];
		vi.spyOn(console, "log").mockImplementation(
			(line?: unknown) => void lines.push(String(line ?? "")),
		);
		printRun(run, false);
		return plain(lines.join("\n"));
	}

	it("prints a settled run's answer whole, every line, before the outcome", () => {
		const multi = evidence({
			transcript: [{ role: "assistant", text: "1) setup ran at 17:40\n2) Hello World!\n3) moo" }],
		});
		const out = printed(multi);
		expect(out).toContain("  Answer\n    1) setup ran at 17:40\n    2) Hello World!\n    3) moo");
		expect(out.indexOf("Answer")).toBeLessThan(out.indexOf("completed"));
	});

	it("prints no answer while the run is still going", () => {
		expect(printed(evidence({ state: "in_progress" }))).not.toContain("Answer");
	});

	it("drops the bytes that would drive the terminal", () => {
		const out = printed(
			evidence({ transcript: [{ role: "assistant", text: "hi\u001b]0;pwned\u0007 there" }] }),
		);
		expect(out).toContain("    hi ]0;pwned  there");
	});
});
