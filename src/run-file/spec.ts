import { stringify } from "yaml";
import type { StandaloneEvidence } from "../api/standalone";
import { schemaModeline } from "./schemas";

// `ax run view <id> --spec`: a run as the request document that would run it again. Every field is
// the run's own, as the platform served it; the agent is written `harness/model`, as `--agent` takes it.

export type RunSpecSource = Pick<
	StandaloneEvidence,
	"goal" | "site" | "harness" | "model" | "params" | "setup" | "skipAgentFront"
>;

/** The request a run was created with, as a run document. */
export function runSpecOf(run: RunSpecSource): Record<string, unknown> {
	return {
		version: 1,
		goal: run.goal,
		...(run.site ? { site: run.site } : {}),
		agent: run.model ? `${run.harness}/${run.model}` : run.harness,
		...(run.params != null ? { params: run.params } : {}),
		...(run.setup != null ? { setup: run.setup } : {}),
		// Kept, or the document would start the same goal WITH Ora and call it the same run.
		...(run.skipAgentFront ? { skipAgentFront: true } : {}),
	};
}

/** The run document as YAML, its first line pointing an editor at the run schema on `origin`. */
export function renderRunSpec(run: RunSpecSource, origin: string): string {
	return `${schemaModeline(origin, "run")}\n${stringify(runSpecOf(run), { lineWidth: 0 })}`;
}
