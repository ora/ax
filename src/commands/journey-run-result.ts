import pc from "picocolors";
import { runIsLive, type StandaloneEvidence, type TranscriptEntry } from "../api/standalone";
import { plain, stdoutWidth } from "../ui/ansi";
import { answerRows } from "../ui/answer-text";
import { buildJourneyTree, drawJourneyTree, journeySummary } from "../ui/graph";
import { originReceiptLines } from "./origin-receipt-lines";

const wide = () => stdoutWidth(60, 120);

const chipTokens = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));

function chipCost(usd: number): string {
	if (usd < 0.01) return `$${usd.toFixed(4)}`;
	if (usd < 1) return `$${usd.toFixed(3)}`;
	return `$${usd.toFixed(2)}`;
}

function outcomeLines(run: StandaloneEvidence): string[] {
	const won = run.state === "succeeded";
	const chips: string[] = [];
	if (run.numTurns != null) chips.push(`${run.numTurns} turns`);
	if (run.durationMs != null) chips.push(`${(run.durationMs / 1000).toFixed(1)}s`);
	if (run.totalTokens != null) chips.push(`${chipTokens(run.totalTokens)} tokens`);
	if (run.costUsd != null) chips.push(chipCost(run.costUsd));
	if (run.skipAgentFront) chips.push("without Ora");

	return [
		"",
		`  ${pc.dim("─".repeat(Math.min(wide() - 4, 52)))}`,
		`  ${won ? pc.green("✓") : pc.red("✗")} ${pc.bold(won ? "completed" : (run.outcome ?? run.state))}${
			chips.length ? `  ${pc.dim(chips.join(" · "))}` : ""
		}`,
	];
}

/**
 * What the agent answered: the transcript's last assistant message that is not reasoning. The graph shows
 * reasoning one line at a time; the answer is what the run was for, so it is printed whole, its Markdown drawn.
 */
export function finalAnswer(
	transcript: readonly TranscriptEntry[] | undefined,
): string | undefined {
	for (let at = (transcript?.length ?? 0) - 1; at >= 0; at--) {
		const entry = transcript?.[at];
		if (entry?.role !== "assistant" || entry.kind === "reasoning") continue;
		const text = entry.text?.trim();
		if (text) return text;
	}
	return undefined;
}

function answerLines(run: StandaloneEvidence): string[] {
	const answer = finalAnswer(run.transcript);
	if (!answer) return [];
	return [
		"",
		`  ${pc.bold("Answer")}`,
		...answerRows(answer).map((row) => (row.trim() ? `    ${row}` : "")),
	];
}

export function printRun(evidence: StandaloneEvidence, json: boolean): void {
	if (json) {
		process.stdout.write(`${JSON.stringify(evidence, null, 2)}\n`);
		return;
	}
	const live = runIsLive(evidence);
	const { steps, totalSteps } = evidence.trajectory ?? { steps: [] };
	console.log(`  ${journeySummary(steps, totalSteps)}`);
	for (const row of drawJourneyTree(buildJourneyTree(steps, evidence.goal, true)))
		console.log(`  ${row}`);
	if (live) console.log(`  ${evidence.state}`);
	else for (const row of [...answerLines(evidence), ...outcomeLines(evidence)]) console.log(row);
	for (const row of originReceiptLines(evidence, live)) console.log(row);
	if (evidence.reportUrl) console.log(`  Report: ${plain(evidence.reportUrl)}`);
}
