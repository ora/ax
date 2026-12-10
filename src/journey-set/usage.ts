import { PlatformApiError } from "../api/platform-error";
import { platformBase } from "../api/platform-origins";
import type { NextStep } from "../report/next-line";

export function isRunLimitError(error: unknown): error is PlatformApiError {
	return error instanceof PlatformApiError && error.status === 402;
}

export function workspaceBillingStep(): NextStep {
	const api = URL.parse(platformBase());
	if (!api?.hostname.startsWith("api.") || !["https:", "http:"].includes(api.protocol)) {
		return { call: "Open Settings → Plan & billing in your workspace on Ora's front" };
	}
	const link = new URL("/d", api.origin);
	link.hostname = api.hostname.replace(/^api\./, "app.");
	link.searchParams.set("to", "/[org]/settings?tab=billing&view=plans");
	return { call: link.href, why: "the plans, in Studio" };
}

export function buyRunsStep(): NextStep {
	return { call: "ax plan", why: "the plans, and where to buy more runs" };
}
