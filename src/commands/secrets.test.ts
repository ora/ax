import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { platformCredentials } from "../auth/resolve-credential";
import { SessionStore } from "../auth/session-store";
import type { SecretValueInput } from "../secrets/value";
import { secretsCreate, secretsDelete, secretsList } from "./secrets";
import { executeSecrets } from "./secrets-cli";

// `ax secrets` end to end against a fake ora: the real client, the real credential chain with a
// platform key (traded at /auth/token, as ax always does), and a stand-in for the terminal. What is
// asserted is what a person or a script sees: stdout, stderr, the exit code, and the requests sent.

const PLATFORM = "https://api.ora.ai";
const VALUE = "lin_api_s3cr3t";
const META = {
	id: "8f0b1c4e-2a8f-4f37-9a43-6f1d2f3c4b5a",
	organizationId: "org-1",
	name: "linear-api-key",
	createdBy: "user-1",
	createdAt: "2026-12-01T09:30:00.000Z",
	updatedAt: "2026-12-01T09:30:00.000Z",
};
const OTHER = { ...META, id: "1d2e3f40-0000-4000-8000-000000000002", name: "github-token" };

type Answer = { status: number; body?: unknown };
type Route = (method: string, path: string) => Answer | undefined;

/** A fake ora: the key exchange answers `token`, every other request `route`. */
function fakeOra(route: Route, token: Answer = { status: 200, body: { token: "bearer-1" } }) {
	const seen: { method: string; path: string; body?: string }[] = [];
	const fetchFn = vi.fn(async (url: string | URL, init?: RequestInit) => {
		const method = init?.method ?? "GET";
		const { pathname } = new URL(String(url));
		seen.push({ method, path: pathname, body: init?.body as string | undefined });
		const answer =
			pathname === "/auth/token" ? token : (route(method, pathname) ?? { status: 404, body: null });
		return new Response(answer.body === undefined ? null : JSON.stringify(answer.body), {
			status: answer.status,
		});
	}) as unknown as typeof fetch;
	const calls = () =>
		seen.filter((s) => s.path !== "/auth/token").map((s) => `${s.method} ${s.path}`);
	return { fetchFn, seen, calls };
}

/** The seams a command gets: a platform key and the fake ora, and the value from stdin unless said otherwise. */
function seamsFor(ora: ReturnType<typeof fakeOra>, valueInput?: SecretValueInput) {
	const store = new SessionStore(mkdtempSync(join(tmpdir(), "ax-secrets-")));
	return {
		credentials: platformCredentials({
			store,
			env: { ORA_API_KEY: "ora_sk_test" },
			fetchFn: ora.fetchFn,
		}),
		fetch: ora.fetchFn,
		valueInput: valueInput ?? stdin(`${VALUE}\n`),
	};
}

const stdin = (text: string): SecretValueInput => ({
	interactive: false,
	prompt: async () => {
		throw new Error("no terminal in this test");
	},
	readAll: async () => text,
});

const listed =
	(...secrets: unknown[]): Route =>
	(method, path) =>
		method === "GET" && path === "/studio/v1/secrets"
			? { status: 200, body: { secrets } }
			: undefined;

let stdout: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
	vi.stubEnv("ORA_PLATFORM_URL", PLATFORM);
	stdout = vi.spyOn(process.stdout, "write").mockReturnValue(true);
	vi.spyOn(console, "log").mockImplementation(() => {});
	vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
	vi.unstubAllEnvs();
	vi.restoreAllMocks();
});

const printed = () => vi.mocked(console.log).mock.calls.flat().join("\n");
const said = () => vi.mocked(console.error).mock.calls.flat().join("\n");
const written = () => stdout.mock.calls.map((call: unknown[]) => String(call[0])).join("");
const jsonOut = () => JSON.parse(written());
/** Everything a person or a log could see, and every request but the value's own body. */
const everythingShown = (ora: ReturnType<typeof fakeOra>) =>
	[printed(), said(), written(), ...ora.seen.map((s) => s.path)].join("\n");

describe("ax secrets list", () => {
	it("prints each name with the date it was created, then a Next line", async () => {
		const ora = fakeOra(listed(META, OTHER));
		expect(await secretsList({ json: false, ...seamsFor(ora) })).toBe(0);
		expect(printed()).toContain(
			"NAME            CREATED\nlinear-api-key  2026-12-01\ngithub-token    2026-12-01",
		);
		expect(printed()).toContain("Next: ax run init");
		expect(ora.calls()).toEqual(["GET /studio/v1/secrets"]);
	});

	it("prints names alone for a Viewer, whose entries carry nothing else", async () => {
		const ora = fakeOra(listed({ name: "linear-api-key" }));
		expect(await secretsList({ json: false, ...seamsFor(ora) })).toBe(0);
		expect(printed().split("\n").slice(0, 2)).toEqual(["NAME", "linear-api-key"]);
	});

	it("says there are none, and how to create one", async () => {
		const ora = fakeOra(listed());
		expect(await secretsList({ json: false, ...seamsFor(ora) })).toBe(0);
		expect(printed()).toContain("No secrets in your organization yet.");
		expect(printed()).toContain("Next: ax secrets create <name>");
	});

	it("prints the platform's body exactly under --json, the Next line on stderr", async () => {
		const ora = fakeOra(listed(META));
		expect(await secretsList({ json: true, ...seamsFor(ora) })).toBe(0);
		expect(jsonOut()).toEqual({ secrets: [META] });
		expect(said()).toContain("Next:");
	});
});

describe("ax secrets create", () => {
	const created: Route = (method, path) =>
		method === "POST" && path === "/studio/v1/secrets"
			? { status: 201, body: { secret: META } }
			: undefined;

	it("reads the value from stdin, sends it in the body once, and never shows it", async () => {
		const ora = fakeOra(created);
		expect(await secretsCreate({ name: "linear-api-key", json: false, ...seamsFor(ora) })).toBe(0);
		const post = ora.seen.find((s) => s.method === "POST" && s.path === "/studio/v1/secrets");
		// One trailing line break is dropped, so `echo "$TOKEN" |` stores the token itself.
		expect(JSON.parse(post?.body ?? "")).toEqual({ name: "linear-api-key", value: VALUE });
		expect(everythingShown(ora)).not.toContain(VALUE);
	});

	it("says the value will never be shown again, and how a run document names it", async () => {
		const ora = fakeOra(created);
		await secretsCreate({ name: "linear-api-key", json: false, ...seamsFor(ora) });
		expect(printed()).toContain("Its value will never be shown again.");
		expect(printed()).toContain("  setup:\n    secrets:\n      ENV: linear-api-key");
		expect(printed()).toContain("Next: ax run validate -f <file>");
	});

	it("asks at a hidden prompt when a person is at the terminal", async () => {
		const ora = fakeOra(created);
		const prompt = vi.fn(async () => VALUE);
		const terminal: SecretValueInput = {
			interactive: true,
			prompt,
			readAll: async () => {
				throw new Error("stdin is the terminal");
			},
		};
		expect(
			await secretsCreate({ name: "linear-api-key", json: false, ...seamsFor(ora, terminal) }),
		).toBe(0);
		expect(prompt).toHaveBeenCalledWith("Value for linear-api-key (hidden, then Enter): ");
		expect(JSON.parse(ora.seen.at(-1)?.body ?? "").value).toBe(VALUE);
	});

	it("prints the platform's body exactly under --json, and the person's lines on stderr", async () => {
		const ora = fakeOra(created);
		expect(await secretsCreate({ name: "linear-api-key", json: true, ...seamsFor(ora) })).toBe(0);
		expect(jsonOut()).toEqual({ secret: META });
		expect(said()).toContain("never be shown again");
		expect(said()).toContain("ENV: linear-api-key");
	});

	it.each(["", "\n", "  \n"])(
		"refuses an empty value (%j) and sends nothing (exit 2)",
		async (text) => {
			const ora = fakeOra(created);
			expect(
				await secretsCreate({ name: "linear-api-key", json: true, ...seamsFor(ora, stdin(text)) }),
			).toBe(2);
			expect(ora.calls()).toEqual([]);
			expect(jsonOut()).toMatchObject({ error: { code: "EMPTY_VALUE" } });
		},
	);

	it("stops at Ctrl-C on the prompt with nothing sent (exit 130)", async () => {
		const ora = fakeOra(created);
		const terminal: SecretValueInput = {
			interactive: true,
			prompt: async () => null,
			readAll: async () => "",
		};
		expect(
			await secretsCreate({ name: "linear-api-key", json: false, ...seamsFor(ora, terminal) }),
		).toBe(130);
		expect(ora.calls()).toEqual([]);
	});

	it("exits 2 on a name already taken (409), with ora's body under --json and the list as the way on", async () => {
		const taken = {
			error: "secret_name_taken",
			message: 'A secret named "linear-api-key" already exists',
		};
		const ora = fakeOra((method) => (method === "POST" ? { status: 409, body: taken } : undefined));
		expect(await secretsCreate({ name: "linear-api-key", json: true, ...seamsFor(ora) })).toBe(2);
		expect(jsonOut()).toEqual(taken);
		expect(said()).toContain('A secret named "linear-api-key" already exists');
		expect(said()).toContain("Next: ax secrets list  # the names in use");
		expect(everythingShown(ora)).not.toContain(VALUE);
	});

	it.each([
		[
			403,
			{
				error: "secret_name_reserved",
				message: "the secret name X is reserved for a platform service",
			},
			"reserved for a platform service",
		],
		[
			422,
			{
				code: "VALIDATION_ERROR",
				message: "Validation failed",
				details: {
					errors: { body: [{ path: ["name"], message: "name may only contain letters" }] },
				},
			},
			"with a name ora accepts",
		],
	])("exits 2 on a refused name (%i), saying what to do", async (status, body, why) => {
		const ora = fakeOra((method) => (method === "POST" ? { status, body } : undefined));
		expect(await secretsCreate({ name: "X", json: false, ...seamsFor(ora) })).toBe(2);
		expect(said()).toContain(why);
	});

	it("exits 3 when the platform fails, pointing at the list to see whether it was created", async () => {
		const ora = fakeOra(() => ({ status: 502, body: { error: "Bad Gateway" } }));
		expect(await secretsCreate({ name: "linear-api-key", json: false, ...seamsFor(ora) })).toBe(3);
		expect(said()).toContain("whether linear-api-key was created");
	});

	it("asks for no value when there is no credential to send it with (exit 2, MISSING_API_KEY)", async () => {
		const ora = fakeOra(created);
		const store = new SessionStore(mkdtempSync(join(tmpdir(), "ax-secrets-")));
		const readAll = vi.fn(async () => VALUE);
		const code = await secretsCreate({
			name: "linear-api-key",
			json: true,
			credentials: platformCredentials({ store, env: {} }),
			fetch: ora.fetchFn,
			valueInput: { interactive: false, prompt: async () => null, readAll },
		});
		expect(code).toBe(2);
		expect(readAll).not.toHaveBeenCalled();
		expect(jsonOut()).toMatchObject({ error: { code: "MISSING_API_KEY" } });
	});
});

describe("ax secrets delete", () => {
	it("finds the secret's id by its name in the list, then deletes that id", async () => {
		const ora = fakeOra((method, path) =>
			method === "DELETE" ? { status: 204 } : listed(OTHER, META)(method, path),
		);
		expect(await secretsDelete({ name: "linear-api-key", json: false, ...seamsFor(ora) })).toBe(0);
		expect(ora.calls()).toEqual(["GET /studio/v1/secrets", `DELETE /studio/v1/secrets/${META.id}`]);
		expect(printed()).toContain("Deleted the secret linear-api-key.");
	});

	it("prints null under --json: the delete answers 204 with no body", async () => {
		const ora = fakeOra((method, path) =>
			method === "DELETE" ? { status: 204 } : listed(META)(method, path),
		);
		expect(await secretsDelete({ name: "linear-api-key", json: true, ...seamsFor(ora) })).toBe(0);
		expect(jsonOut()).toBeNull();
	});

	it("refuses a name the organization has no secret by, deleting nothing (exit 2)", async () => {
		const ora = fakeOra(listed(OTHER));
		expect(await secretsDelete({ name: "linear-api-key", json: true, ...seamsFor(ora) })).toBe(2);
		expect(ora.calls()).toEqual(["GET /studio/v1/secrets"]);
		expect(jsonOut()).toMatchObject({
			error: { code: "SECRET_NOT_FOUND", next: "ax secrets list" },
		});
	});

	it("refuses when the list withholds the id (a Viewer), deleting nothing (exit 2)", async () => {
		const ora = fakeOra(listed({ name: "linear-api-key" }));
		expect(await secretsDelete({ name: "linear-api-key", json: false, ...seamsFor(ora) })).toBe(2);
		expect(ora.calls()).toEqual(["GET /studio/v1/secrets"]);
		expect(said()).toContain("without its id");
	});
});

describe("a platform key ora rejects", () => {
	it("exits 2 with KEY_REJECTED, as ax run validate does, when the key exchange refuses it", async () => {
		const ora = fakeOra(() => undefined, { status: 401 });
		expect(await secretsList({ json: true, ...seamsFor(ora) })).toBe(2);
		expect(ora.calls()).toEqual([]);
		expect(jsonOut()).toMatchObject({
			error: { code: "KEY_REJECTED", next: "ax secrets list --json" },
		});
		expect(said()).toContain("Check ORA_API_KEY");
	});

	it("exits 2 when the secrets door refuses it after a renewal, with ora's body under --json", async () => {
		const refusal = { error: "Unauthorized" };
		const ora = fakeOra(() => ({ status: 401, body: refusal }));
		expect(await secretsList({ json: true, ...seamsFor(ora) })).toBe(2);
		expect(ora.calls()).toEqual(["GET /studio/v1/secrets", "GET /studio/v1/secrets"]);
		expect(jsonOut()).toEqual(refusal);
		expect(said()).toContain("ora did not accept your credential for secrets");
		expect(said()).toContain("Check ORA_API_KEY");
	});
});

describe("ax secrets usage", () => {
	it.each([
		[[], "Use ax secrets list, create <name> or delete <name>."],
		[["create"], "ax secrets create needs the secret's name."],
		[["delete", "a", "b"], "ax secrets delete takes one name."],
	])("refuses %j before any call (exit 2)", async (args, message) => {
		expect(await executeSecrets(args)).toBe(2);
		expect(said()).toContain(message);
		expect(said()).toContain("Next: ax secrets --help");
	});

	it("never echoes a value typed on the command line", async () => {
		expect(await executeSecrets(["create", "linear-api-key", VALUE])).toBe(2);
		expect(said()).toContain("A value is never given on the command line");
		expect(said()).not.toContain(VALUE);
	});
});
