import { describe, expect, it } from "vitest";
import { contextFor } from "./context.test-support";
import { localSkills } from "./local-skill";

describe("localSkills", () => {
	it.each(["./skills/triage", "../shared/triage", "/home/me/triage", "~/skills/triage"])(
		"refuses the local folder %s, saying to add the skill in Studio and name it by its slug",
		async (folder) => {
			const setup = { skills: ["builtin:research", folder] };
			// The ora CLI says the same, character for character: a parity script compares the two.
			await expect(localSkills.resolve(setup, contextFor())).rejects.toHaveProperty(
				"message",
				`setup.skills: "${folder}" is a local folder. Uploading local skill folders is not supported yet: add the skill in Studio (Settings → Agent tools) and name it here by its slug instead.`,
			);
		},
	);

	it("never points at a product ax does not know", async () => {
		const error = await localSkills
			.resolve({ skills: ["./skills/triage"] }, contextFor())
			.catch((caught: unknown) => caught);
		expect(String(error)).not.toMatch(/study/i);
	});

	it("sends named skills as they are", async () => {
		const setup = { skills: ["builtin:research", "triage", "custom:abc", "git:def"] };
		expect(await localSkills.resolve(setup, contextFor())).toBe(setup);
	});
});
