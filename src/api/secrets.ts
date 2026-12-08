import type { PlatformCredential } from "../auth/credential.js";
import { jsonOrNull, PlatformApiError } from "./platform-error";
import { refusalMessage } from "./platform-refusal";

// Client for the organization's named secrets on Studio's v1 API (`/studio/v1/secrets`). A secret
// is a name and an encrypted value; the platform stores the value and never serves it back, so
// nothing here reads one. Every method returns the JSON the platform served, untouched, which is
// also what `--json` prints (ax invariants 1 and 4).

/**
 * One secret as the list serves it. A Viewer reads the name only: the id is what a binding or a
 * delete names, and a Viewer does neither.
 */
export interface SecretEntry {
	id?: string;
	organizationId?: string;
	name: string;
	createdBy?: string | null;
	createdAt?: string;
	updatedAt?: string;
}

/** `GET /studio/v1/secrets`. */
export interface SecretList {
	secrets: SecretEntry[];
}

/** `POST /studio/v1/secrets` (201): the new secret's metadata, never its value. */
export interface SecretCreated {
	secret: SecretEntry & { id: string };
}

export interface SecretsClient {
	list(): Promise<SecretList>;
	/** The value goes in the request body only: never a URL, a header or a log line. */
	create(input: { name: string; value: string }): Promise<SecretCreated>;
	/** `DELETE /studio/v1/secrets/{id}`: 204, no body. */
	remove(id: string): Promise<void>;
}

export interface SecretsClientOptions {
	/** The platform API base (`platformBase()`). */
	base: string;
	/** What signs every call: the credential the command resolved (auth/resolve-credential.ts). */
	credential: Pick<PlatformCredential, "bearer" | "renew" | "refusal" | "rejected">;
	fetch?: typeof fetch;
}

const REQUEST_TIMEOUT_MS = 60_000;

/**
 * The credential hands out the bearer, and a new one, once, when the platform answers 401. A 401
 * that survives the renewal is the credential's own to word: a key ora rejects, a sign-in that has
 * ended.
 */
export function createSecretsClient(options: SecretsClientOptions): SecretsClient {
	const { base, credential } = options;
	const doFetch = options.fetch ?? fetch;

	const send = async (method: string, path: string, body?: unknown): Promise<Response> => {
		const at = (token: string) =>
			doFetch(`${base}/studio/v1${path}`, {
				method,
				headers: {
					authorization: `Bearer ${token}`,
					...(body === undefined ? {} : { "content-type": "application/json" }),
				},
				...(body === undefined ? {} : { body: JSON.stringify(body) }),
				signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
			});
		let response = await at(await credential.bearer());
		if (response.status === 401) {
			await response.body?.cancel();
			response = await at(await credential.renew());
		}
		return response;
	};

	/** The served body, or the refusal as a PlatformApiError carrying it (what `--json` prints). */
	const answer = async (response: Response, expectBody: boolean): Promise<unknown> => {
		const payload = jsonOrNull(await response.text());
		if (response.status === 401) {
			throw credential.rejected(
				"ora did not accept your credential for secrets",
				new PlatformApiError(refusalMessage(401, payload, credential), { status: 401, payload }),
			);
		}
		if (!response.ok) {
			throw new PlatformApiError(refusalMessage(response.status, payload, credential), {
				status: response.status,
				payload,
			});
		}
		if (expectBody && payload === null)
			throw new Error(`ora returned a non-JSON response (${response.status})`);
		return payload;
	};

	return {
		list: async () => (await answer(await send("GET", "/secrets"), true)) as SecretList,
		create: async ({ name, value }) =>
			(await answer(await send("POST", "/secrets", { name, value }), true)) as SecretCreated,
		remove: async (id) => {
			await answer(await send("DELETE", `/secrets/${encodeURIComponent(id)}`), false);
		},
	};
}
