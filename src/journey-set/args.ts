import type { CheckRef, SetGoalInput, SetRequest } from "../api/sets";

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
	/** Each `--check` as typed: `<goal number>:<name>=<instructions>`, `<goal number>:<name>` or `<goal number>:<id>`. */
	check?: readonly string[];
}

export type SetRequestResult = { request: SetRequest } | { problem: string };
export type SetFieldsResult = { fields: Partial<SetRequest> } | { problem: string };

/** A whole number of 1 or more, or undefined when the text is not one. */
export function wholeNumber(text: string): number | undefined {
	return /^[1-9]\d*$/.test(text.trim()) ? Number(text.trim()) : undefined;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CHECK_SHAPE =
	'--check takes "<goal number>:<name>=<instructions>" for a new check, or "<goal number>:<name>" or "<goal number>:<id>" for a saved one';

/**
 * One `--check` as the goal it is for (1-based) and the check it names, or why it is not one. Whether the check
 * exists, is allowed or collides with another is the platform's to say; this only reads the three shapes.
 */
function checkOf(
	spec: string,
	goalCount: number,
): { goal: number; check: CheckRef } | { problem: string } {
	const colon = spec.indexOf(":");
	if (colon < 0) return { problem: `--check "${spec}" has no goal number. ${CHECK_SHAPE}` };
	const goal = wholeNumber(spec.slice(0, colon));
	if (goal === undefined || goal > goalCount)
		return {
			problem: `--check "${spec}" names goal "${spec.slice(0, colon).trim()}", but the goals are numbered 1 to ${goalCount}`,
		};
	const rest = spec.slice(colon + 1).trim();
	const equals = rest.indexOf("=");
	if (equals >= 0) {
		const name = rest.slice(0, equals).trim();
		const instructions = rest.slice(equals + 1).trim();
		if (!name) return { problem: `--check "${spec}" has an empty name. ${CHECK_SHAPE}` };
		if (!instructions)
			return { problem: `--check "${spec}" has empty instructions. ${CHECK_SHAPE}` };
		return { goal, check: { name, instructions } };
	}
	if (!rest) return { problem: `--check "${spec}" names no check. ${CHECK_SHAPE}` };
	return { goal, check: UUID.test(rest) ? { id: rest } : { name: rest } };
}

/**
 * The goals with each `--check` added to the goal it names, typed goals or a request document's alike. A goal
 * that gets no check stays as it was (a typed goal, the plain string it was typed as); a goal that already
 * carries checks keeps them, and the flags' come after.
 */
export function goalsWithChecks(
	goals: readonly SetGoalInput[],
	specs: readonly string[],
): { goals: SetGoalInput[] } | { problem: string } {
	const added: CheckRef[][] = goals.map(() => []);
	for (const spec of specs) {
		const parsed = checkOf(spec, goals.length);
		if ("problem" in parsed) return parsed;
		added[parsed.goal - 1].push(parsed.check);
	}
	return {
		goals: goals.map((goal, i) => {
			if (added[i].length === 0) return goal;
			if (typeof goal === "string") return { text: goal, checks: added[i] };
			return { ...goal, checks: [...(goal.checks ?? []), ...added[i]] };
		}),
	};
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
	const withChecks = goalsWithChecks(goals, flags.check ?? []);
	if ("problem" in withChecks) return withChecks;
	// The same site again from the fields: spreading them after keeps site and goals first.
	return { request: { site, goals: withChecks.goals, ...built.fields } };
}
