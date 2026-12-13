import type { PlanChoice, PlansDocument } from "../api/plans";
import { workspaceBillingStep } from "../journey-set/usage";
import { axCall, type NextStep, placeholder } from "../report/next-line";
import { plain } from "../ui/ansi";

const runStep = (why: string): NextStep => ({
	call: axCall(["run", placeholder("goal"), "--domain", placeholder("site")]),
	why,
});

export function payStep(doc: PlansDocument, plan?: PlanChoice): NextStep {
	const choose = plan
		? `choose ${plain(plan.name)} there and pay`
		: "an owner or admin chooses a plan there and pays";
	if (!doc.buyUrl) return { ...workspaceBillingStep(), why: `${choose}, then run ax plan` };
	return { call: plain(doc.buyUrl), why: `${choose}, then run ax plan` };
}

export function nextForPlans(doc: PlansDocument): NextStep {
	if (doc.runs && doc.runs.left > 0) return runStep(`${doc.runs.left} runs left this period`);
	return payStep(doc);
}
