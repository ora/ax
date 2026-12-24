import { parseArgs } from "node:util";
import { UsageError } from "../commands/dispatch";
import { journeyCommand, standaloneRequestOf } from "../commands/journey";
import { runBodyFromFile } from "../run-file/request-body";
import type { RunCliContext } from "./context";
import { agent, documentInput, output, text, withoutOra } from "./options";
import { printBody } from "./print-body";

/**
 * `ax run`'s words read: the document named (`-f`), the goal and flags typed (beside `-f`, its overrides),
 * and how to answer. One reading, so a suggested call can be read back exactly as the person's was.
 */
export function singleRunArgs(rawArgs: string[]) {
	const { values, positionals } = parseArgs({
		args: rawArgs,
		allowPositionals: true,
		options: { ...output, ...agent, ...withoutOra, ...documentInput, harness: text, model: text },
	});
	const file = values.file;
	if (file === undefined && (positionals.length !== 1 || !positionals[0].trim()))
		throw new UsageError("ax run takes one goal. Use ax run set create for a set.");
	if (file !== undefined && (positionals.length > 1 || positionals.some((goal) => !goal.trim())))
		throw new UsageError(
			"ax run -f <file> takes at most one goal, which replaces the document's goal.",
		);
	if (values.agent !== undefined) {
		if (values.harness !== undefined || values.model !== undefined)
			throw new UsageError(
				"Pass the harness and optional model together as --agent <harness[/model]>.",
			);
		if (!values.agent.trim() || values.agent.includes(","))
			throw new UsageError("--agent takes one agent as harness or harness/model.");
	}
	const typed = {
		intent: positionals[0],
		domain: values.domain,
		agent: values.agent?.trim() ?? values.harness,
		model: values.model,
		// Only when typed: beside `-f`, an absent flag leaves the document's own field as written.
		...(values["skip-agent-front"] ? { skipAgentFront: true } : {}),
	};
	return { file, typed, json: Boolean(values.json), printBody: Boolean(values["print-body"]) };
}

/** `ax run "<goal>"` or `ax run -f <file> ["<goal>"]`: one run, started on Ora's front. */
export async function singleRunCommand(
	rawArgs: string[],
	_context: RunCliContext,
): Promise<number> {
	const { file, typed, json, printBody: printOnly } = singleRunArgs(rawArgs);
	const document =
		file === undefined
			? undefined
			: {
					file,
					request: await runBodyFromFile(file, {
						goal: typed.intent,
						site: typed.domain,
						agent: typed.agent,
						model: typed.model,
						skipAgentFront: typed.skipAgentFront,
					}),
					typed,
				};
	if (printOnly)
		return printBody(document?.request ?? standaloneRequestOf(typed), ["run", ...rawArgs]);
	const request = document?.request;
	return journeyCommand({
		...typed,
		...(request
			? {
					intent: typeof request.goal === "string" ? request.goal : "",
					domain: typeof request.site === "string" ? request.site : undefined,
				}
			: {}),
		json,
		document,
	});
}
