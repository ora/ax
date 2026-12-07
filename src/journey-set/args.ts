import type { SetRequest } from "../api/sets";

// What a person typed, as the request the platform takes. Nothing is decided here that the
// platform decides: which levels run, which agent a bare harness means, how many runs a set
// starts and whether it fits are all in the preview's answer. This module only refuses what
// cannot be a request at all (no site, a repeat that is not a number).

export interface SetFlags {
	domain?: string;
	agents?: string;
	agent?: string;
	levels: boolean;
	brand?: string;
	docs?: string;
	exact?: string;
	repeat?: string;
}

export type SetRequestResult = { request: SetRequest } | { problem: string };
export type SetFieldsResult = { fields: Partial<SetRequest> } | { problem: string };

/** A whole number of 1 or more, or undefined when the text is not one. */
export function wholeNumber(text: string): number | undefined {
	return /^[1-9]\d*$/.test(text.trim()) ? Number(text.trim()) : undefined;
}

/**
 * The request fields the flags given name, and only those: what a set request is built from, and what
 * overrides the same-named fields of a request document (`-f`).
 */
export function setFieldsOf(flags: SetFlags): SetFieldsResult {
	if (flags.agent !== undefined && flags.agents !== undefined)
		return { problem: "Choose one of --agent and --agents." };
	if (flags.agent !== undefined && (!flags.agent.trim() || flags.agent.includes(",")))
		return { problem: "--agent takes one agent as harness or harness/model." };
	const selection = flags.agent ?? flags.agents;
	const agents = selection
		?.split(",")
		.map((name) => name.trim())
		.filter(Boolean);
	if (agents?.length === 0)
		return { problem: "--agents takes agents as harness or harness/model, comma separated" };
	let repeat: number | undefined;
	if (flags.repeat !== undefined) {
		repeat = wholeNumber(flags.repeat);
		if (repeat === undefined)
			return { problem: `--repeat takes a whole number of 1 or more, not "${flags.repeat}"` };
	}
	const site = flags.domain?.trim();
	return {
		fields: {
			...(site ? { site } : {}),
			...(agents ? { agents } : {}),
			...(flags.levels ? { levels: true } : {}),
			...(flags.brand?.trim() ? { brand: flags.brand.trim() } : {}),
			...(flags.docs?.trim() ? { docs: flags.docs.trim() } : {}),
			...(flags.exact?.trim() ? { exact: flags.exact.trim() } : {}),
			...(repeat !== undefined ? { repeat } : {}),
		},
	};
}

export function setRequestOf(goals: readonly string[], flags: SetFlags): SetRequestResult {
	const site = flags.domain?.trim();
	if (!site) return { problem: "A set of journeys needs --domain: the site the agents work on" };
	if (goals.length === 0)
		return { problem: "A set of journeys needs at least one goal, in quotes" };
	const built = setFieldsOf(flags);
	if ("problem" in built) return built;
	// The same site again from the fields: spreading them after keeps site and goals first.
	return { request: { site, goals: [...goals], ...built.fields } };
}
