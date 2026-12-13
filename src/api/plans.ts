import type { PlatformCredential } from "../auth/credential";
import { cliFetch } from "../cli-usage";
import { jsonOrNull, PlatformApiError } from "./platform-error";
import { refusalMessage } from "./platform-refusal";

export interface PlanChoice {
	key: string;
	name: string;
	priceCents: number;
	interval: string;
	runsPerMonth: number | null;
	current: boolean;
}

export interface PackChoice {
	key: string;
	name: string;
	runsPerUnit: number;
	priceCents: number;
	interval: string;
	owned: number;
}

export interface PlansDocument {
	current: { key: string; name: string } | null;
	runs: { used: number; limit: number; left: number; resetsAt: string | null } | null;
	plans: PlanChoice[];
	packs: PackChoice[];
	buyUrl: string | null;
}

export interface PlansAnswer {
	success: boolean;
	data: PlansDocument;
}

export interface PlansClient {
	plans(): Promise<PlansAnswer>;
}

export interface PlansClientOptions {
	base: string;
	credential: Pick<PlatformCredential, "bearer" | "renew" | "refusal" | "rejected">;
	fetch?: typeof fetch;
}

const REQUEST_TIMEOUT_MS = 60_000;

export function createPlansClient(options: PlansClientOptions): PlansClient {
	const { base, credential } = options;
	return {
		async plans() {
			const doFetch = cliFetch(base, "plans", options.fetch ?? fetch);
			const at = (token: string) =>
				doFetch(`${base}/studio/v1/plans`, {
					headers: { authorization: `Bearer ${token}` },
					signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
				});
			let response = await at(await credential.bearer());
			if (response.status === 401) {
				await response.body?.cancel();
				response = await at(await credential.renew());
			}
			const payload = jsonOrNull(await response.text());
			if (response.status === 401) {
				throw credential.rejected(
					"ora did not accept your credential for plans",
					new PlatformApiError(refusalMessage(401, payload, credential), { status: 401, payload }),
				);
			}
			if (!response.ok) {
				throw new PlatformApiError(refusalMessage(response.status, payload, credential), {
					status: response.status,
					payload,
				});
			}
			if (payload === null)
				throw new Error(`ora returned a non-JSON response (${response.status})`);
			return payload as PlansAnswer;
		},
	};
}
