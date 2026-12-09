import { describe, expect, it } from "vitest";
import type { SetDocument, SetList, SetPreview } from "../api/sets";
import list from "./__fixtures__/list.json";
import preview from "./__fixtures__/preview.json";
import complete from "./__fixtures__/set-complete.json";
import running from "./__fixtures__/set-running.json";
import {
	COMPLETE_WITH_CHECKS,
	PREVIEW_WITH_CHECKS,
	SAVED_CHECKS,
} from "./__fixtures__/with-checks";
import { renderSavedChecks } from "./check-lines";
import { cellText, previewProblem, renderList, renderPreview, renderReport } from "./render";

// The fixtures are the platform's real answers for one set (linear.app, 2 goals, 3 levels, 2 agents,
// 1 repeat). Variations are explicit deltas from them.
const PREVIEW = preview as SetPreview;
const COMPLETE = complete as SetDocument;
const RUNNING = running as SetDocument;

describe("renderPreview", () => {
	const text = renderPreview(PREVIEW);

	it("names the site, each goal, the brand, each level's prompt, the agents and the run total", () => {
		expect(text).toContain("linear.app: a set of journeys");
		expect(text).toContain("Goal 1: Find how to create an issue from the API");
		expect(text).toContain("Brand: Linear");
		expect(text).toContain("Need only     the goal as written");
		expect(text).toContain('Brand named   the goal, then "Use Linear."');
		expect(text).toContain("Runs: 10 (a set may start at most 200)");
		expect(text).toContain(`Your plan has ${PREVIEW.runs.left} runs left.`);
	});

	it("says which goal a level leaves out and why, in the platform's own words", () => {
		expect(text).toContain("Goal 2: The goal names Linear, so the need level is skipped.");
		expect(text).toContain("No --docs URL, so the docs level is skipped.");
	});

	it("says so when the agent was chosen for the caller", () => {
		const chosen = {
			...PREVIEW,
			agents: [{ id: "claude-code/claude-haiku-4-5", chosen: "default" as const }],
		};
		expect(renderPreview(chosen)).toContain("claude-code/claude-haiku-4-5 (chosen for you)");
	});
});

describe("previewProblem", () => {
	it("is nothing for a set that fits", () => {
		expect(previewProblem(PREVIEW)).toBeNull();
	});

	it("is the platform's own numbers when the set is over the limit or over the plan", () => {
		expect(
			previewProblem({ ...PREVIEW, runs: { total: 240, limit: 200, left: 9000, fits: false } })
				?.message,
		).toContain("would start 240 runs; a set may start at most 200");
		expect(
			previewProblem({ ...PREVIEW, runs: { total: 10, limit: 200, left: 4, fits: false } })
				?.message,
		).toBe("This set needs 10 runs and your plan has 4 left.");
	});
});

describe("cellText", () => {
	const cell = COMPLETE.cells[0];

	it("prints the counts alone where the platform gives no rate, and the rate with them where it does", () => {
		expect(cellText({ ...cell, graded: 4, passed: 3, rate: null })).toBe("3 of 4");
		expect(cellText({ ...cell, graded: 5, passed: 3, rate: 0.6 })).toBe("60% (3 of 5)");
	});

	it("says what an ungraded cell is waiting for", () => {
		expect(cellText({ ...cell, graded: 0, passed: null, rate: null, inFlight: 1 })).toBe("running");
		expect(cellText({ ...cell, graded: 0, passed: null, rate: null, inFlight: 0 })).toBe(
			"no grade yet",
		);
		expect(cellText(undefined)).toBe("-");
	});

	it("does not promise a grade that cannot come: in a set that is over, an ungraded cell has no grade", () => {
		const ungraded = { ...cell, graded: 0, passed: null, rate: null, inFlight: 0 };
		expect(cellText(ungraded, true)).toBe("no grade");
		expect(cellText(ungraded, false)).toBe("no grade yet");
	});
});

describe("a stopped set", () => {
	// A set stopped right after launch, as a local ora answered it on 2026-11-22: every run cancelled, none graded.
	const stopped: SetDocument = {
		...RUNNING,
		state: "stopped",
		complete: false,
		cells: RUNNING.cells.map((c) => ({ ...c, graded: 0, passed: null, rate: null, inFlight: 0 })),
	};

	it("says it was stopped, and prints no cell as still waiting for a grade", () => {
		const text = renderReport(stopped);
		expect(text).toContain("The set was stopped before it finished.");
		expect(text).toContain("no grade");
		expect(text).not.toContain("no grade yet");
	});
});

describe("renderReport", () => {
	const text = renderReport(COMPLETE);

	it("is one block per goal with only the levels that goal ran", () => {
		expect(text.startsWith(`linear.app  set ${COMPLETE.setId}`)).toBe(true);
		const [, goal1, goal2] = text.split(/\nGoal \d: /);
		expect(goal1).toContain("Need only");
		expect(goal2.split("\n\n")[0]).not.toContain("Need only");
		expect(goal2).toContain("Brand named");
	});

	it("prints every cell from the served counts, and the flags the platform counted", () => {
		for (const c of COMPLETE.cells) expect(text).toContain(`${c.passed ?? 0} of ${c.graded}`);
		expect(text).toContain("never visited your site");
		expect(text).not.toContain("blocked by your site");
	});

	it("ends with the platform's gap line, the skipped levels and the notes, as served", () => {
		for (const gap of COMPLETE.gaps) expect(text).toContain(gap.line);
		expect(text).toContain("An early signal: not enough runs to decide.");
		for (const note of COMPLETE.notes) expect(text).toContain(note);
	});

	it("says a set that is still going is still going", () => {
		expect(renderReport(RUNNING)).toMatch(
			/Runs are still going\.|being prepared|grades are still being written/,
		);
	});

	it("without its cells (the live view left them on screen): the set's id and state, then what the set found", () => {
		const short = renderReport(COMPLETE, { cells: false });
		expect(short.startsWith(`linear.app  set ${COMPLETE.setId}`)).toBe(true);
		expect(short).not.toMatch(/\nGoal \d: /);
		expect(short).not.toContain("never visited your site");
		for (const gap of COMPLETE.gaps) expect(short).toContain(gap.line);
		for (const note of COMPLETE.notes) expect(short).toContain(note);
		expect(renderReport(RUNNING, { cells: false })).toMatch(
			/Runs are still going\.|being prepared|grades are still being written/,
		);
	});

	it("drops terminal control bytes from text the platform sent", () => {
		const hostile = {
			...COMPLETE,
			goals: [{ ...COMPLETE.goals[0], text: "Find pricing\u001b[2J" }, COMPLETE.goals[1]],
		};
		expect(renderReport(hostile)).not.toContain("\u001b");
	});
});

describe("renderList", () => {
	it("lists each set with its id, site, state and size, in the order served", () => {
		const text = renderList(list as SetList);
		const ids = (list as SetList).sets.map((s) => s.setId);
		expect(text.split("\n").map((line) => line.split(/\s+/)[0])).toEqual(ids);
		expect(text).toContain("linear.app");
		expect(renderList({ sets: [] })).toBe("No sets yet.");
	});

	it("prints when each set was created to the minute, in UTC", () => {
		const [first] = (list as SetList).sets;
		const text = renderList({
			sets: [{ ...first, createdAt: "2026-11-22T05:38:37.144632+00:00" }],
		});
		expect(text).toContain("2026-11-22 05:38 UTC");
		expect(text).not.toContain("37.144632");
	});

	it("prints a creation time it cannot read exactly as served", () => {
		const [first] = (list as SetList).sets;
		expect(renderList({ sets: [{ ...first, createdAt: "last Tuesday" }] })).toContain(
			"last Tuesday",
		);
	});
});

describe("a set that compares variants", () => {
	// Deltas from the real fixtures: the platform groups the rows by variants, and `levels` lists them.
	const labels: Record<string, string> = {
		need: "Without MCP",
		brand: "Linear MCP",
		exact: "Both MCPs",
	};
	const relabel = <T extends { key: string; label: string }>(level: T): T => ({
		...level,
		label: labels[level.key],
	});

	it("heads the report's rows Variant and labels each row from levels[].label", () => {
		const set = { ...COMPLETE, groups: "variants" as const, levels: COMPLETE.levels.map(relabel) };
		const text = renderReport(set);
		expect(text).toMatch(/^ {2}Variant {2,}claude-code/m);
		expect(text).toMatch(/^ {2}Without MCP {2,}/m);
		// The gap line is the platform's own words, served as they are; no row is labelled by the old label.
		expect(text).not.toMatch(/^ {2}Need only/m);
	});

	// The preview's variants as the platform serves them: keyed like their rows, each setup with the set's own
	// merged in.
	const shared = { script: "npm ci" };
	const variantsPreview = {
		...PREVIEW,
		groups: "variants" as const,
		levels: [
			{ key: "plain", label: "Without MCP", prompt: null },
			{ key: "mcp", label: "Linear MCP", prompt: null },
		],
		setup: shared,
		variants: [
			{
				key: "plain",
				label: "Without MCP",
				baseline: true,
				agents: ["claude-code"],
				setup: shared,
			},
			{
				key: "mcp",
				label: "Linear MCP",
				baseline: false,
				agents: ["claude-code"],
				setup: { ...shared, mcp: [{ name: "linear", url: "https://mcp.linear.app/mcp" }] },
			},
		],
	};

	it("lists the variants in the preview, marking the baseline and naming what each changes", () => {
		const text = renderPreview(variantsPreview);
		expect(text).toContain("  Variants:");
		expect(text).toContain("    Without MCP   baseline");
		// The shared script is the set's, not a change of either variant.
		expect(text).toContain("    Linear MCP    mcp");
		expect(text).not.toContain("the goal as written");
	});

	it("says a variant that changes nothing runs the set's own setup", () => {
		const text = renderPreview({
			...variantsPreview,
			variants: variantsPreview.variants.map((variant) => ({
				...variant,
				baseline: false,
				setup: shared,
			})),
		});
		expect(text).toContain("    Without MCP   the set's own setup");
		expect(text).toContain("    Linear MCP    the set's own setup");
	});
});

describe("goal checks", () => {
	it("the preview lists each check under its goal, new or saved, and a goal without any shows none", () => {
		const text = renderPreview(PREVIEW_WITH_CHECKS);
		expect(text).toContain(
			"    Check (new): lowest-entry: Names the lowest-scoring site on the leaderboard, not an entry from the preview",
		);
		expect(text).toContain("    Check (saved): cites-source: Links the page the answer came from");
		expect(renderPreview(PREVIEW)).not.toContain("Check (");
		expect(text.indexOf("Check (new)")).toBeLessThan(text.indexOf("Goal 2:"));
	});

	it("the report lists each run's verdict on each check with the platform's reason and votes", () => {
		const text = renderReport(COMPLETE_WITH_CHECKS);
		expect(text).toContain("Goal 1 checks");
		expect(text).toContain("Brand named");
		expect(text).toContain(
			"passed  lowest-entry (3 of 3 judges): It named the lowest entry from the full leaderboard.",
		);
		expect(text).toContain("did not pass  cites-source (1 of 3 judges): No source link was given.");
		expect(text).not.toContain("Goal 2 checks");
	});

	it("says no run has been judged yet when the platform served no verdicts, and prints nothing for a set without checks", () => {
		const { checkVerdicts: _, ...served } = COMPLETE_WITH_CHECKS;
		expect(renderReport(served)).toContain("No run has been judged on these yet.");
		expect(renderReport(COMPLETE)).not.toContain("checks");
	});

	it("repeats are told apart by their attempt, and a single repeat is not", () => {
		expect(renderReport({ ...COMPLETE_WITH_CHECKS, repeat: 3 })).toContain("· run 1");
		expect(renderReport({ ...COMPLETE_WITH_CHECKS, repeat: 1 })).not.toContain("· run 1");
	});

	it("lists the saved checks as name, id and instructions, or says there are none", () => {
		const text = renderSavedChecks(SAVED_CHECKS);
		expect(text.split("\n")[0]).toMatch(
			/^cites-source\s+3f2c9a1e-7b4d-4e21-9c0a-5d8f1e2b6a73\s+Links the page the answer came from$/,
		);
		expect(renderSavedChecks({ checks: [] })).toBe("No saved checks yet.");
	});
});
