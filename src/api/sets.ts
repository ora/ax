import type { PlatformCredential } from "../auth/credential.js";
import { cliFetch, type UsageOperation } from "../cli-usage";
import { decodeEventBlock } from "./platform";
import { jsonOrNull, PlatformApiError } from "./platform-error";
import type { RunPreview } from "./run-spec.js";
import type { SetAgents, SetDocument, SetList, SetPreview, SetRequest } from "./set-documents.js";
import type {
	RunTrajectory,
	StandaloneEvidence,
	StandaloneRequest,
	StandaloneRun,
} from "./standalone.js";

// Client for ora's sets API (`/studio/v1`): the backend of a set of journeys. The platform plans,
// runs, grades and counts a set; this client asks and hands the answer over. It holds no state
// and derives nothing: every method returns the JSON the platform served, untouched, which is
// also what `--json` prints (ax invariants 1 and 4).

export type {
	SetAgents,
	SetBreakdown,
	SetCell,
	SetDocument,
	SetGap,
	SetList,
	SetPreview,
	SetRequest,
	SetTally,
	SkippedLevel,
} from "./set-documents.js";

export interface SetsClient {
	agents(): Promise<SetAgents>;
	preview(request: SetRequest): Promise<SetPreview>;
	create(request: SetRequest): Promise<SetDocument>;
	get(id: string): Promise<SetDocument>;
	list(): Promise<SetList>;
	cancel(id: string): Promise<unknown>;
	/**
	 * Follow a set live (`GET /studio/v1/sets/{id}/stream`, server-sent events): `onSet` gets each
	 * document the platform sends, the set's whole state every time. Resolves when the platform ends
	 * the stream (it does once the set is over), rejects when it cannot be opened.
	 */
	follow(id: string, onSet: (set: SetDocument) => void, signal: AbortSignal): Promise<void>;
}

export interface SetsClientOptions {
	/** The platform API base (`platformBase()`). */
	base: string;
	/** What signs every call: the credential the command resolved (auth/resolve-credential.ts). */
	credential: Pick<PlatformCredential, "bearer" | "renew" | "refusal" | "rejected">;
	fetch?: typeof fetch;
	signal?: AbortSignal;
}

const REQUEST_TIMEOUT_MS = 60_000;

/** The scopes a refusal says the credential lacks, joined as a hint names them; undefined when it lists none. */
function missingScopes(body: unknown): string | undefined {
	const missing = (body as { details?: { missing?: unknown } } | null)?.details?.missing;
	if (!Array.isArray(missing)) return undefined;
	if (!missing.length || !missing.every((scope) => typeof scope === "string")) return undefined;
	return missing.join(" + ");
}

/** Only the scope guard's explicit pre-handler denial may select the compatibility route. */
/** Calls newer than the legacy `/ax/v1` URLs (a run's preview) have none: their refusal stands as Studio gave it. */
const WITHOUT_LEGACY_PATH: ReadonlySet<string> = new Set(["/runs/preview"]);

async function deniedScope(response: Response, scope: string): Promise<boolean> {
	if (response.status !== 403) return false;
	const denial = await response
		.clone()
		.json()
		.catch(() => null);
	return (
		typeof denial === "object" &&
		denial !== null &&
		"code" in denial &&
		denial.code === "INSUFFICIENT_SCOPE" &&
		missingScopes(denial) === scope
	);
}

/**
 * The message of an error body: for a refusal that lists missing scopes, the credential's own words
 * for that (a key and a sign-in are fixed differently); else the body's sentence; else the status.
 */
function messageOf(
	status: number,
	body: unknown,
	credential: SetsClientOptions["credential"],
): string {
	const lacking = missingScopes(body);
	if (lacking) return credential.refusal.forbidden(lacking);
	const said = (body ?? {}) as { message?: unknown; error?: unknown };
	const text = [said.message, said.error].find((v) => typeof v === "string" && v.length > 0);
	const sentence = typeof text === "string" ? text : `ora answered HTTP ${status}`;
	const lines = validationLines(body);
	return lines.length > 0 ? `${sentence}: ${lines.join("; ")}` : sentence;
}

/**
 * What a validation refusal lists as wrong (`details.errors.<part>`), in ora's words. Its message
 * alone is "Validation failed", which tells a person nothing about which limit they hit.
 */
function validationLines(body: unknown): string[] {
	const errors = (body as { details?: { errors?: unknown } } | null)?.details?.errors;
	if (errors === null || typeof errors !== "object") return [];
	return Object.values(errors)
		.flat()
		.map(issueLine)
		.filter((line): line is string => typeof line === "string" && line.length > 0);
}

/** One listed problem: ora's sentence, or `{ path, message }` as "path: message" (a request document's field). */
function issueLine(issue: unknown): unknown {
	if (issue === null || typeof issue !== "object") return issue;
	const { path, message } = issue as { path?: unknown; message?: unknown };
	if (typeof message !== "string") return undefined;
	const where = Array.isArray(path) ? path.join(".") : path;
	return typeof where === "string" && where.length > 0 ? `${where}: ${message}` : message;
}

/**
 * A client for one command's calls. The credential hands out the bearer, and a new one, once,
 * when the platform answers 401 (following a set can outlive one bearer). A 401 that survives the
 * renewal is the credential's own to word: a key ora rejects, a sign-in that has ended.
 */
export interface AxClient extends SetsClient {
	createRun(request: StandaloneRequest): Promise<StandaloneRun>;
	/** `POST /studio/v1/runs/preview`: the run checked and resolved, nothing started. */
	previewRun(request: StandaloneRequest): Promise<RunPreview>;
	getRun(runId: string): Promise<StandaloneEvidence>;
	followRun(
		runId: string,
		onSnapshot: (trajectory: RunTrajectory) => void,
		signal: AbortSignal,
	): Promise<void>;
}

export function createSetsClient(options: SetsClientOptions): AxClient {
	const { base, credential } = options;
	const doFetch = options.fetch ?? fetch;

	// An AX-only grant is still admitted at the legacy URL. Only an explicit
	// pre-handler denial is safe to retry: a later failure may follow admission.
	const send = async (
		path: string,
		method: string,
		fetchAt: (url: string, token: string) => Promise<Response>,
	) => {
		const canonical = `${base}/studio/v1${path}`;
		const legacyPath =
			path === "/sets/agents" ? "/agents" : path.replace(/(\/runs\/[^/]+)\/events$/, "$1/stream");
		const scope = method === "GET" ? "runs:read" : "runs:write";
		async function request(url: string) {
			let response = await fetchAt(url, await credential.bearer());
			if (response.status === 401) {
				await response.body?.cancel();
				response = await fetchAt(url, await credential.renew());
			}
			return response;
		}
		const response = await request(canonical);
		if (WITHOUT_LEGACY_PATH.has(path) || !(await deniedScope(response, scope))) return response;
		const fallback = await request(`${base}/ax/v1${legacyPath}`);
		// A caller with neither grant needs the current permission named by Studio.
		if (await deniedScope(fallback, method === "GET" ? "ax.sets:read" : "ax.sets:write")) {
			await fallback.body?.cancel();
			return response;
		}
		await response.body?.cancel();
		return fallback;
	};

	const call = async <T>(
		operation: UsageOperation,
		method: string,
		path: string,
		body?: unknown,
	): Promise<T> => {
		const request = cliFetch(base, operation, doFetch);
		const res = await send(path, method, (url, token) =>
			request(url, {
				method,
				headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
				...(body === undefined ? {} : { body: JSON.stringify(body) }),
				signal: options.signal
					? AbortSignal.any([options.signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)])
					: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
			}),
		);
		const payload = jsonOrNull(await res.text());
		if (res.status === 401) {
			throw credential.rejected(
				"ora did not accept your credential for journeys",
				new PlatformApiError(messageOf(401, payload, credential), { status: 401, payload }),
			);
		}
		if (!res.ok) {
			throw new PlatformApiError(messageOf(res.status, payload, credential), {
				status: res.status,
				payload,
			});
		}
		if (payload === null) throw new Error(`ora returned a non-JSON response (${res.status})`);
		return payload as T;
	};

	const stream = async (
		path: string,
		receive: (event: string, payload: unknown) => void,
		signal: AbortSignal,
	) => {
		const res = await send(path, "GET", (url, token) =>
			doFetch(url, {
				headers: { authorization: `Bearer ${token}`, accept: "text/event-stream" },
				signal,
			}),
		);
		if (!res.ok || res.body === null) {
			const payload = jsonOrNull(await res.text().catch(() => ""));
			throw new PlatformApiError(messageOf(res.status, payload, credential), {
				status: res.status,
				payload,
			});
		}
		const reader = res.body.getReader();
		const decoder = new TextDecoder();
		let pending = "";
		for (;;) {
			const { done, value } = await reader.read();
			if (done) return;
			pending += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");
			let end = pending.indexOf("\n\n");
			while (end >= 0) {
				const block = pending.slice(0, end);
				pending = pending.slice(end + 2);
				const frame = decodeEventBlock(block);
				if (frame) receive(frame.event, jsonOrNull(frame.data));
				end = pending.indexOf("\n\n");
			}
		}
	};

	return {
		createRun: (body) => call("runCreate", "POST", "/runs", body),
		previewRun: (body) => call("runPreview", "POST", "/runs/preview", body),
		getRun: (runId) => call("runView", "GET", `/runs/${encodeURIComponent(runId)}`),
		follow: (id, onSet, signal) =>
			stream(
				`/sets/${encodeURIComponent(id)}/stream`,
				(_event, set) => {
					if (set !== null && typeof set === "object" && "setId" in set) onSet(set as SetDocument);
				},
				signal,
			),
		followRun: (id, onSnapshot, signal) =>
			stream(
				`/runs/${encodeURIComponent(id)}/events`,
				(event, data) => {
					if (
						event === "trajectory" &&
						data !== null &&
						typeof data === "object" &&
						"steps" in data &&
						Array.isArray(data.steps)
					)
						onSnapshot({
							steps: data.steps,
							totalSteps:
								"totalSteps" in data && typeof data.totalSteps === "number"
									? data.totalSteps
									: undefined,
						});
				},
				signal,
			),
		agents: () => call("setAgents", "GET", "/sets/agents"),
		preview: (request) => call("setPreview", "POST", "/sets/preview", request),
		create: (request) => call("setCreate", "POST", "/sets", request),
		get: (id) => call("setView", "GET", `/sets/${encodeURIComponent(id)}`),
		list: () => call("setList", "GET", "/sets"),
		cancel: (id) => call("setCancel", "POST", `/sets/${encodeURIComponent(id)}/cancel`, {}),
	};
}
