import type { EventEmitter } from "node:events";
import { StringDecoder } from "node:string_decoder";

// Where `ax secrets create` reads a secret's value, never the command line (which lands in shell
// history and in every process listing): a hidden prompt when a person is at the terminal, else
// all of stdin (`printf %s "$TOKEN" | ax secrets create NAME`). The value is handed to the caller
// and nowhere else: never echoed, printed or logged.

/** What a secret's value is read from (the process's own terminal, or a test's stand-in). */
export interface SecretValueInput {
	/** A person is at the terminal (stdin is a TTY): the value is asked for there, hidden. */
	readonly interactive: boolean;
	/** The value typed at a hidden prompt, or null when the person stopped (Ctrl-C). */
	prompt(question: string): Promise<string | null>;
	/** All of stdin, as text. */
	readAll(): Promise<string>;
}

export type ValueRead = { value: string } | { interrupted: true };

/** One way of reading the value (Strategy), chosen by whether a person is at the terminal. */
type ValueReader = (input: SecretValueInput, name: string) => Promise<ValueRead>;

const fromPrompt: ValueReader = async (input, name) => {
	const typed = await input.prompt(`Value for ${name} (hidden, then Enter): `);
	return typed === null ? { interrupted: true } : { value: typed };
};

/** One trailing line break is dropped, so `echo "$TOKEN" |` stores what `printf %s` would. */
const fromStdin: ValueReader = async (input) => ({
	value: (await input.readAll()).replace(/\r?\n$/, ""),
});

/** The value, from the reader for this input. */
export function readSecretValue(input: SecretValueInput, name: string): Promise<ValueRead> {
	return (input.interactive ? fromPrompt : fromStdin)(input, name);
}

/** Empty, or nothing but whitespace: nothing a secret could be. */
export function isEmptyValue(value: string): boolean {
	return value.trim().length === 0;
}

/** The terminal a hidden prompt reads keys from: a TTY that can stop echoing (raw mode). */
export interface RawInput extends EventEmitter {
	setRawMode(raw: boolean): unknown;
	resume(): unknown;
	pause(): unknown;
}

const ENTER = new Set(["\r", "\n", "\u0004"]); // Enter, or Ctrl-D
const INTERRUPT = "\u0003"; // Ctrl-C
const ERASE = new Set(["\u007f", "\b"]);
const ESCAPE = "\u001b";

/**
 * Ask on `output` and read one line from `input` with echo off: no character typed is written
 * back. Backspace erases, Enter (or Ctrl-D) ends the line, Ctrl-C stops (null). An escape sequence
 * (an arrow or function key) is dropped whole, even when its bytes arrive in separate reads, and a
 * lone Escape is ignored.
 */
export function hiddenPrompt(
	question: string,
	io: { input: RawInput; output: { write(text: string): unknown } },
): Promise<string | null> {
	const { input, output } = io;
	output.write(question);
	input.setRawMode(true);
	input.resume();
	const decoder = new StringDecoder("utf8");
	let value = "";
	// Where an escape sequence stands: after ESC, then inside `ESC [` or `ESC O` until its final byte.
	let sequence: "none" | "started" | "inside" = "none";
	return new Promise((resolve) => {
		const finish = (result: string | null) => {
			input.off("data", onData);
			input.setRawMode(false);
			input.pause();
			output.write("\n");
			resolve(result);
		};
		function onData(chunk: Buffer | string) {
			const text = typeof chunk === "string" ? chunk : decoder.write(chunk);
			for (const char of text) {
				if (sequence === "inside") {
					if (char >= "@" && char <= "~") sequence = "none";
					continue;
				}
				if (sequence === "started") {
					sequence = char === "[" || char === "O" ? "inside" : "none";
					if (sequence === "inside") continue;
				}
				if (char === ESCAPE) {
					sequence = "started";
					continue;
				}
				if (ENTER.has(char)) return finish(value);
				if (char === INTERRUPT) return finish(null);
				if (ERASE.has(char)) value = [...value].slice(0, -1).join("");
				else if (char >= " ") value += char;
			}
		}
		input.on("data", onData);
	});
}

/** The process's own terminal and stdin: the prompt on stderr, so stdout stays the command's answer. */
export function processValueInput(): SecretValueInput {
	return {
		interactive: process.stdin.isTTY === true,
		prompt: (question) => hiddenPrompt(question, { input: process.stdin, output: process.stderr }),
		async readAll() {
			const chunks: Buffer[] = [];
			for await (const chunk of process.stdin) chunks.push(Buffer.from(chunk));
			return Buffer.concat(chunks).toString("utf8");
		},
	};
}
