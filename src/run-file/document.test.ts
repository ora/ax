import { describe, expect, it } from "vitest";
import { loadDocument } from "./document";
import { CWD, memorySource } from "./memory-deps.test-support";
import { RunFileError } from "./run-file-error";

const YAML = "goal: Find pricing\nsite: linear.app\n";
const JSON_TEXT = '{"goal":"Find pricing","site":"linear.app"}';
const BODY = { goal: "Find pricing", site: "linear.app" };

describe("loadDocument", () => {
	it("reads a .yaml file as YAML, its references starting from its own directory", async () => {
		const loaded = await loadDocument(
			"docs/run.yaml",
			memorySource({ [`${CWD}/docs/run.yaml`]: YAML }),
		);
		expect(loaded).toEqual({ body: BODY, baseDir: `${CWD}/docs`, label: "docs/run.yaml" });
	});

	it("reads a .yml file as YAML", async () => {
		const loaded = await loadDocument("run.yml", memorySource({ [`${CWD}/run.yml`]: YAML }));
		expect(loaded.body).toEqual(BODY);
	});

	it("reads a .json file as JSON", async () => {
		const loaded = await loadDocument("run.json", memorySource({ [`${CWD}/run.json`]: JSON_TEXT }));
		expect(loaded.body).toEqual(BODY);
	});

	it("holds a .json file to JSON, even when the text is YAML", async () => {
		const loading = loadDocument("run.json", memorySource({ [`${CWD}/run.json`]: YAML }));
		await expect(loading).rejects.toThrow("run.json is not valid JSON");
	});

	it("reads JSON from stdin, its references starting from the working directory", async () => {
		const loaded = await loadDocument("-", memorySource({}, JSON_TEXT));
		expect(loaded).toEqual({ body: BODY, baseDir: CWD, label: "-" });
	});

	it("reads YAML from stdin when it is not JSON", async () => {
		const loaded = await loadDocument("-", memorySource({}, YAML));
		expect(loaded.body).toEqual(BODY);
	});

	it("tries JSON, then YAML, for an extension that names neither", async () => {
		const loaded = await loadDocument("run.txt", memorySource({ [`${CWD}/run.txt`]: YAML }));
		expect(loaded.body).toEqual(BODY);
	});

	it("drops an editor's $schema key, which is no request field", async () => {
		const json = JSON.stringify({
			$schema: "https://api.ora.ai/studio/v1/schemas/run.json",
			goal: "a",
		});
		const loaded = await loadDocument("run.json", memorySource({ [`${CWD}/run.json`]: json }));
		expect(loaded.body).toEqual({ goal: "a" });
	});

	it("refuses a document whose top level is a list", async () => {
		const loading = loadDocument("run.yaml", memorySource({ [`${CWD}/run.yaml`]: "- goal: a\n" }));
		await expect(loading).rejects.toThrow("not a list");
	});

	it("refuses an empty document", async () => {
		const loading = loadDocument("run.yaml", memorySource({ [`${CWD}/run.yaml`]: "" }));
		await expect(loading).rejects.toThrow("not nothing");
	});

	it("says which file it cannot read, as a usage error", async () => {
		const loading = loadDocument("missing.yaml", memorySource({}));
		await expect(loading).rejects.toBeInstanceOf(RunFileError);
		await expect(loading).rejects.toThrow("Cannot read missing.yaml (ENOENT)");
	});
});
