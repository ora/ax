import type { StandaloneEvidence } from "../api/standalone";
import { axCall, placeholder, printNext } from "../report/next-line";
import { renderRunSpec } from "../run-file/spec";
import type { RunPrinter } from "./journey";

// `ax run view <id> --spec`: the run read as ever, printed as the request document that starts the same
// run again (YAML on stdout, so it can be saved), with the Next line on stderr.

export const runSpecPrinter =
	(origin: string): RunPrinter =>
	(run: StandaloneEvidence) => {
		process.stdout.write(renderRunSpec(run, origin));
		printNext(
			{
				call: axCall(["run", "-f", placeholder("file")]),
				why: "save this document, then start the same run again",
			},
			{ stderr: true },
		);
	};
