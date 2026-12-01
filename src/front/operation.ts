import { readFileSync } from "node:fs";
import { type ParseArgsOptionDescriptor, parseArgs } from "node:util";
import type { ArgsDef } from "citty";
import manifest from "../contract/front.gen.json";

interface Field {
	name: string;
	help?: string;
	required?: boolean;
	list?: boolean;
}
interface BodyField extends Field {
	type: string;
	choices?: string[];
}
export interface FrontOperation {
	id: string;
	summary: string;
	scope: string;
	path: string;
	method: string;
	params?: (Field & { in: string })[];
	body?: BodyField[];
	stream?: boolean;
	watch?: boolean;
}

export const frontOperations: readonly FrontOperation[] = manifest;
export const flagName = (name: string) => name.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();

function flagHelp(field: BodyField) {
	return [
		field.help,
		field.choices?.join(" | "),
		field.type === "string"
			? undefined
			: `Pass a JSON ${field.type === "json" ? "value" : field.type}.`,
	]
		.filter(Boolean)
		.join(" ");
}

/** Both citty's help and strict argument parsing use this definition. */
export function argumentsFor(op: FrontOperation): ArgsDef {
	const args: ArgsDef = {};
	for (const param of op.params ?? []) {
		if (param.in === "path")
			args[param.name] = { type: "positional", description: param.help, required: false };
		else args[flagName(param.name)] = { type: "string", description: param.help };
	}
	if (op.id === "front.sites.create")
		args.website = { type: "positional", required: false, description: "Website hostname or URL" };
	if (op.body) {
		args.file = { type: "string", description: "JSON request body from a file, or - for stdin" };
		for (const field of op.body)
			args[flagName(field.name)] = { type: "string", description: flagHelp(field) };
	}
	if (op.watch)
		args.watch = {
			type: "boolean",
			description: "Follow the returned site event stream until Ctrl-C",
		};
	args.json = {
		type: "boolean",
		description: "Print the API response as JSON (one line per event on a stream)",
	};
	return args;
}

export interface FrontRequest {
	path: string;
	method: string;
	headers: Record<string, string>;
	body?: string;
}

function readObject(path: string): Record<string, unknown> {
	const contents = readFileSync(path === "-" ? 0 : path, "utf8");
	let value: unknown;
	try {
		value = JSON.parse(contents);
	} catch {
		throw new Error("--file needs valid JSON");
	}
	if (!value || typeof value !== "object" || Array.isArray(value))
		throw new Error("--file needs a JSON object");
	return value as Record<string, unknown>;
}

function bodyValue(field: BodyField, raw: string): unknown {
	if (field.choices && !field.choices.includes(raw))
		throw new Error(`--${flagName(field.name)} expects one of ${field.choices.join(", ")}`);
	if (field.type === "string") return raw;
	try {
		return JSON.parse(raw);
	} catch {
		throw new Error(
			`--${flagName(field.name)} expects a JSON ${field.type === "json" ? "value" : field.type}`,
		);
	}
}

export function frontRequest(op: FrontOperation, raw: string[], connect: boolean) {
	const options: Record<string, ParseArgsOptionDescriptor> = {};
	for (const [name, arg] of Object.entries(argumentsFor(op))) {
		if (arg.type !== "positional")
			options[name] = { type: arg.type === "boolean" ? "boolean" : "string" };
	}
	for (const p of op.params ?? [])
		if (p.in === "query" && p.list) options[flagName(p.name)].multiple = true;
	const { values, positionals } = parseArgs({ args: raw, options, allowPositionals: true });
	const query = new URLSearchParams();
	const headers: Record<string, string> = {};
	let path = op.path;
	let site: string | undefined;
	for (const p of op.params ?? []) {
		const value = p.in === "path" ? positionals.shift() : values[flagName(p.name)];
		if (value === undefined || value === "") {
			if (p.required)
				throw new Error(`Missing ${p.in === "path" ? p.name : `--${flagName(p.name)}`}`);
			continue;
		}
		if (p.in === "query") {
			for (const item of Array.isArray(value) ? value : [value]) query.append(p.name, String(item));
		} else if (p.in === "header") headers[p.name] = String(value);
		else {
			if (value === "." || value === "..") throw new Error(`Invalid ${p.name}`);
			path = path.replace(`{${p.name}}`, () => encodeURIComponent(String(value)));
			if (p.name === "site") site = String(value);
		}
	}
	const website = op.id === "front.sites.create" ? positionals.shift() : undefined;
	if (positionals.length) throw new Error("Too many positional arguments");
	let body: Record<string, unknown> | undefined;
	if (op.body) {
		body = typeof values.file === "string" ? readObject(values.file) : {};
		for (const field of op.body) {
			const flag = values[flagName(field.name)];
			if (typeof flag === "string") body[field.name] = bodyValue(field, flag);
		}
		if (website !== undefined) body.url = website;
		if (connect && body.hostname === undefined) body.hostname = site;
		for (const field of op.body) {
			if (field.required && (body[field.name] === undefined || body[field.name] === ""))
				throw new Error(
					`Provide ${field.name} with --${flagName(field.name)} or --file${field.name === "url" ? ", or pass the website as an argument" : ""}`,
				);
		}
	}
	const request: FrontRequest = {
		method: op.method,
		path: path + (query.size ? `?${query}` : ""),
		headers,
		body: JSON.stringify(body),
	};
	return { request, site, watch: values.watch === true };
}
