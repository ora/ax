import { plain } from "../ui/ansi";
import { isRecord } from "./references/reference";

// A setup as a person reads it back from a preview: one line per part, naming what it holds (names
// only: a secret by its name, never a value). The setup is the request's own shape, served back by the
// platform; a part this module does not know is named by its key.

const words = (value: unknown): string => {
	if (Array.isArray(value)) return value.map((each) => plain(String(each))).join(", ");
	if (isRecord(value)) return Object.keys(value).map(plain).join(", ");
	return plain(String(value));
};

/** How one part of a setup reads (Strategy), keyed by the part's name. */
const DESCRIBE: Readonly<Record<string, (value: unknown) => string>> = {
	secrets: (value) =>
		isRecord(value)
			? Object.entries(value)
					.map(([env, name]) => `${plain(env)} from ${plain(String(name))}`)
					.join(", ")
			: words(value),
	repo: (value) =>
		isRecord(value)
			? [
					`${plain(String(value.url))}${value.ref ? ` at ${plain(String(value.ref))}` : ""}`,
					...(value.path ? [`into ${plain(String(value.path))}`] : []),
				].join(" ")
			: words(value),
	script: (value) =>
		isRecord(value)
			? [
					value.runtime ? plain(String(value.runtime)) : "a script",
					...(value.timeout !== undefined ? [`up to ${plain(String(value.timeout))}s`] : []),
					...(Array.isArray(value.secrets) ? [`with ${words(value.secrets)}`] : []),
				].join(", ")
			: "a script",
	packages: (value) =>
		isRecord(value)
			? Object.entries(value)
					.map(([manager, names]) => `${plain(manager)} ${words(names)}`)
					.join("; ")
			: words(value),
	mcp: (value) =>
		Array.isArray(value)
			? value
					.map((server) =>
						isRecord(server)
							? `${plain(String(server.name))} (${"url" in server ? "remote" : "local"})`
							: words(server),
					)
					.join(", ")
			: words(value),
};

/** One line per part of the setup, in the order it has them; none for a setup that is null or empty. */
export function setupLines(setup: unknown): string[] {
	if (!isRecord(setup)) return [];
	return Object.entries(setup).map(
		([part, value]) =>
			`${plain(part)}: ${(Object.hasOwn(DESCRIBE, part) ? DESCRIBE[part] : words)(value)}`,
	);
}

/**
 * The parts a variant's resolved setup holds differently from the set's, by name: what the variant itself
 * changes, the line beside its label. A preview serves each variant's setup with the set's merged in, so a
 * part the variant shares with the set is not one it changes.
 */
export function changedSetupParts(setup: unknown, shared: unknown): string[] {
	if (!isRecord(setup)) return [];
	const base = isRecord(shared) ? shared : {};
	return Object.keys(setup)
		.filter((part) => JSON.stringify(setup[part]) !== JSON.stringify(base[part]))
		.map(plain);
}
