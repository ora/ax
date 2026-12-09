import type { AgentCapabilities, AgentSelection, SetGroups, Setup, Variant } from "./run-spec";

// The documents of ora's sets API (`/studio/v1/sets`), written by hand against the served documents
// (the Studio v1 run-set contract): the request, the preview, the set and its report, the list, the
// agents. Every number in them is the platform's (ax invariants 1 and 18).

/**
 * One check on a goal, as it is typed: a new one (`name` and `instructions`), or a saved one by `name` or by `id`.
 * The platform decides which of the three it is and whether it is allowed.
 */
export type CheckRef = { name: string; instructions: string } | { name: string } | { id: string };

/** A goal as the platform takes it: its text alone, or its text with the checks that judge it. */
export type SetGoalInput = string | { text: string; checks: CheckRef[] };

/** A check a preview lists on a goal: `new` would be saved on launch, `saved` is one the organization already has. */
export interface PreviewCheck {
	id: string | null;
	name: string;
	instructions: string;
	status: "new" | "saved";
}

/** A check the organization has saved: `GET /studio/v1/sets/checks` lists them. */
export interface SavedCheck {
	id: string;
	name: string;
	instructions: string;
}

export interface SavedChecks {
	checks: SavedCheck[];
}

/** One graded run's verdict on each check of its goal, as the platform served it. */
export interface CheckVerdict {
	run: string;
	goal: number;
	level: string;
	agent: string;
	attempt: number;
	checks: {
		id: string;
		name: string;
		passed: boolean;
		reason: string;
		votes: { passed: number; judges: number };
	}[];
}

/** A set as the caller asks for it: the request body of preview and create. */
export interface SetRequest {
	site: string;
	goals: SetGoalInput[];
	agents?: AgentSelection[];
	levels?: boolean;
	brand?: string;
	docs?: string;
	exact?: string;
	repeat?: number;
	version?: 1;
	setup?: Setup;
	variants?: Variant[];
}

export interface SkippedLevel {
	level: string;
	/** The goal the level leaves out, by number; null when the whole level is left out. */
	goal: number | null;
	note: string;
}

/** A variant as the preview serves it: keyed like its row in `levels`, with the setup it would run. */
export interface PreviewVariant {
	key: string;
	label: string;
	baseline: boolean;
	/** The agents this variant runs. */
	agents: string[];
	/** The variant's resolved setup, the set's own merged in (secrets by name); null when none. */
	setup: unknown;
}

/** `POST /studio/v1/sets/preview`: what the set is and what it would start. Nothing is created. */
export interface SetPreview {
	site: string;
	brand: string | null;
	goals: {
		index: number;
		text: string;
		levels: string[];
		/** Absent on a platform that predates goal checks. */
		checks?: PreviewCheck[];
	}[];
	/** What `levels` lists: levels of help, or (for "variants") the variants, keyed by name. Absent before variants. */
	groups?: SetGroups;
	levels: { key: string; label: string; prompt: string | null }[];
	/** The variants, keyed like their rows, or null; absent on a platform that predates them. */
	variants?: PreviewVariant[] | null;
	/** The set's shared setup as the request named it, or null; absent on a platform that predates it. */
	setup?: unknown;
	skippedLevels: SkippedLevel[];
	agents: { id: string; chosen: "named" | "default" }[];
	repeat: number;
	runs: { total: number; limit: number; left: number | null; fits: boolean };
}

export interface SetCell {
	goal: number;
	level: string;
	agent: string;
	runs: number;
	graded: number;
	passed: number | null;
	/** The platform's rate, shown from 5 graded runs; null below that. */
	rate: number | null;
	excluded: number;
	inFlight: number;
	blocked: number | null;
	neverVisited: number | null;
}

export interface SetGap {
	from: string;
	to: string;
	direction: "better" | "worse";
	layer: "discovery" | "access_usability" | null;
	earlySignal: boolean;
	line: string;
}

/** A count over graded runs, as the platform made it: how many met the goal, of how many graded. */
export interface SetTally {
	graded: number;
	passed: number | null;
}

/** A complete set read closely, as the platform served it (every number is the platform's). */
export interface SetBreakdown {
	/** Each level over every goal and agent, in the set's order. */
	levels: ({ key: string } & SetTally)[];
	/** Each agent over the whole set. */
	agents: ({ agent: string } & SetTally)[];
	/** The graded runs that did not pass, and why. `blocked` is null where the platform does not read it. */
	notPassed: {
		runs: number;
		neverVisited: number;
		visited: number;
		blocked: number | null;
		unclear: number;
	};
	passedWithoutVisiting: number;
	/**
	 * The last run of the same set: per level, that run's own count, and this set's change from it in percentage
	 * points where the platform states one (it pairs runs goal by goal, on two goals or more). null when there is none.
	 */
	previous: {
		setId: string;
		createdAt: string;
		levels: ({
			key: string;
			change: { points: number; interval: [number, number]; goals: number } | null;
		} & SetTally)[];
	} | null;
}

/** `GET /studio/v1/sets/{id}` and the answer of create: the set and its report as it stands. */
export interface SetDocument {
	setId: string;
	site: string;
	brand: string | null;
	createdAt: string;
	state: "preparing" | "running" | "grading" | "complete" | "stopped" | "failed";
	complete: boolean;
	error: string | null;
	goals: {
		index: number;
		text: string;
		levels: string[];
		/** Absent on a platform that predates goal checks. */
		checks?: SavedCheck[];
	}[];
	/** What `levels` lists: levels of help, or (for "variants") the variants, keyed by name. Absent before variants. */
	groups?: SetGroups;
	levels: { key: string; label: string }[];
	skippedLevels: SkippedLevel[];
	agents: string[];
	repeat: number;
	runs: { planned: number; started: number; notStarted: number };
	cells: SetCell[];
	gaps: SetGap[];
	notes: string[];
	next: { command: "view" | "audit"; line: string };
	/** Each graded run's verdict on its goal's checks; absent on a platform that predates goal checks. */
	checkVerdicts?: CheckVerdict[];
	/** A complete set read closely; null until the set is complete, absent on a platform that predates it. */
	breakdown?: SetBreakdown | null;
	/** Where a person opens the set on ora; absent on a platform that predates it. */
	links?: { set: string | null };
}

export interface SetList {
	sets: {
		setId: string;
		site: string;
		createdAt: string;
		state: string;
		goals: number;
		plannedRuns: number;
	}[];
}

export interface SetAgents {
	agents: {
		id: string;
		harness: string;
		model: string;
		default: boolean;
	}[];
	/** What each listed harness's agents can be set up with, once per harness; absent on a platform that predates it. */
	harnesses?: { harness: string; capabilities: AgentCapabilities }[];
}
