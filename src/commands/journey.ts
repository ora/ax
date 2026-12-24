import { platformBase } from "../api/platform-origins";
import { createSetsClient } from "../api/sets";
import {
	runIsLive,
	type StandaloneEvidence,
	type StandaloneRequest,
	type StandaloneRun,
} from "../api/standalone";
import { RUNS_FEATURE } from "../auth/platform-features";
import { type PlatformCredentials, platformCredentials } from "../auth/resolve-credential";
import { onInterrupt } from "../journey-set/interrupt";
import { watchRun } from "../journey-set/journey-progress";
import { isRunLimitError, workspaceUsageStep } from "../journey-set/usage";
import { servedBody } from "../report/error-chain";
import { type CommandError, reportError } from "../report/json-error";
import { axCall, type NextStep, placeholder, printNext } from "../report/next-line";
import { credentialFailure } from "./credential-failure";
import { printRun } from "./journey-run-result";
import { DEFAULT_WAIT_MINUTES, INTERRUPTED } from "./journey-set";
import { launchHistory, launchMayHaveStarted } from "./launch-recovery";

export interface JourneyCommandInput {
	intent: string;
	domain?: string;
	agent?: string;
	model?: string;
	/** `--skip-agent-front`: the run reads its site without Ora. */
	skipAgentFront?: boolean;
	json: boolean;
	/**
	 * The request document (`ax run -f`) this run was built from, and the body it resolved to: sent as it is,
	 * in place of the request the fields above make, and named in the calls a result or a failure suggests,
	 * with every goal and flag typed beside it (`typed`), so following one starts the same run.
	 */
	document?: { file: string; request: StandaloneRequest; typed?: TypedRun };
}

/** The goal and flags typed on the command line; beside `-f`, what overrides the document. */
export type TypedRun = Partial<
	Pick<JourneyCommandInput, "intent" | "domain" | "agent" | "model" | "skipAgentFront">
>;

/** The request the typed goal and flags make: only the fields given. */
export function standaloneRequestOf(
	input: Pick<JourneyCommandInput, "intent" | "domain" | "agent" | "model" | "skipAgentFront">,
): StandaloneRequest {
	return {
		goal: input.intent,
		...(input.domain !== undefined ? { site: input.domain } : {}),
		...(input.agent ? { agent: input.agent } : {}),
		...(input.model ? { model: input.model } : {}),
		...(input.skipAgentFront ? { skipAgentFront: true } : {}),
	};
}

/** The goal and flags typed, as the words that type them again. */
function typedWords(typed: TypedRun): string[] {
	return [
		...(typed.intent ? [typed.intent] : []),
		...(typed.domain ? ["--domain", typed.domain] : []),
		...(typed.agent ? [typed.model ? "--harness" : "--agent", typed.agent] : []),
		...(typed.model ? ["--model", typed.model] : []),
		...(typed.skipAgentFront ? ["--skip-agent-front"] : []),
	];
}

/**
 * The same run again: the document it came from with every goal and flag typed beside it, or the goal and
 * flags typed. Following it starts the run this one was, never one the document alone would make.
 */
export function sameRun(input: JourneyCommandInput): string[] {
	if (input.document)
		return ["run", "-f", input.document.file, ...typedWords(input.document.typed ?? {})];
	return ["run", ...typedWords(input)];
}

/** A caller reading JSON keeps reading JSON on the next call. */
const jsonWords = (input: JourneyCommandInput) => (input.json ? ["--json"] : []);

/** After a run: audit the site it targeted, or name one when the run had none. */
function resultNext(input: JourneyCommandInput): NextStep {
	if (input.domain) {
		return {
			call: axCall(["audit", input.domain, ...jsonWords(input)]),
			why: "the readiness audit: which checks explain what the agent hit",
		};
	}
	// No site, so none was typed: the same run, with one named.
	return {
		call: axCall([...sameRun(input), "--domain", placeholder("domain"), ...jsonWords(input)]),
		why: "name the site so the run can be traced back to it",
	};
}

/**
 * A failed launch points to Usage for an exhausted plan, to sign-in for a credential failure,
 * or to read-only history when the launch may already have succeeded.
 */
function launchFailure(input: JourneyCommandInput, cause: unknown): CommandError {
	if (isRunLimitError(cause)) {
		return { code: "LIMIT_EXCEEDED", message: cause.message, next: workspaceUsageStep() };
	}
	const retry = axCall([...sameRun(input), ...jsonWords(input)]);
	return (
		credentialFailure(cause, { retry }) ?? {
			code: "PLATFORM_ERROR",
			message: cause instanceof Error ? cause.message : String(cause),
			next: launchMayHaveStarted(cause)
				? launchHistory("run", input.json)
				: { call: retry, why: "after correcting the refusal" },
		}
	);
}

function defaultRunClient(signal: AbortSignal, credentials = platformCredentials()) {
	const base = platformBase();
	return createSetsClient({
		base,
		credential: credentials.chain.resolve(base, RUNS_FEATURE),
		signal,
	});
}

function runExitCode(run: StandaloneRun): number {
	if (runIsLive(run)) return 2;
	return run.state === "succeeded" ? 0 : 1;
}

/** Create once, follow the native run stream, then read the same run’s stored evidence. */
export async function journeyCommand(
	input: JourneyCommandInput,
	deps: { credentials: PlatformCredentials } = { credentials: platformCredentials() },
): Promise<number> {
	let created: StandaloneRun | undefined;
	const interrupt = onInterrupt();
	try {
		const client = defaultRunClient(interrupt.signal, deps.credentials);
		const receipt = await client.createRun(input.document?.request ?? standaloneRequestOf(input));
		if (typeof receipt?.runId !== "string" || !receipt.runId.trim())
			throw new Error("The launch response did not include a run ID.");
		created = receipt;
		console.error(`Run ${created.runId} started.`);
		const evidence = await watchRun(client, created, {
			json: input.json,
			interrupt: interrupt.signal,
			waitMinutes: DEFAULT_WAIT_MINUTES,
		});
		printRun(evidence, input.json);
		const exit = runExitCode(evidence);
		if (exit === 2) {
			printNext(runViewStep(created.runId, input.json), { stderr: true });
		} else {
			printNext(resultNext(input), { stderr: input.json });
		}
		return exit;
	} catch (cause) {
		if (interrupt.signal.aborted) {
			printNext(
				created ? runViewStep(created.runId, input.json) : launchHistory("run", input.json),
				{ stderr: true },
			);
			return INTERRUPTED;
		}
		const error = launchFailure(input, cause);
		if (created) error.next = runViewStep(created.runId, input.json);
		reportError(error, {
			json: input.json,
			display: (message) => `Journey failed: ${message}`,
			served: servedBody(cause),
		});
		return 2;
	} finally {
		interrupt.stop();
	}
}

function runViewStep(runId: string, json: boolean): NextStep {
	return {
		call: axCall(["run", "view", runId, ...(json ? ["--json"] : [])]),
		why: "open the run already started",
	};
}

/** How `ax run view` prints the run it read: as its journey (`printRun`), or as a request document (`--spec`). */
export type RunPrinter = (evidence: StandaloneEvidence, json: boolean) => void;

export async function viewRun(
	runId: string,
	json: boolean,
	waitMinutes?: number,
	print: RunPrinter = printRun,
): Promise<number> {
	const interrupt = onInterrupt();
	try {
		const client = defaultRunClient(interrupt.signal);
		const run = await client.getRun(runId);
		const evidence =
			waitMinutes !== undefined && runIsLive(run)
				? await watchRun(client, run, { json, waitMinutes, interrupt: interrupt.signal })
				: run;
		print(evidence, json);
		return waitMinutes === undefined ? 0 : runExitCode(evidence);
	} catch (cause) {
		if (interrupt.signal.aborted) return INTERRUPTED;
		const next = runViewStep(runId, json);
		reportError(
			credentialFailure(cause, { retry: next.call }) ?? {
				code: "PLATFORM_ERROR",
				message: cause instanceof Error ? cause.message : String(cause),
				next,
			},
			{ json, served: servedBody(cause) },
		);
		return 2;
	} finally {
		interrupt.stop();
	}
}
