import { EventEmitter } from "node:events";
import { describe, expect, it } from "vitest";
import { hiddenPrompt, isEmptyValue, type RawInput, readSecretValue } from "./value";

/** A terminal stand-in: records raw mode, and is typed into by `type`. */
function fakeTerminal() {
	const modes: boolean[] = [];
	const input = Object.assign(new EventEmitter(), {
		setRawMode: (raw: boolean) => modes.push(raw),
		resume: () => {},
		pause: () => {},
	}) as RawInput;
	const written: string[] = [];
	const output = { write: (text: string) => written.push(text) };
	const type = (...chunks: (string | Buffer)[]) => {
		for (const chunk of chunks) input.emit("data", chunk);
	};
	return { input, output, written, modes, type };
}

describe("hiddenPrompt", () => {
	it("asks, reads the line with echo off, and writes back nothing that was typed", async () => {
		const terminal = fakeTerminal();
		const answer = hiddenPrompt("Value: ", terminal);
		terminal.type("lin_", Buffer.from("api_1"), "23\r");
		expect(await answer).toBe("lin_api_123");
		expect(terminal.written.join("")).toBe("Value: \n");
		expect(terminal.modes).toEqual([true, false]);
		expect(terminal.input.listenerCount("data")).toBe(0);
	});

	it("erases on backspace, drops an arrow key, and ends on Ctrl-D too", async () => {
		const terminal = fakeTerminal();
		const answer = hiddenPrompt("Value: ", terminal);
		terminal.type("abx\u007f", "\u001b[D", "c\u0004");
		expect(await answer).toBe("abc");
	});

	it("drops an escape sequence whose bytes arrive in separate reads", async () => {
		const terminal = fakeTerminal();
		const answer = hiddenPrompt("Value: ", terminal);
		terminal.type("ab\u001b", "[D", "c\u001b[1;5", "C", "d\r");
		expect(await answer).toBe("abcd");
	});

	it("ignores a lone Escape and keeps what is typed after it", async () => {
		const terminal = fakeTerminal();
		const answer = hiddenPrompt("Value: ", terminal);
		terminal.type("ab\u001bcd\r");
		expect(await answer).toBe("abcd");
	});

	it("reads a character split across two chunks whole", async () => {
		const terminal = fakeTerminal();
		const answer = hiddenPrompt("Value: ", terminal);
		const bytes = Buffer.from("é\r");
		terminal.type(bytes.subarray(0, 1), bytes.subarray(1));
		expect(await answer).toBe("é");
	});

	it("answers null on Ctrl-C and leaves the terminal as it found it", async () => {
		const terminal = fakeTerminal();
		const answer = hiddenPrompt("Value: ", terminal);
		terminal.type("secr\u0003");
		expect(await answer).toBeNull();
		expect(terminal.modes).toEqual([true, false]);
	});
});

describe("readSecretValue", () => {
	const input = (over: { interactive: boolean; typed?: string | null; stdin?: string }) => ({
		interactive: over.interactive,
		prompt: async () => over.typed ?? null,
		readAll: async () => over.stdin ?? "",
	});

	it("asks at the hidden prompt when a person is at the terminal", async () => {
		expect(await readSecretValue(input({ interactive: true, typed: "tok" }), "N")).toEqual({
			value: "tok",
		});
		expect(await readSecretValue(input({ interactive: true, typed: null }), "N")).toEqual({
			interrupted: true,
		});
	});

	it.each([
		["tok", "tok"],
		["tok\n", "tok"],
		["tok\r\n", "tok"],
		["line one\nline two\n\n", "line one\nline two\n"],
	])("reads stdin otherwise, dropping one trailing line break (%j)", async (stdin, value) => {
		expect(await readSecretValue(input({ interactive: false, stdin }), "N")).toEqual({ value });
	});
});

describe("isEmptyValue", () => {
	it.each([
		["", true],
		[" \t\n", true],
		["x", false],
	])("%j is empty: %s", (value, empty) => {
		expect(isEmptyValue(value)).toBe(empty);
	});
});
