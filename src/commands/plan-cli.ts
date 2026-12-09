import { parseArgs } from "node:util";
import { defineCommand } from "citty";
import { PLANS_FEATURE, scopeList } from "../auth/platform-features";
import { dispatch, UsageError } from "./dispatch";
import { planBuy, planShow } from "./plan";

export const planUsage = () =>
	[
		"ax plan [--json]               the plans on sale, your plan and its runs left",
		"ax plan buy <plan> [--json]    the plan's price and the Studio page where it is bought",
		"",
		"ax never charges a card. An owner or admin of your organization chooses a plan and pays in",
		"Studio (Settings → Plan & billing); ax prints the link. --json prints ora's answer as served.",
		"",
		`Sign in with ax login, or set ORA_API_KEY to a key with ${scopeList(PLANS_FEATURE)}.`,
		"Exit codes: 0 shown · 2 usage, no credential, a refusal, or a plan to buy in Studio · 3 the API failed.",
	].join("\n");

const output = { json: { type: "boolean" } } as const;

export function executePlan(args: string[]): Promise<number> {
	return dispatch(args, "ax plan --help", async () => {
		const { values, positionals } = parseArgs({ args, allowPositionals: true, options: output });
		const json = Boolean(values.json);
		const [action, name, ...extra] = positionals;
		if (action === undefined) return planShow({ json });
		if (action !== "buy")
			throw new UsageError(`Use ax plan, or ax plan buy <plan>; not "${action}".`);
		if (!name || extra.length > 0)
			throw new UsageError("ax plan buy takes one plan name, as ax plan lists it.");
		return planBuy({ plan: name, json });
	});
}

export const plan = defineCommand({
	meta: {
		name: "plan",
		description:
			"See the plans and where to buy one in Studio; ax never charges a card (exit codes: 0 shown, 2 usage, refused or buy in Studio, 3 API error)",
	},
	async run({ rawArgs }) {
		process.exitCode = await executePlan(rawArgs);
	},
});
