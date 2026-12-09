import { UsageError } from "../commands/dispatch";

/**
 * A request document ax cannot send: it cannot be read or parsed, it is the other command's shape, or a
 * local reference in it cannot be resolved. The caller's to fix, so it reads (and exits) as a usage error.
 */
export class RunFileError extends UsageError {
	override name = "RunFileError";
}
