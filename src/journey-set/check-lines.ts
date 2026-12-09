import type { CheckVerdict, PreviewCheck, SavedCheck, SavedChecks, SetDocument } from "../api/sets";
import { plain } from "../ui/ansi";

// Goal checks as text: on the preview (each check a goal carries, new or saved), in the report (each graded run's
// verdict on them) and as the organization's saved list. Every word about a verdict is the platform's: this module
// lays the served verdicts out and never counts them (ax invariant 1).

const pad = (value: string, width: number): string =>
	value + " ".repeat(Math.max(0, width - value.length));

/** The lines under a goal in the preview: each of its checks, and whether it is new or one already saved. */
export function previewCheckLines(checks: readonly PreviewCheck[] | undefined): string[] {
	return (checks ?? []).map(
		(check) => `    Check (${check.status}): ${plain(check.name)}: ${plain(check.instructions)}`,
	);
}

function verdictLine(set: SetDocument, verdict: CheckVerdict): string[] {
	const level = plain(set.levels.find((l) => l.key === verdict.level)?.label ?? verdict.level);
	const attempt = set.repeat > 1 ? ` · run ${verdict.attempt}` : "";
	const lines = [`    ${level} · ${plain(verdict.agent)}${attempt}`];
	for (const check of verdict.checks) {
		const judges =
			check.votes.judges > 0 ? ` (${check.votes.passed} of ${check.votes.judges} judges)` : "";
		lines.push(
			`      ${check.passed ? "passed" : "did not pass"}  ${plain(check.name)}${judges}${check.reason ? `: ${plain(check.reason)}` : ""}`,
		);
	}
	return lines;
}

/**
 * What each graded run said of each goal's checks, goal by goal, in the order the platform served them. Empty
 * when no goal has a check, or the platform served no verdicts (it predates them, or no run has been graded).
 */
export function checkVerdictLines(set: SetDocument): string[] {
	const lines: string[] = [];
	for (const goal of set.goals) {
		const checks = goal.checks ?? [];
		if (checks.length === 0) continue;
		lines.push("", `Goal ${goal.index} checks`);
		for (const check of checks) lines.push(`  ${plain(check.name)}: ${plain(check.instructions)}`);
		const verdicts = (set.checkVerdicts ?? []).filter((v) => v.goal === goal.index);
		if (verdicts.length === 0) lines.push("  No run has been judged on these yet.");
		for (const verdict of verdicts) lines.push(...verdictLine(set, verdict));
	}
	return lines;
}

/** `ax run set checks`: the organization's saved checks, as the platform listed them. */
export function renderSavedChecks(saved: SavedChecks): string {
	if (saved.checks.length === 0) return "No saved checks yet.";
	const nameWidth = Math.max(...saved.checks.map((c: SavedCheck) => plain(c.name).length)) + 2;
	return saved.checks
		.map((c) => `${pad(plain(c.name), nameWidth)}${pad(plain(c.id), 38)}${plain(c.instructions)}`)
		.join("\n");
}
