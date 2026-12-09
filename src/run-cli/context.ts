import { platformBase } from "../api/platform-origins";

// What every `run` subcommand is handed: the platform origin a schema is served from (it needs no credential).

export interface RunCliContext {
	/** The platform origin a schema is served from. */
	origin(): string;
}

export function runCliContext(): RunCliContext {
	return { origin: () => platformBase() };
}
