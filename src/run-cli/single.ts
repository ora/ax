import { parseArgs } from "node:util";
import { UsageError } from "../commands/dispatch";
import { journeyCommand, standaloneRequestOf } from "../commands/journey";
import { runExecutable } from "../report/next-line";
import { runBodyFromFile } from "../run-file/request-body";
import type { RunCliContext } from "./context";
import { agent, documentInput, output, text } from "./options";
import { printBody } from "./print-body";

/** `ax run "<goal>"` or `ax run -f <file> ["<goal>"]`: one run, started on Ora's front. */
export async function singleRunCommand(rawArgs: string[], context: RunCliContext): Promise<number> {
	const { values, positionals } = parseArgs({
		args: rawArgs,
		allowPositionals: true,
		options: { ...output, ...agent, ...documentInput, harness: text, model: text },
	});
	const bin = runExecutable();
	const file = values.file;
	if (file === undefined && (positionals.length !== 1 || !positionals[0].trim()))
		throw new UsageError(`${bin} run takes one goal. Use ${bin} run set create for a set.`);
	if (file !== undefined && (positionals.length > 1 || positionals.some((goal) => !goal.trim())))
		throw new UsageError(
			`${bin} run -f <file> takes at most one goal, which replaces the document's goal.`,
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
	};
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
					}),
				};
	if (values["print-body"])
		return printBody(document?.request ?? standaloneRequestOf(typed), ["run", ...rawArgs]);
	const request = document?.request;
	return journeyCommand({
		makeClient: context.makeClient,
		...typed,
		...(request
			? {
					intent: typeof request.goal === "string" ? request.goal : "",
					domain: typeof request.site === "string" ? request.site : undefined,
				}
			: {}),
		json: Boolean(values.json),
		document,
	});
}
