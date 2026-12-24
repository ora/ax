import type { RunPreview } from "../api/run-spec";
import type { SetPreview } from "../api/sets";
import { renderPreview } from "../journey-set/render";
import { plain } from "../ui/ansi";
import { setupLines } from "./setup-summary";

// `ax run validate` for a person: what ora made of the document, in its own words and numbers. Every
// value is one the preview served (the agent a bare harness means, the planned run count, the notes).

const indent = (lines: readonly string[], by: string): string[] =>
	lines.map((line) => `${by}${line}`);

function setupBlock(setup: unknown): string[] {
	const lines = setupLines(setup);
	return lines.length > 0 ? ["  Setup:", ...indent(lines, "    ")] : [];
}

/** The run ora would start: its goal, site, agent and parameters, setup, and ora's notes. */
export function renderRunPreview(preview: RunPreview): string {
	const params = Object.entries(preview.agent.params ?? {});
	return [
		"ora accepts this run. Nothing was started.",
		`  Goal: ${plain(preview.goal)}`,
		...(preview.site ? [`  Site: ${plain(preview.site)}`] : []),
		`  Agent: ${plain(preview.agent.id)}`,
		...(params.length > 0
			? [
					`  Params: ${params.map(([name, value]) => `${plain(name)} ${plain(String(value))}`).join(", ")}`,
				]
			: []),
		...setupBlock(preview.setup),
		...indent(preview.notes.map(plain), "  "),
	].join("\n");
}

/** The set ora would start: the preview a launch shows (its planned run count included), and its setup. */
export function renderSetPreview(preview: SetPreview): string {
	return [
		"ora accepts this set. Nothing was launched.",
		renderPreview(preview),
		...setupBlock(preview.setup),
	].join("\n");
}
