import { describe, expect, it, vi } from "vitest";
import type { PlatformCredential } from "../auth/credential";
import { PlatformApiError } from "./platform-error";
import { createSecretsClient } from "./secrets";

// The secrets client over a mocked fetch and a stand-in credential: which requests it makes, that
// it returns the served JSON untouched, that a value travels in the request body and nowhere else,
// how it renews a bearer once, and how it reads a refusal.
const BASE = "https://api.ora.ai";
const META = {
	id: "8f0b1c4e-2a8f-4f37-9a43-6f1d2f3c4b5a",
	organizationId: "org-1",
	name: "linear-api-key",
	createdBy: "user-1",
	createdAt: "2026-12-01T09:30:00.000Z",
	updatedAt: "2026-12-01T09:30:00.000Z",
};

function clientOver(answers: { status: number; body?: unknown }[]) {
	const requests: { method: string; url: string; headers: Headers; body?: string }[] = [];
	const fetchMock = vi.fn(async (url: string | URL, init?: RequestInit) => {
		requests.push({
			method: init?.method ?? "GET",
			url: String(url),
			headers: new Headers(init?.headers),
			body: init?.body as string | undefined,
		});
		const answer = answers.shift() ?? { status: 500 };
		return new Response(answer.body === undefined ? null : JSON.stringify(answer.body), {
			status: answer.status,
		});
	});
	let issued = 1;
	const credential: PlatformCredential = {
		kind: "api_key",
		label: "a test credential",
		refusal: {
			unauthorized: "ora no longer accepts this credential.",
			forbidden: (scopes) => `This credential lacks ${scopes}.`,
		},
		bearer: async () => `bearer-${issued}`,
		renew: async () => `bearer-${++issued}`,
		readIdentity: async () => {
			throw new Error("not asked");
		},
		rejected: (context, cause) => new Error(`${context}: rejected`, { cause }),
	};
	const client = createSecretsClient({
		base: BASE,
		credential,
		fetch: fetchMock as unknown as typeof fetch,
	});
	return { client, requests };
}

describe("createSecretsClient", () => {
	it("lists, creates and deletes at the secrets door with the credential's bearer, returning what was served", async () => {
		const list = { secrets: [META] };
		const { client, requests } = clientOver([
			{ status: 200, body: list },
			{ status: 201, body: { secret: META } },
			{ status: 204 },
		]);
		expect(await client.list()).toEqual(list);
		expect(await client.create({ name: "linear-api-key", value: "lin_api_123" })).toEqual({
			secret: META,
		});
		expect(await client.remove("id with space")).toBeUndefined();
		expect(requests.map((r) => `${r.method} ${r.url.slice(BASE.length)}`)).toEqual([
			"GET /studio/v1/secrets",
			"POST /studio/v1/secrets",
			"DELETE /studio/v1/secrets/id%20with%20space",
		]);
		expect(requests.map((r) => r.headers.get("authorization"))).toEqual([
			"Bearer bearer-1",
			"Bearer bearer-1",
			"Bearer bearer-1",
		]);
	});

	it("sends the value in the JSON body only: never the URL or a header", async () => {
		const { client, requests } = clientOver([{ status: 201, body: { secret: META } }]);
		await client.create({ name: "linear-api-key", value: "lin_api_123" });
		const [sent] = requests;
		expect(JSON.parse(sent.body ?? "")).toEqual({ name: "linear-api-key", value: "lin_api_123" });
		expect(sent.headers.get("content-type")).toBe("application/json");
		expect(sent.url).not.toContain("lin_api_123");
		expect([...sent.headers.values()].join(" ")).not.toContain("lin_api_123");
	});

	it("asks for a new bearer once after a 401, and calls a second 401 the credential's to word", async () => {
		const renewed = clientOver([{ status: 401 }, { status: 200, body: { secrets: [] } }]);
		expect(await renewed.client.list()).toEqual({ secrets: [] });
		expect(renewed.requests.map((r) => r.headers.get("authorization"))).toEqual([
			"Bearer bearer-1",
			"Bearer bearer-2",
		]);

		const refused = clientOver([{ status: 401 }, { status: 401, body: { error: "Unauthorized" } }]);
		await expect(refused.client.list()).rejects.toThrow(
			"ora did not accept your credential for secrets: rejected",
		);
	});

	it("raises a refusal with the body as served, and the credential's words for a missing scope", async () => {
		const taken = {
			error: "secret_name_taken",
			message: 'A secret named "linear-api-key" already exists',
		};
		const { client } = clientOver([
			{ status: 409, body: taken },
			{
				status: 403,
				body: { code: "INSUFFICIENT_SCOPE", details: { missing: ["secrets:write"] } },
			},
		]);
		const conflict = await client.create({ name: "linear-api-key", value: "v" }).catch((e) => e);
		expect(conflict).toBeInstanceOf(PlatformApiError);
		expect(conflict).toMatchObject({ status: 409, payload: taken, message: taken.message });
		await expect(client.remove(META.id)).rejects.toMatchObject({
			status: 403,
			message: "This credential lacks secrets:write.",
		});
	});
});
