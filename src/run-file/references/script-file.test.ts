import { describe, expect, it } from "vitest";
import { CWD, memoryDeps } from "../memory-deps.test-support";
import { runBodyFromFile } from "../request-body";
import { contextFor } from "./context.test-support";
import { resolveReferences } from "./index";
import { runtimeOf, scriptFile } from "./script-file";

const SCRIPT = "#!/bin/sh\necho ready\n";

describe("scriptFile", () => {
	it("sends the file's contents as run, keeping the script's other fields", async () => {
		const setup = { script: { file: "./setup.sh", timeout: 60, secrets: ["A"], outputs: ["X"] } };
		const resolved = await scriptFile.resolve(setup, contextFor({ [`${CWD}/setup.sh`]: SCRIPT }));
		expect(resolved).toEqual({
			script: { run: SCRIPT, runtime: "bash", timeout: 60, secrets: ["A"], outputs: ["X"] },
		});
	});

	it("reads the file from the document's directory", async () => {
		const context = { ...contextFor({ "/docs/scripts/setup.py": "print(1)" }), baseDir: "/docs" };
		const resolved = await scriptFile.resolve({ script: { file: "scripts/setup.py" } }, context);
		expect(resolved.script).toEqual({ run: "print(1)", runtime: "python" });
	});

	it("keeps a runtime the document names over the one the extension names", async () => {
		const setup = { script: { file: "./setup.sh", runtime: "python" } };
		const resolved = await scriptFile.resolve(setup, contextFor({ [`${CWD}/setup.sh`]: SCRIPT }));
		expect(resolved.script).toMatchObject({ runtime: "python" });
	});

	it("refuses a script with both file and run", async () => {
		const setup = { script: { file: "./setup.sh", run: "echo" } };
		await expect(scriptFile.resolve(setup, contextFor())).rejects.toThrow(
			"setup.script has both file and run",
		);
	});

	it("says which script file it cannot read", async () => {
		await expect(
			scriptFile.resolve({ script: { file: "./gone.sh" } }, contextFor()),
		).rejects.toThrow("setup.script.file: cannot read ./gone.sh (ENOENT)");
	});

	it("leaves a script written inline as it is", async () => {
		const setup = { script: "echo ready" };
		expect(await scriptFile.resolve(setup, contextFor())).toBe(setup);
	});

	it("resolves a variant's script, and names the variant when it cannot", async () => {
		const body = {
			variants: [{ name: "a" }, { name: "b", setup: { script: { file: "./b.js" } } }],
		};
		const resolved = await resolveReferences(
			body,
			contextFor({ [`${CWD}/b.js`]: "console.log(1)" }),
		);
		expect(resolved.variants).toEqual([
			{ name: "a" },
			{ name: "b", setup: { script: { run: "console.log(1)", runtime: "javascript" } } },
		]);
		await expect(resolveReferences(body, contextFor())).rejects.toThrow(
			"variants[1].setup.script.file",
		);
	});

	it("reads a script named in a document on stdin from the working directory", async () => {
		const deps = memoryDeps(
			{ [`${CWD}/setup.sh`]: SCRIPT },
			{ stdin: '{"goal":"a","setup":{"script":{"file":"setup.sh"}}}' },
		);
		const body = await runBodyFromFile("-", {}, deps);
		expect(body.setup?.script).toEqual({ run: SCRIPT, runtime: "bash" });
	});
});

describe("runtimeOf", () => {
	it.each([
		["setup.sh", "bash"],
		["setup.bash", "bash"],
		["setup.js", "javascript"],
		["setup.mjs", "javascript"],
		["setup.cjs", "javascript"],
		["setup.py", "python"],
		["setup.PY", "python"],
		["setup", "bash"],
		["setup.rb", "bash"],
	])("names %s's runtime %s", (file, runtime) => {
		expect(runtimeOf(file)).toBe(runtime);
	});
});
