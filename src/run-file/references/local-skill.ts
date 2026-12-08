import { RunFileError } from "../run-file-error";
import type { SetupReference } from "./reference";

// `setup.skills` naming a folder on this machine. A skill is named (builtin:<id>, an organization
// skill, custom:<id>, git:<id>); uploading a local folder is not something ora takes yet, so ax says
// so instead of sending a path the platform cannot read.

const LOCAL_FOLDER = /^(?:\.\.?\/|\/|~\/)/;

export const localSkills: SetupReference = {
	async resolve(setup, context) {
		const skills = setup.skills;
		if (!Array.isArray(skills)) return setup;
		const folder = skills.find((skill) => typeof skill === "string" && LOCAL_FOLDER.test(skill));
		if (folder !== undefined)
			throw new RunFileError(
				`${context.where}.skills: "${folder}" is a local folder. Uploading local skill folders is not supported yet: create it as an organization skill (ora study skills create) and name it here by its slug instead.`,
			);
		return setup;
	},
};
