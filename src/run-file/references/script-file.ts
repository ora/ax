import { homedir } from "node:os";
import { extname, resolve } from "node:path";
import type { ScriptSetup } from "../../api/run-spec";
import { RunFileError } from "../run-file-error";
import { isRecord, type SetupReference } from "./reference";

// `setup.script: { file: ./setup.sh, ... }`: the script read from beside the document and sent as
// `run`, its runtime named by its extension when the document does not name one.

type Runtime = NonNullable<ScriptSetup["runtime"]>;

const RUNTIME_BY_EXTENSION: Readonly<Record<string, Runtime>> = {
	".sh": "bash",
	".bash": "bash",
	".js": "javascript",
	".mjs": "javascript",
	".cjs": "javascript",
	".py": "python",
};

/** The runtime a script file's extension names; bash for any other. */
export const runtimeOf = (file: string): Runtime =>
	RUNTIME_BY_EXTENSION[extname(file).toLowerCase()] ?? "bash";

/** A path as the document wrote it, from the document's directory (`~/` is the home directory). */
const localPath = (baseDir: string, path: string): string =>
	path.startsWith("~/") ? resolve(homedir(), path.slice(2)) : resolve(baseDir, path);

export const scriptFile: SetupReference = {
	async resolve(setup, context) {
		const script = setup.script;
		if (!isRecord(script) || !("file" in script)) return setup;
		const where = `${context.where}.script`;
		if ("run" in script)
			throw new RunFileError(
				`${where} has both file and run. Give one: the file, or the script itself.`,
			);
		const { file, ...rest } = script;
		if (typeof file !== "string" || !file.trim())
			throw new RunFileError(`${where}.file takes the script's path, relative to the document.`);
		let run: string;
		try {
			run = await context.readFile(localPath(context.baseDir, file));
		} catch (error) {
			const code = (error as { code?: unknown }).code;
			throw new RunFileError(
				`${where}.file: cannot read ${file}${typeof code === "string" ? ` (${code})` : ""}.`,
			);
		}
		return { ...setup, script: { run, runtime: rest.runtime ?? runtimeOf(file), ...rest } };
	},
};
