import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parse } from "yaml";
import { kindOf } from "../run-file/shape";
import { runInit } from "./run-init";

const ORIGIN = "https://api.ora.test";
let dir: string;

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "ax-run-init-"));
	vi.spyOn(console, "log").mockImplementation(() => {});
	vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe("runInit", () => {
	it("writes a starter run document whose first line points at the run schema", () => {
		const path = join(dir, "run.yaml");
		expect(runInit({ path, set: false, origin: ORIGIN })).toBe(0);
		const text = readFileSync(path, "utf8");
		expect(text.split("\n")[0]).toBe(
			`# yaml-language-server: $schema=${ORIGIN}/studio/v1/schemas/run.json`,
		);
		expect(kindOf(parse(text))).toBe("run");
		expect(text).toContain(`ax run validate -f ${path}`);
	});

	it("writes a starter set document with --set", () => {
		const path = join(dir, "set.yaml");
		expect(runInit({ path, set: true, origin: ORIGIN })).toBe(0);
		const text = readFileSync(path, "utf8");
		expect(text.split("\n")[0]).toBe(
			`# yaml-language-server: $schema=${ORIGIN}/studio/v1/schemas/set.json`,
		);
		expect(kindOf(parse(text))).toBe("set");
	});

	it("names secrets, never a value", () => {
		const path = join(dir, "run.yaml");
		runInit({ path, set: false, origin: ORIGIN });
		expect(parse(readFileSync(path, "utf8")).setup.secrets).toEqual({
			LINEAR_API_KEY: "linear-api-key",
			LINEAR_API_KEY_MCP: "linear-api-key",
		});
	});

	it("never overwrites a file that is already there", () => {
		const path = join(dir, "run.yaml");
		writeFileSync(path, "goal: mine\n");
		expect(runInit({ path, set: false, origin: ORIGIN })).toBe(2);
		expect(readFileSync(path, "utf8")).toBe("goal: mine\n");
		expect(console.error).toHaveBeenCalledWith(expect.stringContaining("already exists"));
	});

	it("refuses a path that is not .yaml or .yml, as its message says", () => {
		expect(runInit({ path: join(dir, "run.txt"), set: false, origin: ORIGIN })).toBe(2);
		expect(runInit({ path: join(dir, "run"), set: false, origin: ORIGIN })).toBe(2);
		expect(runInit({ path: join(dir, "run.yml"), set: false, origin: ORIGIN })).toBe(0);
	});

	it("refuses a .json path: the starter is YAML", () => {
		expect(runInit({ path: join(dir, "run.json"), set: false, origin: ORIGIN })).toBe(2);
	});

	it("writes run.yaml when no path is named", () => {
		const write = vi.fn();
		expect(runInit({ set: false, origin: ORIGIN, write })).toBe(0);
		expect(write).toHaveBeenCalledWith("run.yaml", expect.any(String));
	});
});
