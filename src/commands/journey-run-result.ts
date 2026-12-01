import pc from "picocolors";
import { runIsLive, type StandaloneEvidence } from "../api/standalone";
import { plain, stdoutWidth } from "../ui/ansi";

import { transcriptLines } from "../ui/run-transcript";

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

	return [
		"",
		`  ${pc.dim("─".repeat(Math.min(wide() - 4, 52)))}`,
		`  ${won ? pc.green("✓") : pc.red("✗")} ${pc.bold(won ? "completed" : (run.outcome ?? run.state))}${
			chips.length ? `  ${pc.dim(chips.join(" · "))}` : ""
		}`,
	];
}

export function printRun(evidence: StandaloneEvidence, json: boolean): void {
	if (json) {
		process.stdout.write(`${JSON.stringify(evidence, null, 2)}\n`);
		return;
	}
	// Older servers may only have the goal. The JSON mode above always returns the served document.
	for (const row of transcriptLines(evidence.transcript ?? [{ role: "user", text: evidence.goal }]))
		console.log(row);
	if (runIsLive(evidence)) console.log(`  ${evidence.state}`);
	else for (const row of outcomeLines(evidence)) console.log(row);
	if (evidence.reportUrl) console.log(`  Report: ${plain(evidence.reportUrl)}`);
}
