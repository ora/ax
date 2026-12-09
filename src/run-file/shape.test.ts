import { describe, expect, it } from "vitest";
import { assertKind, kindOf } from "./shape";

describe("kindOf", () => {
	it.each([
		[{ goal: "a" }, "run"],
		[{ goal: "a", agent: "codex" }, "run"],
		[{ goals: ["a"] }, "set"],
		[{ variants: [] }, "set"],
		[{ agents: ["codex"] }, "set"],
		[{ site: "linear.app" }, undefined],
		[{ goal: "a", goals: ["b"] }, undefined],
	])("reads %j as %s", (body, kind) => {
		expect(kindOf(body)).toBe(kind);
	});
});

describe("assertKind", () => {
	it("sends a set document given to ax run to ax run set create -f", () => {
		expect(() => assertKind({ goals: ["a"] }, "run", "set.yaml")).toThrow(
			"Start it with ax run set create -f set.yaml",
		);
	});

	it("refuses a document with both a goal and a set's fields", () => {
		expect(() => assertKind({ goal: "a", agents: ["codex"] }, "run", "x.yaml")).toThrow(
			"has both goal",
		);
	});

	it("sends a run document given to the set command to ax run -f", () => {
		expect(() => assertKind({ goal: "a" }, "set", "run.yaml")).toThrow(
			"Start it with ax run -f run.yaml",
		);
	});

	it("lets a document with neither shape through to either command", () => {
		expect(() => assertKind({ setup: {} }, "run", "x.yaml")).not.toThrow();
		expect(() => assertKind({ setup: {} }, "set", "x.yaml")).not.toThrow();
	});
});
