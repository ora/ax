import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PlansAnswer, PlansDocument } from "../api/plans";
import { platformCredentials } from "../auth/resolve-credential";
import { SessionStore } from "../auth/session-store";
import free from "../plan/__fixtures__/plans-free.json";
import { planBuy, planShow } from "./plan";

const PLATFORM = "https://api.ora.ai";
const FREE = free as PlansAnswer;

type Answer = { status: number; body?: unknown };

function fakeOra(answer: Answer) {
	const seen: { path: string; headers: Headers }[] = [];
	const fetchFn = vi.fn(async (url: string | URL, init?: RequestInit) => {
		const { pathname } = new URL(String(url));
		seen.push({ path: pathname, headers: new Headers(init?.headers) });
		const served =
			pathname === "/auth/token" ? { status: 200, body: { token: "bearer-1" } } : answer;
		return new Response(served.body === undefined ? null : JSON.stringify(served.body), {
			status: served.status,
		});
	}) as unknown as typeof fetch;
	return { fetchFn, seen, calls: () => seen.filter((s) => s.path !== "/auth/token") };
}

const seamsFor = (ora: ReturnType<typeof fakeOra>) => ({
	credentials: platformCredentials({
		store: new SessionStore(mkdtempSync(join(tmpdir(), "ax-plan-"))),
		env: { ORA_API_KEY: "ora_sk_test" },
		fetchFn: ora.fetchFn,
	}),
	fetch: ora.fetchFn,
});

const withData = (delta: Partial<PlansDocument>): PlansAnswer => ({
	...FREE,
	data: { ...FREE.data, ...delta },
});
const outOfRuns = (answer: PlansAnswer): PlansAnswer =>
	withData({ ...answer.data, runs: answer.data.runs && { ...answer.data.runs, left: 0 } });
const starter = () => FREE.data.plans.find((plan) => plan.key === "starter")!;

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

describe("ax plan", () => {
	it("reads Studio's plans and prints the plan, its runs and the plans on sale", async () => {
		const ora = fakeOra({ status: 200, body: FREE });
		expect(await planShow({ json: false, ...seamsFor(ora) })).toBe(0);
		expect(ora.calls().map((call) => call.path)).toEqual(["/studio/v1/plans"]);
		expect(ora.calls()[0].headers.get("authorization")).toBe("Bearer bearer-1");
		expect(printed()).toContain(`Your plan: ${FREE.data.current!.name}`);
		expect(printed()).toContain(`  starter`);
		expect(printed()).toContain(
			"An owner or admin of your organization chooses a plan and pays in Studio.",
		);
		expect(printed()).toContain(
			`Next: ax run <goal> --domain <site>  # ${FREE.data.runs!.left} runs left this period`,
		);
	});

	it("prints ora's answer exactly under --json, the Next line on stderr", async () => {
		const ora = fakeOra({ status: 200, body: FREE });
		expect(await planShow({ json: true, ...seamsFor(ora) })).toBe(0);
		expect(JSON.parse(written())).toEqual(FREE);
		expect(said()).toContain("Next: ax run");
	});

	it("points at the Studio page once no runs are left", async () => {
		const ora = fakeOra({ status: 200, body: outOfRuns(FREE) });
		expect(await planShow({ json: false, ...seamsFor(ora) })).toBe(0);
		expect(printed()).toContain(
			`Next: ${FREE.data.buyUrl}  # an owner or admin chooses a plan there and pays, then run ax plan`,
		);
	});

	it("points at the workspace's billing page when ora names no link", async () => {
		const ora = fakeOra({ status: 200, body: withData({ ...outOfRuns(FREE).data, buyUrl: null }) });
		expect(await planShow({ json: false, ...seamsFor(ora) })).toBe(0);
		expect(printed()).toContain(
			"Next: https://app.ora.ai/d?to=%2F%5Borg%5D%2Fsettings%3Ftab%3Dbilling%26view%3Dplans",
		);
	});

	it("lists the run packs ora offers for a paid plan", async () => {
		const pack = {
			key: "journey_pack",
			name: "Journey pack",
			runsPerUnit: 40,
			priceCents: 10000,
			interval: "month",
			owned: 1,
		};
		const ora = fakeOra({ status: 200, body: withData({ packs: [pack] }) });
		expect(await planShow({ json: false, ...seamsFor(ora) })).toBe(0);
		expect(printed()).toContain(
			"Journey pack: +40 runs a month for $100.00 a month each (you have 1)",
		);
	});

	it("words a key that lacks the scope as the key's to fix, and exits 2", async () => {
		const body = {
			code: "INSUFFICIENT_SCOPE",
			message: "Forbidden",
			details: { missing: ["billing:read"] },
		};
		const ora = fakeOra({ status: 403, body });
		expect(await planShow({ json: true, ...seamsFor(ora) })).toBe(2);
		expect(said()).toContain("the platform key lacks the billing:read scopes");
		expect(JSON.parse(written())).toEqual(body);
	});

	it("exits 3 when ora fails", async () => {
		const ora = fakeOra({
			status: 502,
			body: { code: "plans_read_failed", message: "Bad gateway" },
		});
		expect(await planShow({ json: false, ...seamsFor(ora) })).toBe(3);
		expect(said()).toContain("Next: ax plan  # once that is fixed");
	});
});

describe("ax plan buy", () => {
	it("prints the plan's price and the Studio link, buys nothing, and exits 2", async () => {
		const ora = fakeOra({ status: 200, body: FREE });
		expect(await planBuy({ plan: "Starter", json: false, ...seamsFor(ora) })).toBe(2);
		expect(ora.calls().map((call) => call.path)).toEqual(["/studio/v1/plans"]);
		expect(said()).toMatch(new RegExp(`^${starter().name}: \\$[\\d,.]+ a month`, "m"));
		expect(said()).toContain(
			"ax doesn't buy plans. An owner or admin of your organization pays in Studio.",
		);
		expect(said()).toContain(
			`Next: ${FREE.data.buyUrl}  # choose ${starter().name} there and pay, then run ax plan`,
		);
	});

	it("prints ora's answer under --json", async () => {
		const ora = fakeOra({ status: 200, body: FREE });
		expect(await planBuy({ plan: "starter", json: true, ...seamsFor(ora) })).toBe(2);
		expect(JSON.parse(written())).toEqual(FREE);
	});

	it("refuses a plan that is not on sale and points to ax plan", async () => {
		const ora = fakeOra({ status: 200, body: FREE });
		expect(await planBuy({ plan: "platinum", json: false, ...seamsFor(ora) })).toBe(2);
		expect(said()).toContain('No plan named "platinum" is on sale.');
		expect(said()).toContain("Next: ax plan  # the plans on sale");
	});

	it("says the organization already has the plan, and exits 0", async () => {
		const plans = FREE.data.plans.map((plan) => ({ ...plan, current: plan.key === "starter" }));
		const ora = fakeOra({ status: 200, body: withData({ plans }) });
		expect(await planBuy({ plan: "starter", json: false, ...seamsFor(ora) })).toBe(0);
		expect(said()).toContain(`You already have ${starter().name}.`);
		expect(said()).toContain("Next: ax plan  # your plan and runs left");
	});
});
