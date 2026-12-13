import type { PlanChoice, PlansDocument } from "../api/plans";
import { plain } from "../ui/ansi";

export function money(cents: number): string {
	return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
}

const day = (iso: string) =>
	new Date(iso).toLocaleDateString("en-US", { dateStyle: "medium", timeZone: "UTC" });
const per = (interval: string) => (interval === "year" ? "a year" : "a month");

export function planLine(plan: PlanChoice): string {
	const runs = plan.runsPerMonth === null ? "" : `, ${plan.runsPerMonth} runs a month`;
	return `${plain(plan.name)}: ${money(plan.priceCents)} ${per(plan.interval)}${runs}`;
}

function runsLine(runs: PlansDocument["runs"]): string | null {
	if (!runs) return null;
	const resets = runs.resetsAt ? `, resets on ${day(runs.resetsAt)}` : "";
	return `Runs this period: ${runs.used} of ${runs.limit} used, ${runs.left} left${resets}`;
}

export function renderPlans(doc: PlansDocument): string {
	const lines = [`Your plan: ${doc.current ? plain(doc.current.name) : "none"}`];
	const runs = runsLine(doc.runs);
	if (runs) lines.push(runs);
	lines.push("", doc.plans.length === 0 ? "No plan is on sale right now." : "Plans on sale:");
	const prices = doc.plans.map((plan) => `${money(plan.priceCents)} ${per(plan.interval)}`);
	const allowances = doc.plans.map((plan) =>
		plan.runsPerMonth === null ? "" : `${plan.runsPerMonth} runs a month`,
	);
	const keyWidth = Math.max(0, ...doc.plans.map((plan) => plain(plan.key).length));
	const priceWidth = Math.max(0, ...prices.map((price) => price.length));
	const allowanceWidth = Math.max(0, ...allowances.map((each) => each.length));
	doc.plans.forEach((plan, i) => {
		const mark = plan.current ? "(your plan)" : "";
		const row = `  ${plain(plan.key).padEnd(keyWidth)}   ${prices[i].padEnd(priceWidth)}   ${allowances[i].padEnd(allowanceWidth)}   ${mark}`;
		lines.push(row.trimEnd());
	});
	if (doc.packs.length > 0) {
		lines.push("", "Run packs for your plan:");
		for (const pack of doc.packs) {
			lines.push(
				`  ${plain(pack.name)}: +${pack.runsPerUnit} runs a month for ${money(pack.priceCents)} ${per(pack.interval)} each (you have ${pack.owned})`,
			);
		}
	}
	lines.push("", "An owner or admin of your organization chooses a plan and pays in Studio.");
	return lines.join("\n");
}
