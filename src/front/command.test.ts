import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runCommand } from "citty";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { fakeSignInServer, PLATFORM } from "../auth/fake-sign-in-server.test-support";
import { SessionStore } from "../auth/session-store";
import { journeySetList } from "../commands/journey-set";
import { loginCommand, loginDeps } from "../commands/login";
import { frontCommand } from "./command";

const base = "http://127.0.0.1:8080";
const endpoint = `${base}/studio/v1/front`;
const calls: { url: string; init?: RequestInit }[] = [];
let respond: (url: string) => Response;
let stdout = "";
let stderr = "";
let previousExit: typeof process.exitCode;

beforeEach(() => {
	previousExit = process.exitCode;
	calls.length = 0;
	stdout = stderr = "";
	vi.stubEnv("ORA_API_KEY", "test-key");
	vi.stubEnv("ORA_PLATFORM_URL", base);
	vi.stubEnv("XDG_CONFIG_HOME", mkdtempSync(join(tmpdir(), "ax-front-")));
	vi.spyOn(console, "log").mockImplementation((text) => {
		stdout += `${text}\n`;
	});
	vi.spyOn(console, "error").mockImplementation((text) => {
		stderr += `${text}\n`;
	});
	vi.spyOn(process.stdout, "write").mockImplementation((chunk) => {
		stdout += String(chunk);
		return true;
	});
	respond = () => Response.json({ id: "site-1" });
	vi.stubGlobal(
		"fetch",
		vi.fn(async (url: string, init?: RequestInit) => {
			calls.push({ url, init });
			return url === `${base}/auth/token` ? Response.json({ token: "traded-token" }) : respond(url);
		}),
	);
});
afterEach(() => {
	process.exitCode = previousExit;
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
	vi.unstubAllGlobals();
});

async function run(...args: string[]) {
	await runCommand(frontCommand(), { rawArgs: args });
	return process.exitCode;
}

it("creates a site from a hostname via the key exchange and preserves the JSON response", async () => {
	expect(
		await run("sites", "create", "acme.com", "--idempotency-key", "logical-request", "--json"),
	).toBe(0);
	expect(calls.map((c) => c.url)).toEqual([`${base}/auth/token`, `${endpoint}/sites`]);
	expect(calls[1].init).toMatchObject({
		method: "POST",
		headers: { authorization: "Bearer traded-token", "Idempotency-Key": "logical-request" },
		body: '{"url":"acme.com"}',
	});
	expect(JSON.parse(stdout)).toEqual({ id: "site-1" });
});

it("connect and connection update send the same request with the selected hostname", async () => {
	await run("connect", "acme.com", "--method", "nextjs");
	const first = calls.at(-1);
	await run("connection", "update", "acme.com", "--method", "nextjs", "--hostname", "acme.com");
	expect(calls.at(-1)?.url).toBe(`${endpoint}/sites/acme.com/connection`);
	expect(first?.init?.method).toBe("PUT");
	expect(first?.init?.body).toBe(calls.at(-1)?.init?.body);
	expect(JSON.parse(String(first?.init?.body))).toEqual({ method: "nextjs", hostname: "acme.com" });
});

it("keeps the site ID in the install command when the connection hostname differs", async () => {
	expect(await run("connect", "site-1", "--method", "vercel", "--hostname", "www.acme.com")).toBe(
		0,
	);
	expect(stdout).toContain("ax front connection install get site-1");
});

it("sends nested settings from a file and lets explicit flags override fields", async () => {
	const file = join(String(process.env.XDG_CONFIG_HOME), "body.json");
	writeFileSync(
		file,
		JSON.stringify({ method: "nextjs", hostname: "www.acme.com", existingMiddleware: true }),
	);
	await run("connection", "update", "some-site", "--file", file, "--method", "express");
	expect(JSON.parse(String(calls[1].init?.body))).toEqual({
		method: "express",
		hostname: "www.acme.com",
		existingMiddleware: true,
	});
});

it("encodes path components and repeats array query parameters", async () => {
	await run(
		"traffic",
		"get",
		"site/id",
		"--from",
		"a",
		"--to",
		"b",
		"--page",
		"/first?x=y",
		"--page",
		"/second",
	);
	const url = new URL(calls[1].url);
	expect(url.pathname).toBe("/studio/v1/front/sites/site%2Fid/traffic");
	expect(url.searchParams.getAll("page")).toEqual(["/first?x=y", "/second"]);
});

it.each([
	["sites", "create"],
	["sites", "create", "acme.com", "--typo"],
	["sites", "create", "acme.com", "extra"],
	["connection", "get", ".."],
	["hosting", "detect"],
	["connect", "acme.com"],
	["connect", "acme.com", "--method", "invalid"],
])("refuses invalid input before any API call (%s %s)", async (...args) => {
	expect(await run(...args, "--json")).toBe(2);
	expect(JSON.parse(stdout).error.code).toBe("INVALID_ARGUMENT");
	expect(calls).toHaveLength(0);
});

it("directs a signed-out traffic user to ax login and names the required scope", async () => {
	vi.stubEnv("ORA_API_KEY", "");
	expect(await run("traffic", "get", "acme.com", "--from", "a", "--to", "b", "--json")).toBe(2);
	expect(stderr).toContain("front.traffic:read");
	expect(JSON.parse(stdout).error.next).toBe("ax login");
	expect(calls).toHaveLength(0);
});

it("uses one ordinary login for site creation, request management, transmitter minting and run sets, then honors an API key override", async () => {
	const server = fakeSignInServer();
	vi.stubEnv("ORA_PLATFORM_URL", PLATFORM);
	vi.stubEnv("ORA_API_KEY", "");
	vi.stubGlobal("fetch", server.fetchFn);
	expect(
		await loginCommand({ json: false, noBrowser: true }, { ...loginDeps(), sleep: async () => {} }),
	).toBe(0);
	const session = new SessionStore().read();
	expect(session?.scope.split(" ")).toEqual(
		expect.arrayContaining([
			"front.sites:write",
			"front.requests:write",
			"front.transmitters:mint",
			"runs:read",
		]),
	);

	expect(session?.scope.split(" ")).not.toContain("front.secrets:reveal");

	const fetchApi = vi.fn<typeof fetch>(async (url) => {
		if (String(url).endsWith("/auth/token")) return Response.json({ token: "traded-token" });
		return Response.json(String(url).endsWith("/sets") ? { sets: [] } : { id: "site-1" });
	});
	vi.stubGlobal("fetch", fetchApi);
	expect(await run("sites", "create", "acme.com", "--json")).toBe(0);
	expect(await run("connection", "credentials", "create", "acme.com", "--json")).toBe(0);
	expect(await run("requests", "update", "acme.com", "r1", "--status", "handled", "--json")).toBe(
		0,
	);
	expect(await journeySetList({ json: true })).toBe(0);
	vi.stubEnv("ORA_API_KEY", "test-key");
	expect(await run("sites", "list", "--json")).toBe(0);
	expect(
		fetchApi.mock.calls.map(([url, init]) => [
			new URL(String(url)).pathname,
			new Headers(init?.headers).get("authorization"),
		]),
	).toEqual([
		["/studio/v1/front/sites", "Bearer access-1"],
		["/studio/v1/front/sites/acme.com/connection/credentials", "Bearer access-1"],
		["/studio/v1/front/sites/acme.com/requests/r1", "Bearer access-1"],
		["/studio/v1/sets", "Bearer access-1"],
		["/auth/token", "Bearer test-key"],
		["/studio/v1/front/sites", "Bearer traded-token"],
	]);
});

it("requires a separately scoped key for webhook signing secrets", async () => {
	vi.stubEnv("ORA_API_KEY", "");
	expect(await run("webhook-signing-key", "reveal", "acme.com", "--json")).toBe(2);
	expect(stderr).toContain("front.secrets:reveal");
	expect(stderr).not.toContain("ax login");
	expect(calls).toHaveLength(0);
});

it("tells an older sign-in to request Front access again and preserves the server's problem", async () => {
	vi.stubEnv("ORA_API_KEY", "");
	new SessionStore().write({
		version: 1,
		clientId: "ax-cli",
		resource: base,
		issuer: base,
		tokenEndpoint: `${base}/oauth2/token`,
		accessToken: "earlier-sign-in",
		refreshToken: "refresh",
		expiresAt: Date.now() + 900_000,
		scope: "ax.sets:read ax.sets:write",
	});
	const problem = {
		code: "INSUFFICIENT_SCOPE",
		detail: "Missing site permission",
		missing: ["front.sites:write"],
	};
	respond = () => Response.json(problem, { status: 403 });
	expect(await run("sites", "create", "acme.com", "--json")).toBe(2);
	expect(JSON.parse(stdout)).toEqual(problem);
	expect(stderr).toContain("Run ax login again");
	expect(stderr).toContain("front.sites:write");
	expect(calls.map((c) => c.url)).toEqual([`${endpoint}/sites`]);
});

it("retains the API problem body and does not retry a refused write", async () => {
	const problem = {
		status: 403,
		code: "ROLE_REQUIRED",
		detail: "Connecting needs an owner or admin.",
	};
	respond = () => Response.json(problem, { status: 403 });
	expect(await run("connect", "acme.com", "--method", "nextjs", "--json")).toBe(2);
	expect(JSON.parse(stdout)).toEqual(problem);
	expect(stderr).toContain(problem.detail);
	expect(calls).toHaveLength(2);
});

it("renews the bearer once after a 401 and retries the same logical request", async () => {
	let attempts = 0;
	respond = () =>
		++attempts === 1 ? new Response(null, { status: 401 }) : Response.json({ id: "site-1" });
	expect(await run("sites", "create", "acme.com", "--idempotency-key", "same")).toBe(0);
	expect(calls.map((c) => c.url)).toEqual([
		`${base}/auth/token`,
		`${endpoint}/sites`,
		`${base}/auth/token`,
		`${endpoint}/sites`,
	]);
	expect(calls[1].init?.body).toBe(calls[3].init?.body);
	expect(calls[1].init?.headers).toEqual(calls[3].init?.headers);
});

it("follows the advertised stream and prints complete SSE frames as JSON lines", async () => {
	const streamUrl = "/studio/v1/front/sites/site-1/events";
	respond = (url) =>
		url === base + streamUrl
			? new Response(
					new ReadableStream({
						start(c) {
							for (const chunk of [
								": ping\r\n\r\nevent: site.snapshot\r",
								'\ndata: {"id":"site-1"}\r\n\r',
								"\n",
							])
								c.enqueue(new TextEncoder().encode(chunk));
							c.close();
						},
					}),
					{ headers: { "content-type": "text/event-stream" } },
				)
			: Response.json({ streamUrl });
	expect(await run("sites", "create", "acme.com", "--watch", "--json")).toBe(0);
	expect(
		stdout
			.trim()
			.split("\n")
			.map((line) => JSON.parse(line)),
	).toEqual([{ streamUrl }, { event: "site.snapshot", data: { id: "site-1" } }]);
});

it("refuses a stream URL outside the selected Front origin before sending the token", async () => {
	respond = () =>
		Response.json({ streamUrl: "https://unrelated.example/studio/v1/front/sites/site-1/events" });
	expect(await run("sites", "create", "acme.com", "--watch")).toBe(3);
	expect(calls).toHaveLength(2);
	expect(calls[1].init?.redirect).toBe("error");
});
