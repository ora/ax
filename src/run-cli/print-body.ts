import { EXIT } from "../commands/exit-codes";
import { axCall, printNext } from "../report/next-line";

/**
 * `--print-body`: the body the command would send (flags and local references resolved), on stdout, and
 * nothing sent. The Next line, on stderr, is the same command without the flag.
 */
export function printBody(body: unknown, words: readonly string[]): number {
	process.stdout.write(`${JSON.stringify(body, null, 2)}\n`);
	printNext(
		{ call: axCall(words.filter((word) => word !== "--print-body")), why: "send it" },
		{ stderr: true },
	);
	return EXIT.OK;
}
