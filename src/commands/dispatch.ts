import { reportError } from "../report/json-error";
import { EXIT } from "./exit-codes";

export async function dispatch(args: string[], help: string, invoke: () => Promise<number>) {
	try {
		return await invoke();
	} catch (error) {
		if (
			!(
				error instanceof TypeError &&
				"code" in error &&
				String(error.code).startsWith("ERR_PARSE_ARGS_")
			) &&
			!(error instanceof UsageError)
		)
			throw error;
		reportError(
			{ code: "INVALID_ARGUMENT", message: error.message, next: { call: help } },
			{ json: args.includes("--json") },
		);
		return EXIT.USAGE;
	}
}

export class UsageError extends Error {}
