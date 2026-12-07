import type { SetGroups } from "../api/run-spec";

// What a set's rows are, in words: levels of help, or the variants the set compares. The platform says
// which (`groups`); a set from a platform that predates variants, or a word ax does not know, is levels.

export interface GroupWords {
	key: SetGroups;
	/** "level" or "variant". */
	one: string;
	/** "levels" or "variants". */
	many: string;
	/** "Level" or "Variant": a column heading. */
	heading: string;
	/** "Levels" or "Variants": a field name. */
	headingMany: string;
}

const WORDS: Readonly<Record<SetGroups, GroupWords>> = {
	levels: { key: "levels", one: "level", many: "levels", heading: "Level", headingMany: "Levels" },
	variants: {
		key: "variants",
		one: "variant",
		many: "variants",
		heading: "Variant",
		headingMany: "Variants",
	},
};

export const groupWordsOf = (set: { groups?: string }): GroupWords =>
	set.groups === "variants" ? WORDS.variants : WORDS.levels;
