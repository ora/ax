/** A standalone evaluation on Ora's front, created using POST /ax/v1/runs. */
export interface StandaloneRequest {
	goal: string;
	site?: string;
	agent?: string;
	model?: string;
}
export type TranscriptEntry =
	| { role: "user" | "assistant"; text: string }
	| { role: "tool"; name: string };

export interface StandaloneRun {
	runId: string;
	goal: string;
	site: string | null;
	harness: string;
	model: string | null;
	state:
		| "queued"
		| "pending"
		| "in_progress"
		| "succeeded"
		| "failed"
		| "timeout"
		| "error"
		| "canceled";
	createdAt: string;
	reportUrl: string | null;
}

/** Public transcript and usage recorded for this run. */
export interface StandaloneEvidence extends StandaloneRun {
	outcome: string | null;
	durationMs: number | null;
	numTurns: number | null;
	totalTokens: number | null;
	inputTokens: number | null;
	outputTokens: number | null;
	costUsd: number | null;
	transcript: TranscriptEntry[];
}

export function runIsLive(run: StandaloneRun): boolean {
	return ["queued", "pending", "in_progress"].includes(run.state);
}
