import { localSkills } from "./local-skill";
import type { ReferenceContext, SetupFields, SetupReference } from "./reference";
import { isRecord } from "./reference";
import { repoRef } from "./repo-ref";
import { scriptFile } from "./script-file";

export type { GitRunner } from "./git";
export { nodeGit } from "./git";
export type { ReferenceContext, SetupReference } from "./reference";

/**
 * Every kind of local reference, in the order they run: the refusal first (nothing is read for a
 * document that cannot be sent), the files next, git last (it may go over the network).
 */
export const SETUP_REFERENCES: readonly SetupReference[] = [localSkills, scriptFile, repoRef];

type Shared = Omit<ReferenceContext, "where">;

async function resolveSetup(
	setup: SetupFields,
	context: ReferenceContext,
	references: readonly SetupReference[],
): Promise<SetupFields> {
	let resolved = setup;
	for (const reference of references) resolved = await reference.resolve(resolved, context);
	return resolved;
}

/**
 * The body with every setup's local references resolved: the set's or run's own `setup`, and each
 * variant's. Everything else is sent as written; the input is never changed.
 */
export async function resolveReferences(
	body: Record<string, unknown>,
	shared: Shared,
	references: readonly SetupReference[] = SETUP_REFERENCES,
): Promise<Record<string, unknown>> {
	const out = { ...body };
	if (isRecord(out.setup))
		out.setup = await resolveSetup(out.setup, { ...shared, where: "setup" }, references);
	if (Array.isArray(out.variants)) {
		const variants: unknown[] = [];
		for (const [i, variant] of out.variants.entries()) {
			variants.push(
				isRecord(variant) && isRecord(variant.setup)
					? {
							...variant,
							setup: await resolveSetup(
								variant.setup,
								{ ...shared, where: `variants[${i}].setup` },
								references,
							),
						}
					: variant,
			);
		}
		out.variants = variants;
	}
	return out;
}
