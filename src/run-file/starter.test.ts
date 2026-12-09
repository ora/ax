import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { starterDocument } from "./starter";

// Studio's rules for where a secret goes, applied to what `ax run init` writes: a starter ora refuses is the
// first thing a new person would see. One variable is never set twice (env and an MCP server), every name a
// setup uses is declared in its secrets, and every declared name is used somewhere in the document.

interface Setup {
	secrets?: Record<string, string>;
	env?: string[];
	mcp?: unknown[];
	script?: { secrets?: string[] } | string;
	repo?: { token?: string };
}

const NAME = /\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g;
const inServers = (setup: Setup): string[] =>
	[...JSON.stringify(setup.mcp ?? []).matchAll(NAME)].map((match) => match[1] ?? "");
const usedBy = (setup: Setup): string[] => [
	...inServers(setup),
	...(setup.env ?? []),
	...(typeof setup.script === "object" ? (setup.script.secrets ?? []) : []),
	...(setup.repo?.token ? [setup.repo.token] : []),
];

/** What Studio refuses in one setup as it runs: a variable set twice, a name it does not declare. */
function runningIssues(setup: Setup): string[] {
	const toAgent = new Set(setup.env ?? []);
	const declared = new Set(Object.keys(setup.secrets ?? {}));
	return [
		...inServers(setup)
			.filter((name) => toAgent.has(name))
			.map((name) => `${name} is set twice`),
		...usedBy(setup)
			.filter((name) => !declared.has(name))
			.map((name) => `${name} is not declared`),
	];
}

const unused = (declaring: Setup[], using: Setup[]): string[] => {
	const used = new Set(using.flatMap(usedBy));
	return declaring
		.flatMap((setup) => Object.keys(setup.secrets ?? {}))
		.filter((name) => !used.has(name));
};

describe("the starter documents", () => {
	it("a run's setup puts every secret where Studio takes it", () => {
		const { setup } = parse(starterDocument("run", "https://api.ora.ai", "run.yaml")) as {
			setup: Setup;
		};
		expect(runningIssues(setup)).toEqual([]);
		expect(unused([setup], [setup])).toEqual([]);
	});

	it("shows a script in comments only: ora refuses one where it does not run setup scripts", () => {
		const document = starterDocument("run", "https://api.ora.ai", "run.yaml");
		expect((parse(document) as { setup: Setup }).setup.script).toBeUndefined();
		expect(document).toContain("  # script:\n");
	});

	it("a set's setups do too, each variant as it runs: the set's setup with its own over it", () => {
		const document = parse(starterDocument("set", "https://api.ora.ai", "set.yaml")) as {
			setup?: Setup;
			variants: { setup?: Setup }[];
		};
		const shared = document.setup ?? {};
		const running = document.variants.map(({ setup = {} }) => ({
			...shared,
			...setup,
			secrets: { ...shared.secrets, ...setup.secrets },
		}));
		expect(running.flatMap(runningIssues)).toEqual([]);
		expect(
			unused([shared, ...document.variants.map((variant) => variant.setup ?? {})], running),
		).toEqual([]);
	});
});
