import type { CheckVerdict, SavedChecks, SetDocument, SetPreview } from "../../api/sets";
import preview from "./preview.json";
import complete from "./set-complete.json";

// Goal checks arrive after the real captures were taken, so these are explicit deltas from them: the captured
// preview and complete set, with one new check and one saved check on goal 1 and the verdicts the platform's
// document carries for them. Nothing else about either document changes.

export const NEW_CHECK = {
	name: "lowest-entry",
	instructions: "Names the lowest-scoring site on the leaderboard, not an entry from the preview",
};
export const SAVED_CHECK = {
	id: "3f2c9a1e-7b4d-4e21-9c0a-5d8f1e2b6a73",
	name: "cites-source",
	instructions: "Links the page the answer came from",
};

export const PREVIEW_WITH_CHECKS: SetPreview = {
	...(preview as SetPreview),
	goals: (preview as SetPreview).goals.map((goal) =>
		goal.index === 1
			? {
					...goal,
					checks: [
						{ id: null, ...NEW_CHECK, status: "new" as const },
						{ ...SAVED_CHECK, status: "saved" as const },
					],
				}
			: goal,
	),
};

const base = complete as SetDocument;

export const VERDICTS: CheckVerdict[] = [
	{
		run: "run-1",
		goal: 1,
		level: "brand",
		agent: base.agents[0],
		attempt: 1,
		checks: [
			{
				id: "c1",
				name: NEW_CHECK.name,
				passed: true,
				reason: "It named the lowest entry from the full leaderboard.",
				votes: { passed: 3, judges: 3 },
			},
			{
				id: SAVED_CHECK.id,
				name: SAVED_CHECK.name,
				passed: false,
				reason: "No source link was given.",
				votes: { passed: 1, judges: 3 },
			},
		],
	},
];

export const COMPLETE_WITH_CHECKS: SetDocument = {
	...base,
	goals: base.goals.map((goal) =>
		goal.index === 1 ? { ...goal, checks: [{ id: "c1", ...NEW_CHECK }, SAVED_CHECK] } : goal,
	),
	checkVerdicts: VERDICTS,
};

export const SAVED_CHECKS: SavedChecks = { checks: [SAVED_CHECK, { id: "c1", ...NEW_CHECK }] };
