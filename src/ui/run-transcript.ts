import pc from "picocolors";
import type { TranscriptEntry } from "../api/standalone";
import { plain, plainLines, squeeze } from "./ansi";

export function transcriptLines(transcript: TranscriptEntry[], previewWidth?: number): string[] {
	return transcript.flatMap((entry) => {
		const tool = entry.role === "tool";
		const label = tool ? "Tool" : entry.role === "user" ? "You" : "Agent";
		const value = tool ? entry.name : entry.text;
		const prefix = `  ${tool ? pc.dim(label) : pc.bold(label)}  `;
		if (previewWidth !== undefined)
			return [prefix + squeeze(plain(value), Math.max(1, previewWidth - label.length - 5))];
		const [first, ...rest] = plainLines(value).split(/\r?\n/);
		return [prefix + first, ...rest.map((line) => `    ${line}`)];
	});
}
