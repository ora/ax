import { RunFileError } from "../run-file-error";
import type { SetupReference } from "./reference";

// `setup.skills` naming a folder on this machine. A skill is named (one of the organization's Studio
// skills by its slug, or builtin:<id>); uploading a local folder is not something ora takes yet, so ax says
// so instead of sending a path the platform cannot read. The ora CLI refuses one in the same words,
// character for character (a parity script compares the two).

const LOCAL_FOLDER = /^(?:\.\.?\/|\/|~\/)/;

export const localSkills: SetupReference = {
	async resolve(setup, context) {
		const skills = setup.skills;
		if (!Array.isArray(skills)) return setup;
		const folder = skills.find((skill) => typeof skill === "string" && LOCAL_FOLDER.test(skill));
		if (folder !== undefined)
			throw new RunFileError(
				`${context.where}.skills: "${folder}" is a local folder. Uploading local skill folders is not supported yet: add the skill in Studio (Settings → Agent tools) and name it here by its slug instead.`,
			);
		return setup;
	},
};
