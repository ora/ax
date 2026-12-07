import { describe, expect, it } from "vitest";
import { contextFor } from "./context.test-support";
import { localSkills } from "./local-skill";

describe("localSkills", () => {
	it.each(["./skills/triage", "../shared/triage", "/home/me/triage", "~/skills/triage"])(
		"refuses the local folder %s, saying to create the skill in Studio",
		async (folder) => {
			const setup = { skills: ["builtin:research", folder] };
			await expect(localSkills.resolve(setup, contextFor())).rejects.toThrow(
				`setup.skills: "${folder}" is a local folder. Uploading local skill folders is not supported yet`,
			);
		},
	);

	it("sends named skills as they are", async () => {
		const setup = { skills: ["builtin:research", "triage", "custom:abc", "git:def"] };
		expect(await localSkills.resolve(setup, contextFor())).toBe(setup);
	});
});
