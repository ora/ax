import { createPlansClient, type PlansAnswer, type PlansClient } from "../api/plans";
import { platformBase } from "../api/platform-origins";
import { PLANS_FEATURE } from "../auth/platform-features";
import { type PlatformCredentials, platformCredentials } from "../auth/resolve-credential";
import { nextForPlans, payStep } from "../plan/next-steps";
import { planLine, renderPlans } from "../plan/render";
import { reportError } from "../report/json-error";
import { axCall, printNext } from "../report/next-line";
import { plain } from "../ui/ansi";
import { EXIT } from "./exit-codes";
import { failedCall } from "./journey-set";

export interface PlanSeams {
	credentials?: PlatformCredentials;
	fetch?: typeof fetch;
}

function clientOf(seams: PlanSeams): PlansClient {
	const base = platformBase();
	const credential = (seams.credentials ?? platformCredentials()).chain.resolve(
		base,
		PLANS_FEATURE,
	);
	return createPlansClient({ base, credential, fetch: seams.fetch });
}

const printServed = (answer: PlansAnswer) =>
	process.stdout.write(`${JSON.stringify(answer, null, 2)}\n`);

export async function planShow(input: { json: boolean } & PlanSeams): Promise<number> {
	const { json } = input;
	try {
		const answer = await clientOf(input).plans();
		if (json) printServed(answer);
		else console.log(renderPlans(answer.data));
		printNext(nextForPlans(answer.data), { stderr: json });
		return EXIT.OK;
	} catch (error) {
		return failedCall(error, json, { call: "ax plan", why: "once that is fixed" });
	}
}

export async function planBuy(input: { plan: string; json: boolean } & PlanSeams): Promise<number> {
	const { json } = input;
	try {
		const answer = await clientOf(input).plans();
		const doc = answer.data;
		const plan = doc.plans.find((each) => each.key.toLowerCase() === input.plan.toLowerCase());
		if (!plan) {
			reportError(
				{
					code: "PLAN_NOT_FOUND",
					message: `No plan named "${plain(input.plan)}" is on sale.`,
					next: { call: "ax plan", why: "the plans on sale" },
				},
				{ json, served: answer },
			);
			return EXIT.USAGE;
		}
		if (plan.current) {
			console.error(`You already have ${plain(plan.name)}.`);
			if (json) printServed(answer);
			printNext({ call: "ax plan", why: "your plan and runs left" }, { stderr: true });
			return EXIT.OK;
		}
		reportError(
			{
				code: "BUY_IN_STUDIO",
				message: `${planLine(plan)}.\nax doesn't buy plans. An owner or admin of your organization pays in Studio.`,
				next: payStep(doc, plan),
			},
			{ json, served: answer },
		);
		return EXIT.USAGE;
	} catch (error) {
		return failedCall(error, json, {
			call: axCall(["plan", "buy", input.plan]),
			why: "once that is fixed",
		});
	}
}
