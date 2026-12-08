import pc from "picocolors";
import { plainLines } from "./ansi";

// An agent writes its answer in Markdown, and a terminal shows it as text. These are the few marks an
// answer actually uses, drawn the way a terminal can: `**bold**` and a `#` heading in bold, `code` in
// cyan, and a fenced block as its lines, dimmed and untouched. Anything else (lists, tables, links)
// already reads well as written and is left alone. With colour off (a pipe, NO_COLOR) the marks are
// still removed, so the words read cleanly either way.

/** The paints an answer uses; picocolors' by default. */
export interface AnswerPalette {
	bold: (text: string) => string;
	code: (text: string) => string;
	block: (text: string) => string;
}

const DEFAULT_PALETTE: AnswerPalette = { bold: pc.bold, code: pc.cyan, block: pc.dim };

const FENCE = /^\s*(```|~~~)/;
const HEADING = /^\s{0,3}#{1,6}\s+(.*?)(?:\s+#+)?\s*$/;

/**
 * One line of prose: inline code first (its contents are never read as bold), then bold. As in Markdown, `__`
 * neither opens nor closes inside a word, so an identifier such as WORKER__HTTP__PORT is left as written.
 */
function inline(line: string, paint: AnswerPalette): string {
	return line
		.split(/(`[^`\n]+`)/)
		.map((part) =>
			part.length > 2 && part.startsWith("`") && part.endsWith("`")
				? paint.code(part.slice(1, -1))
				: part.replace(
						/\*\*([^*\n]+)\*\*|(?<![\p{L}\p{N}_])__([^_\n]+)__(?![\p{L}\p{N}_])/gu,
						(_whole, star?: string, under?: string) => paint.bold(star ?? under ?? ""),
					),
		)
		.join("");
}

/** An answer as terminal lines, its control bytes dropped first. */
export function answerRows(answer: string, paint: AnswerPalette = DEFAULT_PALETTE): string[] {
	const rows: string[] = [];
	let inBlock = false;
	for (const line of plainLines(answer).split("\n")) {
		if (FENCE.test(line)) {
			inBlock = !inBlock;
			continue;
		}
		if (inBlock) {
			rows.push(line.trim() ? paint.block(line) : "");
			continue;
		}
		const heading = HEADING.exec(line);
		if (heading) rows.push(paint.bold(inline(heading[1] ?? "", paint)));
		else rows.push(inline(line, paint));
	}
	return rows;
}
