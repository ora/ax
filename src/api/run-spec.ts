// What a run or a set is asked to run WITH: the agent's parameters and the setup prepared before it
// starts. Written by hand against the Studio v1 request documents (the JSON Schemas served at
// `/studio/v1/schemas/run.json` and `set.json`); the platform validates every field, so these types
// only describe the shape ax sends and reads back. Names only, never a value: a secret is referred
// to by the name it has in the organization, and an environment variable by its name.

/** An environment variable name, e.g. `LINEAR_API_KEY`. */
export type EnvName = string;

/** Agent parameters. Which ones an agent takes is in its harness's `capabilities.params` (`GET /studio/v1/sets/agents`). */
export interface RunParams {
	temperature?: number;
	maxOutputTokens?: number;
	reasoningEffort?: "low" | "medium" | "high";
	thinkingBudgetTokens?: number;
	codeMode?: boolean;
	toolSearch?: boolean;
	toolListChanges?: boolean;
	location?: string;
	language?: string;
}

export interface RepoSetup {
	/** An https URL. */
	url: string;
	/** A branch, a tag or a commit. ax pins a branch or tag to its commit when git can read the repository. */
	ref: string;
	path?: string;
	subpath?: string;
	/** The environment variable whose secret reads the repository. */
	token?: EnvName;
}

export interface ScriptSetup {
	run: string;
	runtime?: "bash" | "javascript" | "python";
	/** Seconds, 10 to 900. */
	timeout?: number;
	secrets?: EnvName[];
	outputs?: string[];
}

export type McpServer =
	| {
			name: string;
			url: string;
			transport?: "http" | "sse";
			/** A header value may use `${ENV_NAME}`. */
			headers?: Record<string, string>;
	  }
	| { name: string; package: string; bin?: string; args?: string[]; env?: Record<EnvName, string> };

/** The setup prepared before the agent starts, as the request carries it. */
export interface Setup {
	/** Environment variable name → the NAME of a secret in the organization (never a value). */
	secrets?: Record<EnvName, string>;
	repo?: RepoSetup;
	script?: string | ScriptSetup;
	packages?: { npm?: string[]; pip?: string[] };
	mcp?: McpServer[];
	/** One of the organization's Studio skills by its slug, or `builtin:<id>`. */
	skills?: string[];
	/** Secrets exposed to the agent itself, by environment variable name. */
	env?: EnvName[];
}

/** One agent of a set: `harness` or `harness/model`, alone or with its parameters. */
export type AgentSelection = string | { agent: string; params?: RunParams };

/** One of the 2 to 4 setups a set compares: every goal runs with every agent under each variant. */
export interface Variant {
	name: string;
	label?: string;
	baseline?: boolean;
	agents?: AgentSelection[];
	setup?: Setup;
}

/** `POST /studio/v1/runs/preview`: what the run would be. Nothing is started. */
export interface RunPreview {
	goal: string;
	site: string | null;
	agent: { id: string; harness: string; model: string | null; params: RunParams | null };
	setup: unknown;
	notes: string[];
}

/** What a harness's agents can be set up with (`GET /studio/v1/sets/agents`, once per harness). */
export interface AgentCapabilities {
	params: string[];
	mcp: "local_and_remote" | "remote" | "none";
	repo: boolean;
	script: string[];
	packages: string[];
	skills: boolean;
}

/** How a set's rows are grouped: by levels of help, or by the variants it compares. */
export type SetGroups = "levels" | "variants";
