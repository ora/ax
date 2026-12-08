import type { PlatformCredential } from "../auth/credential.js";

// How a refusal from Studio's v1 API reads, for every client of it (sets and runs, secrets): the
// scopes a credential lacks in that credential's own words, else the body's sentence and what a
// validation refusal lists, else the status. The body itself is never changed; this only words it.

/** The scopes a refusal says the credential lacks, joined as a hint names them; undefined when it lists none. */
export function missingScopes(body: unknown): string | undefined {
	const missing = (body as { details?: { missing?: unknown } } | null)?.details?.missing;
	if (!Array.isArray(missing)) return undefined;
	if (!missing.length || !missing.every((scope) => typeof scope === "string")) return undefined;
	return missing.join(" + ");
}

/**
 * The message of an error body: for a refusal that lists missing scopes, the credential's own words
 * for that (a key and a sign-in are fixed differently); else the body's sentence; else the status.
 */
export function refusalMessage(
	status: number,
	body: unknown,
	credential: Pick<PlatformCredential, "refusal">,
): string {
	const lacking = missingScopes(body);
	if (lacking) return credential.refusal.forbidden(lacking);
	const said = (body ?? {}) as { message?: unknown; error?: unknown };
	const text = [said.message, said.error].find((v) => typeof v === "string" && v.length > 0);
	const sentence = typeof text === "string" ? text : `ora answered HTTP ${status}`;
	const lines = validationLines(body);
	return lines.length > 0 ? `${sentence}: ${lines.join("; ")}` : sentence;
}

/**
 * What a validation refusal lists as wrong (`details.errors.<part>`), in ora's words. Its message
 * alone is "Validation failed", which tells a person nothing about which limit they hit.
 */
function validationLines(body: unknown): string[] {
	const errors = (body as { details?: { errors?: unknown } } | null)?.details?.errors;
	if (errors === null || typeof errors !== "object") return [];
	return Object.values(errors)
		.flat()
		.map(issueLine)
		.filter((line): line is string => typeof line === "string" && line.length > 0);
}

/** One listed problem: ora's sentence, or `{ path, message }` as "path: message" (a request document's field). */
function issueLine(issue: unknown): unknown {
	if (issue === null || typeof issue !== "object") return issue;
	const { path, message } = issue as { path?: unknown; message?: unknown };
	if (typeof message !== "string") return undefined;
	const where = Array.isArray(path) ? path.join(".") : path;
	return typeof where === "string" && where.length > 0 ? `${where}: ${message}` : message;
}
