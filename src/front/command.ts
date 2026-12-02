import { once } from "node:events";
import { createInterface } from "node:readline/promises";
import { type CommandDef, defineCommand, showUsage } from "citty";
import { PlatformApiError } from "../api/platform-error";
import { platformBase } from "../api/platform-origins";
import { FRONT_SITES_FEATURE } from "../auth/platform-features";
import { platformCredentials } from "../auth/resolve-credential";
import { credentialFailure } from "../commands/credential-failure";
import { EXIT } from "../commands/exit-codes";
import { servedBody } from "../report/error-chain";
import { reportError } from "../report/json-error";
import { axCall, printNext } from "../report/next-line";
import { plainLines } from "../ui/ansi";
import { frontClient, frontEvents } from "./client";
import {
	argumentsFor,
	type FrontOperation,
	flagName,
	frontOperations,
	frontRequest,
} from "./operation";

async function connectArgs(op: FrontOperation, hostname?: string) {
	const prompt = createInterface({ input: process.stdin, output: process.stderr });
	try {
		const host = hostname ?? (await prompt.question("Website hostname: ")).trim();
		const choices = op.body?.find((field) => field.name === "method")?.choices ?? [];
		const method = (await prompt.question(`Connection method (${choices.join(", ")}): `)).trim();
		const args = [host, "--method", method];
		if (method === "managed") {
			const file = (
				await prompt.question("Connection JSON file with managed hosting and DNS settings: ")
			).trim();
			if (!file || file === "-") throw new Error("Provide the path to your connection JSON file.");
			args.push("--file", file);
		}
		return args;
	} finally {
		prompt.close();
	}
}

async function writeStream(response: Response, json: boolean) {
	for await (const frame of frontEvents(response)) {
		const line = json
			? JSON.stringify({ event: frame.event, data: JSON.parse(frame.data) })
			: plainLines(`[${frame.event}] ${frame.data}`);
		if (!process.stdout.write(`${line}\n`)) await once(process.stdout, "drain");
	}
}

async function execute(op: FrontOperation, raw: string[], connect: boolean) {
	const call = `ax ${connect ? "front connect" : op.id.split(".").map(flagName).join(" ")}`;
	const help = { call: `${call} --help` };
	const json = raw.includes("--json");
	let parsed: ReturnType<typeof frontRequest>;
	try {
		if (connect && process.stdin.isTTY && process.stderr.isTTY) {
			if (!raw.length || (raw.length === 1 && !raw[0].startsWith("-")))
				raw = await connectArgs(op, raw[0]);
		}
		parsed = frontRequest(op, raw, connect);
	} catch (error) {
		reportError(
			{
				code: "INVALID_ARGUMENT",
				message: error instanceof Error ? error.message : String(error),
				next: help,
			},
			{ json },
		);
		return EXIT.USAGE;
	}

	try {
		const base = platformBase();
		const { chain } = platformCredentials();
		const credential = FRONT_SITES_FEATURE.scopes.includes(op.scope)
			? chain.resolve(base, { scopes: [op.scope] })
			: chain.find(base);
		if (!credential) {
			reportError(
				{
					code: "MISSING_API_KEY",
					message: `Set ORA_API_KEY to a platform key with ${op.scope}.`,
					next: help,
				},
				{ json },
			);
			return EXIT.USAGE;
		}
		const send = frontClient(base, credential, op.scope);
		const response = await send(parsed.request, op.stream);
		if (op.stream) await writeStream(response, json);
		else {
			const data = response.status === 204 ? null : await response.json();
			console.log(JSON.stringify(data, null, json || parsed.watch ? undefined : 2));
			if (connect && !json && parsed.site) {
				const managed =
					data && typeof data === "object" && "method" in data && data.method === "managed";
				const args = managed ? ["connection", "get"] : ["connection", "install", "get"];
				printNext({ call: axCall(["front", ...args, parsed.site]) }, { stderr: false });
			}
			if (
				parsed.watch &&
				data &&
				typeof data === "object" &&
				"streamUrl" in data &&
				typeof data.streamUrl === "string"
			) {
				await writeStream(
					await send({ method: "GET", path: data.streamUrl, headers: {} }, true),
					json,
				);
			}
		}
		return EXIT.OK;
	} catch (error) {
		const served = servedBody(error);
		const payload = served as { code?: string } | undefined;
		const failure = credentialFailure(error, { retry: call });
		const message = error instanceof Error ? error.message : String(error);
		reportError(
			failure ?? {
				code: payload?.code ?? "FRONT_API_ERROR",
				message,
				next: help,
			},
			{ json, served },
		);
		return (failure && !failure.refusedByOra) ||
			(error instanceof PlatformApiError && [400, 401, 403, 422].includes(error.status))
			? EXIT.USAGE
			: EXIT.API;
	}
}

function leaf(op: FrontOperation, name: string, connect = false) {
	const args = argumentsFor(op);
	if (connect)
		args.site.description =
			"Website hostname, or a site ID with --hostname. On a terminal, pass just the hostname to choose a method.";
	return defineCommand({
		meta: { name, description: `${op.summary}. Requires ${op.scope}.` },
		args,
		async run({ rawArgs }) {
			process.exitCode = await execute(op, rawArgs, connect);
		},
	});
}

interface Group extends CommandDef {
	subCommands: Record<string, CommandDef>;
}

function group(name: string, description: string): Group {
	const node: Group = {
		meta: { name, description },
		subCommands: Object.create(null),
		async run({ rawArgs }) {
			if (!rawArgs.length) await showUsage(node);
		},
	};
	return node;
}

export function frontCommand() {
	const root = group("front", "Manage Agent Front sites and website connections");
	for (const op of frontOperations) {
		const segments = op.id.split(".").slice(1).map(flagName);
		const name = segments.pop();
		if (!name) throw new Error(`Invalid Front operation id: ${op.id}`);
		let node = root;
		for (const segment of segments) {
			node.subCommands[segment] ??= group(segment, `Front ${segment} commands`);
			node = node.subCommands[segment] as Group;
		}
		node.subCommands[name] = leaf(op, name);
		if (op.id === "front.connection.update") root.subCommands.connect = leaf(op, "connect", true);
	}
	return root;
}
