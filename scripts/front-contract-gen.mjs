// The same public OpenAPI operations that back ora front. Only CLI metadata is shipped.
import { writeFile } from "node:fs/promises";

const url = process.argv[2] ?? "https://api.ora.ai/openapi.json";
const res = await fetch(url, { headers: { accept: "application/json" } });
if (!res.ok) throw new Error(`Front contract returned HTTP ${res.status}`);
const spec = await res.json();
const operations = [];

function field(name, schema, required, description) {
	const variants = schema.anyOf ?? [schema];
	return {
		name,
		...(required ? { required: true } : {}),
		...(variants.some((variant) => variant.type === "array") ? { list: true } : {}),
		...(description || schema.description ? { help: description ?? schema.description } : {}),
	};
}

for (const [path, methods] of Object.entries(spec.paths)) {
	for (const [method, op] of Object.entries(methods)) {
		if (!op.operationId?.startsWith("front.")) continue;
		if (op["x-ora-visibility"] !== "public" || !path.startsWith("/studio/v1/front/"))
			throw new Error(`Unexpected Front operation ${op.operationId} at ${path}`);
		const params = op.parameters ?? [];
		const body = op.requestBody?.content["application/json"]?.schema;
		const successful = Object.entries(op.responses).filter(([status]) => /^2\d\d$/.test(status));
		const command = {
			id: op.operationId,
			method: method.toUpperCase(),
			path,
			summary: op.summary,
			scope: op["x-ora-scope"],
		};
		if (params.length)
			command.params = params.map((p) => ({
				...field(p.name, p.schema, p.required, p.description),
				in: p.in,
			}));
		if (body)
			command.body = Object.entries(body.properties).map(([name, schema]) => ({
				...field(name, schema, body.required?.includes(name)),
				type: schema.type ?? "json",
				...(schema.enum ? { choices: schema.enum } : {}),
			}));
		if (successful.some(([, r]) => r.content?.["text/event-stream"])) command.stream = true;
		if (successful.some(([, r]) => r.content?.["application/json"]?.schema.properties?.streamUrl))
			command.watch = true;
		operations.push(command);
	}
}
operations.sort((a, b) => a.id.localeCompare(b.id, "en"));
if (
	!operations.some((o) => o.id === "front.sites.create") ||
	!operations.some((o) => o.id === "front.connection.update")
)
	throw new Error("The document is missing the Front site management API");
await writeFile(
	new URL("../src/contract/front.gen.json", import.meta.url),
	`${JSON.stringify(operations, null, 2)}\n`,
);
