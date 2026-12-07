import { PlatformApiError } from "../api/platform-error";
import { errorChain } from "../report/error-chain";
import { axCall, type NextStep, placeholder } from "../report/next-line";

/** A client refusal establishes that the launch failed. A timeout or a lost response leaves its outcome unknown. */
export function launchMayHaveStarted(cause: unknown): boolean {
	for (const error of errorChain(cause)) {
		if (error instanceof PlatformApiError)
			return error.status === 408 || error.status < 400 || error.status >= 500;
	}
	return true;
}

export function launchHistory(kind: "run" | "set", json: boolean): NextStep {
	const output = json ? ["--json"] : [];
	if (kind === "set")
		return {
			call: axCall(["run", "set", "list", ...output]),
			why: "the set may have started. Check the newest sets for your launch",
		};
	return {
		call: "Open the run history in your Studio workspace",
		why:
			"the run may have started. Find the goal and submission time (GET /studio/v1/runs?view=evaluations), then use " +
			axCall(["run", "view", placeholder("run-id"), ...output]),
	};
}
