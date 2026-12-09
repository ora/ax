#!/usr/bin/env node
// Tiny local stand-in for ora's sets API (`/studio/v1`), for manual CLI testing of a set of
// journeys without an ora account and without starting real agent runs:
//
//   node scripts/mock-sets-server.mjs [port] [mode]      # default 8798
//   ORA_PLATFORM_URL=http://localhost:8798 ORA_API_KEY=ora_sk_mock \
//     node dist/main.cjs journey "Find the API docs" "Find the pricing" --domain linear.app --yes
//
// Serves:
//   POST /auth/token                 the key exchange (any key is accepted)
//   POST /studio/v1/sets/preview         the plan of a set, each goal's checks resolved; nothing is created
//   GET  /studio/v1/sets/checks          the organization's saved checks
//   POST /studio/v1/sets                 a set, just created
//   GET  /studio/v1/sets                 the organization's sets
//   GET  /studio/v1/sets/:id             the set: running on the first read, complete after it
//   POST /studio/v1/sets/:id/cancel      { setId, cancelled: true }
//
// and the organization's secrets (`ax secrets`), held in memory for as long as the server runs:
//   GET    /studio/v1/secrets            { secrets: [metadata] }, never a value
//   POST   /studio/v1/secrets            201 { secret: metadata }; 409 secret_name_taken
//   DELETE /studio/v1/secrets/:id        204
//
// The set bodies are checked-in captures of the real platform's answers
// (src/journey-set/__fixtures__/), served untouched; the cancel and refusal bodies are the
// platform's own, copied from its source. `mode` reaches the refusals:
//   over      the preview plans more runs than the caller's plan has left
//   product   403 PRODUCT_REQUIRED, the organization does not hold the product
//   down      503 ENGINE_UNAVAILABLE on every sets call

import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const PORT = Number(process.argv[2] ?? 8798);
const MODE = process.argv[3] ?? "ok";
const FIXTURES = join(
	dirname(fileURLToPath(import.meta.url)),
	"..",
	"src",
	"journey-set",
	"__fixtures__",
);
const fixture = (name) => JSON.parse(readFileSync(join(FIXTURES, `${name}.json`), "utf8"));

const REFUSALS = {
	product: [
		403,
		{
			error: "Set engine",
			code: "PRODUCT_REQUIRED",
			message:
				"This organization does not have the product a set of journeys runs on. An owner or admin of the organization can add it on the approval page when signing a tool in to it; then run this again.",
		},
	],
	down: [
		503,
		{
			error: "Set engine",
			code: "ENGINE_UNAVAILABLE",
			message:
				"The platform could not answer. Nothing was changed by this request if it was a read; check the set before retrying a write.",
		},
	],
};

function send(res, status, body) {
	res.writeHead(status, { "content-type": "application/json" });
	res.end(JSON.stringify(body));
}

const SAVED = {
	id: "3f2c9a1e-7b4d-4e21-9c0a-5d8f1e2b6a73",
	name: "cites-source",
	instructions: "Links the page the answer came from",
};

// A goal's checks as the request names them, resolved the way the platform does: a name with instructions is
// new, a name or an id that is the saved check is saved, anything else is refused (422 SET_INVALID).
function resolveChecks(checks) {
	const resolved = [];
	for (const check of checks) {
		if (check.id !== undefined || (check.instructions === undefined && check.name)) {
			const found =
				check.id === SAVED.id || check.name?.toLowerCase() === SAVED.name ? SAVED : undefined;
			if (!found) return { refused: `No saved check ${check.id ?? `named "${check.name}"`}.` };
			resolved.push({ ...found, status: "saved" });
		} else resolved.push({ id: null, ...check, status: "new" });
	}
	return { resolved };
}

let reads = 0;

/** The secrets created so far, by name: metadata only, as the platform answers (the value is dropped). */
const secrets = new Map();

function readBody(req) {
	return new Promise((resolve) => {
		let text = "";
		req.on("data", (chunk) => {
			text += chunk;
		});
		req.on("end", () => resolve(text ? JSON.parse(text) : {}));
	});
}

async function secretsRoute(req, res, pathname) {
	if (req.method === "GET" && pathname === "/studio/v1/secrets")
		return send(res, 200, { secrets: [...secrets.values()] });
	if (req.method === "POST" && pathname === "/studio/v1/secrets") {
		const { name } = await readBody(req);
		if (secrets.has(name))
			return send(res, 409, {
				error: "secret_name_taken",
				message: `A secret named "${name}" already exists`,
			});
		const now = new Date().toISOString();
		const secret = {
			id: randomUUID(),
			organizationId: "org-mock",
			name,
			createdBy: "user-mock",
			createdAt: now,
			updatedAt: now,
		};
		secrets.set(name, secret);
		return send(res, 201, { secret });
	}
	const id = pathname.split("/")[4];
	const found = [...secrets.values()].find((secret) => secret.id === id);
	if (req.method === "DELETE" && found) {
		secrets.delete(found.name);
		res.writeHead(204);
		return res.end();
	}
	return send(res, 404, { error: "not_found", message: "No such secret." });
}

const server = createServer(async (req, res) => {
	const { pathname } = new URL(req.url, `http://localhost:${PORT}`);
	const route = `${req.method} ${pathname}`;

	if (route === "POST /auth/token") return send(res, 200, { token: "mock-bearer" });
	if (!pathname.startsWith("/studio/v1/")) return send(res, 404, { error: "not found" });
	if (REFUSALS[MODE]) return send(res, ...REFUSALS[MODE]);
	if (pathname.startsWith("/studio/v1/secrets")) return void secretsRoute(req, res, pathname);

	if (route === "POST /studio/v1/sets/preview" || route === "POST /studio/v1/sets") {
		// Each goal's checks are resolved first, as the platform does: an unknown saved check refuses the set.
		const asked = ((await readBody(req)).goals ?? []).map((goal) =>
			typeof goal === "string" ? [] : (goal.checks ?? []),
		);
		const checks = [];
		for (const goalChecks of asked) {
			const { resolved, refused } = resolveChecks(goalChecks);
			if (refused)
				return send(res, 422, {
					error: "Validation failed",
					code: "SET_INVALID",
					message: refused,
				});
			checks.push(resolved);
		}
		if (route === "POST /studio/v1/sets") return send(res, 201, fixture("set-created"));
		const preview = fixture("preview");
		preview.goals = preview.goals.map((goal, i) => ({ ...goal, checks: checks[i] ?? [] }));
		if (MODE === "over") preview.runs = { ...preview.runs, left: 3, fits: false };
		return send(res, 200, preview);
	}
	if (route === "GET /studio/v1/sets/agents") return send(res, 200, { agents: [] });
	if (route === "GET /studio/v1/sets/checks") return send(res, 200, { checks: [SAVED] });
	if (route === "GET /studio/v1/sets") return send(res, 200, fixture("list"));
	if (req.method === "GET" && pathname.startsWith("/studio/v1/sets/")) {
		reads += 1;
		return send(res, 200, fixture(reads === 1 ? "set-running" : "set-complete"));
	}
	if (req.method === "POST" && pathname.endsWith("/cancel")) {
		return send(res, 200, { setId: pathname.split("/")[4], cancelled: true });
	}
	return send(res, 404, { error: "Not Found", code: "SET_NOT_FOUND", message: "No such set." });
});

server.listen(PORT, () => {
	console.log(`mock ora sets API on http://localhost:${PORT} (mode: ${MODE})`);
	console.log(
		`try: ORA_PLATFORM_URL=http://localhost:${PORT} ORA_API_KEY=ora_sk_mock node dist/main.cjs journey list`,
	);
});
