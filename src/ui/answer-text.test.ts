import { describe, expect, it } from "vitest";
import { type AnswerPalette, answerRows } from "./answer-text";

// Paints that leave visible marks, so a test can see exactly what each piece was drawn as.
const MARKED: AnswerPalette = {
	bold: (text) => `<b>${text}</b>`,
	code: (text) => `<c>${text}</c>`,
	block: (text) => `<k>${text}</k>`,
};

// An answer as an agent wrote it.
const ANSWER = [
	"Here are the results:",
	"",
	"**1) SETUP_MARKER.txt:**",
	"setup ran at 18:41:49",
	"",
	"**3) cowsay moo output:**",
	"```",
	" _____",
	"< moo >",
	"",
	"        \\   ^__^ **not bold**",
	"```",
	"",
	"## DeepWiki",
	"Run `cowsay moo` to see it again.",
].join("\n");

describe("answerRows", () => {
	it("draws bold, headings, inline code and a fenced block, and drops the marks", () => {
		expect(answerRows(ANSWER, MARKED)).toEqual([
			"Here are the results:",
			"",
			"<b>1) SETUP_MARKER.txt:</b>",
			"setup ran at 18:41:49",
			"",
			"<b>3) cowsay moo output:</b>",
			"<k> _____</k>",
			"<k>< moo ></k>",
			"",
			"<k>        \\   ^__^ **not bold**</k>",
			"",
			"<b>DeepWiki</b>",
			"Run <c>cowsay moo</c> to see it again.",
		]);
	});

	it("leaves double underscores inside an identifier as written, and still reads __bold__ on its own", () => {
		expect(answerRows("Set WORKER__HTTP__PORT to 3000", MARKED)).toEqual([
			"Set WORKER__HTTP__PORT to 3000",
		]);
		expect(answerRows("__bold__ word", MARKED)).toEqual(["<b>bold</b> word"]);
		expect(answerRows("snake__case__name and **star**", MARKED)).toEqual([
			"snake__case__name and <b>star</b>",
		]);
	});

	it("keeps a heading's trailing # unless a space sets it apart, as Markdown does", () => {
		expect(answerRows("## Use C#\n# Results ##", MARKED)).toEqual([
			"<b>Use C#</b>",
			"<b>Results</b>",
		]);
	});

	it("never reads bold inside inline code", () => {
		expect(answerRows("use `**kwargs` here", MARKED)).toEqual(["use <c>**kwargs</c> here"]);
		expect(answerRows("**`a**` b**", MARKED)).toEqual(["<b><c>a**</c> b</b>"]);
	});

	it("draws bold around inline code, as agents often write a name", () => {
		expect(answerRows("Use the built-in **`express.static(root)`** middleware.", MARKED)).toEqual([
			"Use the built-in <b><c>express.static(root)</c></b> middleware.",
		]);
		expect(answerRows("**Run `npm ci` first**, then __`npm test`__", MARKED)).toEqual([
			"<b>Run <c>npm ci</c> first</b>, then <b><c>npm test</c></b>",
		]);
	});

	it("keeps a block open to the end when its fence never closes", () => {
		expect(answerRows("before\n```\n**inside**", MARKED)).toEqual(["before", "<k>**inside**</k>"]);
	});

	it("leaves lists, single stars and links as written", () => {
		const text = "- one\n* two\n2 * 3 = 6\n[docs](https://acme.dev)";
		expect(answerRows(text, MARKED)).toEqual(text.split("\n"));
	});

	it("drops the bytes that would drive the terminal", () => {
		expect(answerRows("hi\u001b]0;pwned\u0007 **there**", MARKED)).toEqual([
			"hi ]0;pwned  <b>there</b>",
		]);
	});
});
