import { describe, expect, it } from "vitest";
import { setRequestOf, wholeNumber } from "./args";

const flags = (over: Record<string, unknown> = {}) => ({
	domain: "linear.app",
	levels: false,
	...over,
});

describe("setRequestOf", () => {
	it("is the request the platform takes: the site and goals as typed, and only the flags given", () => {
		expect(setRequestOf(["Find pricing"], flags())).toEqual({
			request: { site: "linear.app", goals: ["Find pricing"] },
		});
		expect(
			setRequestOf(
				["a", "b"],
				flags({
					agents: "claude-code, codex/gpt-5.4-mini",
					levels: true,
					brand: " Linear ",
					docs: "https://linear.app/docs",
					exact: "https://linear.app/developers",
					repeat: "3",
				}),
			),
		).toEqual({
			request: {
				site: "linear.app",
				goals: ["a", "b"],
				agents: ["claude-code", "codex/gpt-5.4-mini"],
				levels: true,
				brand: "Linear",
				docs: "https://linear.app/docs",
				exact: "https://linear.app/developers",
				repeat: 3,
			},
		});
	});

	it("sends the same one-agent selection for either spelling", () => {
		for (const agent of ["codex", "codex/provider/model"]) {
			expect(setRequestOf(["a"], flags({ agent }))).toEqual(
				setRequestOf(["a"], flags({ agents: agent })),
			);
		}
	});

	it("refuses what cannot be a request: no site, no goal, both ways of naming agents, a repeat that is no number", () => {
		expect(setRequestOf(["a"], flags({ domain: undefined }))).toMatchObject({
			problem: expect.stringContaining("--domain"),
		});
		expect(setRequestOf([], flags())).toMatchObject({
			problem: expect.stringContaining("at least one goal"),
		});
		expect(setRequestOf(["a"], flags({ agents: "codex", agent: "codex" }))).toMatchObject({
			problem: expect.stringContaining("--agents"),
		});
		expect(setRequestOf(["a"], flags({ agents: " , " }))).toMatchObject({
			problem: expect.stringContaining("--agents"),
		});
		expect(setRequestOf(["a"], flags({ repeat: "three" }))).toMatchObject({
			problem: expect.stringContaining("--repeat"),
		});
	});

	it("leaves every limit to the platform: 6 goals and repeat 99 are a request, refused by its preview", () => {
		expect(setRequestOf(["1", "2", "3", "4", "5", "6"], flags({ repeat: "99" }))).toMatchObject({
			request: { repeat: 99 },
		});
	});
});

describe("setRequestOf: --check", () => {
	const id = "3f2c9a1e-7b4d-4e21-9c0a-5d8f1e2b6a73";
	const goalsOf = (check: string[], goals = ["a", "b"]) => setRequestOf(goals, flags({ check }));

	it("a new check is name=instructions, split on the first =, and its goal becomes an object", () => {
		expect(goalsOf(["1:lowest-entry=Names the lowest entry, a=b"])).toEqual({
			request: {
				site: "linear.app",
				goals: [
					{
						text: "a",
						checks: [{ name: "lowest-entry", instructions: "Names the lowest entry, a=b" }],
					},
					"b",
				],
			},
		});
	});

	it("a bare uuid is a saved check by id, any other bare text one by name", () => {
		expect(goalsOf([`2:${id}`, "2:lowest-entry"])).toEqual({
			request: {
				site: "linear.app",
				goals: ["a", { text: "b", checks: [{ id }, { name: "lowest-entry" }] }],
			},
		});
	});

	it("keeps the order given, across goals, and the colon in instructions", () => {
		expect(goalsOf(["2:x=one: two", "1:y", "2:z"])).toMatchObject({
			request: {
				goals: [
					{ text: "a", checks: [{ name: "y" }] },
					{ text: "b", checks: [{ name: "x", instructions: "one: two" }, { name: "z" }] },
				],
			},
		});
	});

	it("without --check the goals stay the plain strings typed, byte for byte", () => {
		for (const check of [undefined, []]) {
			expect(JSON.stringify(setRequestOf(["a", "b"], flags({ check })))).toBe(
				JSON.stringify(setRequestOf(["a", "b"], flags())),
			);
		}
		expect(setRequestOf(["a"], flags({ check: [] }))).toEqual({
			request: { site: "linear.app", goals: ["a"] },
		});
	});

	it("refuses, before any request, a missing colon, a bad goal number, an empty name, empty instructions, no check", () => {
		for (const [spec, words] of [
			["lowest-entry=x", "no goal number"],
			["x:name=y", 'names goal "x"'],
			["0:name=y", 'names goal "0"'],
			["3:name=y", "numbered 1 to 2"],
			["1:=instructions", "empty name"],
			["1:name=", "empty instructions"],
			["1:", "names no check"],
		] as const) {
			expect(goalsOf([spec])).toMatchObject({ problem: expect.stringContaining(words) });
		}
	});

	it("leaves the 5-check and length limits to the platform", () => {
		const many = Array.from({ length: 6 }, (_, i) => `1:c${i}`);
		expect(goalsOf(many)).toMatchObject({
			request: { goals: [{ checks: expect.any(Array) }, "b"] },
		});
	});
});

describe("wholeNumber", () => {
	it("is a whole number of 1 or more", () => {
		expect([
			wholeNumber("1"),
			wholeNumber(" 60 "),
			wholeNumber("0"),
			wholeNumber("1.5"),
			wholeNumber("-2"),
			wholeNumber("x"),
		]).toEqual([1, 60, undefined, undefined, undefined, undefined]);
	});
});
