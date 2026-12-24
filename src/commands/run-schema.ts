import { fetchText } from "../api/network-failure";
import { jsonOrNull } from "../api/platform-error";
import { reportError } from "../report/json-error";
import { axCall, printNext } from "../report/next-line";
import { schemaUrl } from "../run-file/schemas";
import type { DocumentKind } from "../run-file/shape";
import { EXIT } from "./exit-codes";

// `ax run schema [--set]`: the JSON Schema of a request document, as the platform serves it (public, no
// credential), printed whole on stdout. Exit 3 when it cannot be fetched.

const SCHEMA_TIMEOUT_MS = 15_000;

export interface SchemaInput {
	set: boolean;
	/** The platform origin the schema is served from. */
	origin: string;
}

export async function runSchema(input: SchemaInput): Promise<number> {
	const kind: DocumentKind = input.set ? "set" : "run";
	const url = schemaUrl(input.origin, kind);
	const set = input.set ? ["--set"] : [];
	try {
		const { res, text } = await fetchText(
			url,
			{ headers: { accept: "application/schema+json, application/json" } },
			SCHEMA_TIMEOUT_MS,
		);
		if (!res.ok) throw new Error(`ora answered HTTP ${res.status}`);
		const schema = jsonOrNull(text);
		if (schema === null || typeof schema !== "object") throw new Error("the answer is not JSON");
		process.stdout.write(`${JSON.stringify(schema, null, 2)}\n`);
	} catch (error) {
		reportError(
			{
				code: "SCHEMA_UNAVAILABLE",
				message: `Could not fetch ${url}: ${error instanceof Error ? error.message : String(error)}`,
				next: { call: axCall(["run", "schema", ...set]) },
			},
			{ json: false },
		);
		return EXIT.API;
	}
	printNext(
		{
			call: axCall(["run", "init", ...set]),
			why: "a starter document that points an editor at it",
		},
		{ stderr: true },
	);
	return EXIT.OK;
}
