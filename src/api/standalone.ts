import type { JourneyStep } from "./platform";

/** A standalone evaluation on Ora's front, created using POST /studio/v1/runs. */
export interface StandaloneRequest {
	goal: string;
	site?: string;
	agent?: string;
	model?: string;
}
export type TranscriptEntry =
	| { role: "user"; text: string }
	| { role: "assistant"; text: string; kind?: "reasoning" }
	| {
			role: "tool";
			name?: string;
			callId?: string;
			arguments?: unknown;
			output?: string;
			error?: string;
			isError?: true;
	  };

export interface RunTrajectory {
	steps: JourneyStep[];
	/** Older APIs include all steps in the array; compact graphs separate the original count. */
	totalSteps?: number;
}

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
	trajectory: RunTrajectory | null;
	transcript?: TranscriptEntry[];
}

export function runIsLive(run: StandaloneRun): boolean {
	return ["queued", "pending", "in_progress"].includes(run.state);
}
