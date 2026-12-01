import { NetworkFailureError } from "../api/network-failure";
import { decodeEventBlock } from "../api/platform";
import { jsonOrNull, PlatformApiError } from "../api/platform-error";
import type { PlatformCredential } from "../auth/credential";
import { FRONT_SITES_FEATURE } from "../auth/platform-features";
import type { FrontRequest } from "./operation";

const DEADLINE_MS = 60_000;

export function frontClient(
	base: string,
	credential: PlatformCredential,
	scope: string,
	fetchFn = fetch,
) {
	return async (request: FrontRequest, stream = false) => {
		const url = new URL(request.path, base);
		if (
			url.origin !== new URL(base).origin ||
			url.username ||
			url.password ||
			!url.pathname.startsWith("/studio/v1/front/")
		)
			throw new Error("The API returned a stream URL outside the configured Front API");
		const send = async (token: string) => {
			try {
				return await fetchFn(url.href, {
					method: request.method,
					headers: {
						...request.headers,
						authorization: `Bearer ${token}`,
						accept: stream ? "text/event-stream" : "application/json",
						...(request.body === undefined ? {} : { "content-type": "application/json" }),
					},
					body: request.body,
					redirect: "error",
					signal: stream ? undefined : AbortSignal.timeout(DEADLINE_MS),
				});
			} catch (error) {
				throw new NetworkFailureError(url.href, error, DEADLINE_MS);
			}
		};
		let response = await send(await credential.bearer());
		if (response.status === 401) {
			await response.body?.cancel();
			response = await send(await credential.renew());
		}
		if (!response.ok) {
			const payload = jsonOrNull(await response.text());
			const problem = payload as {
				code?: string;
				detail?: string;
				error?: string;
				title?: string;
				missing?: unknown;
			} | null;
			let message =
				problem?.detail ??
				problem?.error ??
				problem?.title ??
				`Front API returned HTTP ${response.status}`;
			if (response.status === 403 && problem?.code === "INSUFFICIENT_SCOPE") {
				const missing = Array.isArray(problem.missing)
					? problem.missing.filter((s): s is string => typeof s === "string")
					: [];
				const required = missing.length ? missing : [scope];
				const scopes = required.join(" + ");
				const hint =
					FRONT_SITES_FEATURE.scopes.includes(scope) &&
					required.every((s) => FRONT_SITES_FEATURE.scopes.includes(s))
						? credential.refusal.forbidden(scopes)
						: `Set ORA_API_KEY to a platform key with ${scopes}.`;
				message += ` ${hint}`;
			}
			const error = new PlatformApiError(message, { status: response.status, payload });
			if (response.status === 401)
				throw credential.rejected("Front API refused the credential", error);
			throw error;
		}
		return response;
	};
}

/** Read complete SSE frames across arbitrary byte boundaries, including split CRLF and UTF-8. */
export async function* frontEvents(response: Response) {
	if (!response.body || !response.headers.get("content-type")?.includes("text/event-stream"))
		throw new Error("The Front API did not return an event stream");
	const decoder = new TextDecoder();
	let buffer = "";
	for await (const chunk of response.body) {
		buffer += decoder.decode(chunk, { stream: true });
		let boundary = /\r?\n\r?\n/.exec(buffer);
		while (boundary) {
			const frame = decodeEventBlock(buffer.slice(0, boundary.index).replaceAll("\r\n", "\n"));
			buffer = buffer.slice(boundary.index + boundary[0].length);
			if (frame) yield frame;
			boundary = /\r?\n\r?\n/.exec(buffer);
		}
	}
}
