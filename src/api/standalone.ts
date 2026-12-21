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

/** Why a run's receipts are not evidence; a reason the platform adds later arrives as any other string. */
export type OriginReceiptGap =
	| "journal_unavailable"
	| "run_mismatch"
	| "journal_invalid"
	| "journal_unsealed"
	| "status_mismatch"
	| "undeclared_route";

/** One request the agent made to the run's site, as the gateway in front of it recorded it. */
export interface OriginRead {
	sequence: number;
	method: string;
	/** Scheme and host; empty when the URL could not be read. Never a query string or userinfo. */
	origin: string;
	path: string;
	/** The request carried a query string, which is not shown. */
	queryRemoved: boolean;
	/** `origin`: the site itself answered; `upstream`: a stand-in for it answered. */
	answeredBy: "origin" | "upstream";
	declaredRoute: boolean;
	state: "delivered" | "failed" | "pending" | "unknown";
	status?: number;
	bytes?: number;
	bodyDigest?: string;
	durationMs?: number;
}

/** What the gateway in front of a run's site recorded: each request the agent made to it, and who answered. */
export interface OriginReceipts {
	/** The journal is complete and was checked against the run. It says nothing about what the run read. */
	verified: boolean;
	gap?: OriginReceiptGap;
	/** The gateway's reason for a journal it ended invalid, such as `receipt_capacity_exceeded`. */
	invalidReason?: string;
	/** The run was stopped before it ended: these are the reads recorded up to then. */
	stopped: boolean;
	collectedAt: string;
	/** The platform's own counts of the journal's reads; ax words them and counts nothing itself. */
	counts: { total: number; delivered: number; failed: number; pending: number };
	/** Every read the journal holds, in order. */
	reads: OriginRead[];
}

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
	/**
	 * On a run without Ora: what the gateway in front of its site recorded. Null while the run is live, until ora
	 * has stored them (a run canceled elsewhere ends a moment before they are), or when they could not be read;
	 * absent on every other run, and on a platform that predates it.
	 */
	originReceipts?: OriginReceipts | null;
}

export function runIsLive(run: StandaloneRun): boolean {
	return ["queued", "pending", "in_progress"].includes(run.state);
}
