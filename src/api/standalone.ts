import type { JourneyStep } from "./platform";
import type { RunParams, Setup } from "./run-spec";

/** A standalone evaluation on Ora's front, created using POST /studio/v1/runs (and checked by its preview). */
export interface StandaloneRequest {
	goal: string;
	site?: string;
	agent?: string;
	model?: string;
	version?: 1;
	params?: RunParams;
	setup?: Setup;
	/** Run without Ora: on a site connected to Ora, the agent is given the site's own pages. */
	skipAgentFront?: boolean;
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
	/** The agent parameters the run was created with; absent on a platform that predates them. */
	params?: RunParams | null;
	/** The setup the run was created with, request-shaped and names only; absent on a platform that predates it. */
	setup?: Setup | null;
	/** True when the run read the site without Ora; absent on every other run. */
	skipAgentFront?: boolean;
}

export function runIsLive(run: StandaloneRun): boolean {
	return ["queued", "pending", "in_progress"].includes(run.state);
}
