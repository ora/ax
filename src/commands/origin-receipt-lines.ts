import pc from "picocolors";
import type {
	OriginRead,
	OriginReceiptGap,
	OriginReceipts,
	StandaloneEvidence,
} from "../api/standalone";
import { plain } from "../ui/ansi";

/** How many reads the result lists; `--json` carries every one. */
export const LISTED_READS = 10;

/** Why a journal is not evidence, in words. A gap added to the type fails this record until it is worded. */
const GAP_WORDS: Record<OriginReceiptGap, string> = {
	journal_unavailable: "no journal could be read for the run",
	run_mismatch: "the journal does not name this run",
	journal_invalid: "the gateway ended its journal invalid",
	journal_unsealed: "the journal was read before the gateway sealed it",
	status_mismatch: "the run's status does not confirm the journal",
	undeclared_route: "a request went to a route the run did not declare",
};

function size(bytes: number): string {
	if (bytes < 1000) return `${bytes} B`;
	if (bytes < 1_000_000) return `${(bytes / 1000).toFixed(1)} kB`;
	return `${(bytes / 1_000_000).toFixed(1)} MB`;
}

/** Who answered, counted: the site itself, or a stand-in for it. */
function answerers(reads: OriginRead[]): string {
	const site = reads.filter((read) => read.answeredBy === "origin").length;
	const standIn = reads.length - site;
	const parts = [`${site} answered by the site`];
	if (standIn > 0) parts.push(`${standIn} by a stand-in`);
	return parts.join(", ");
}

function verdict(receipts: OriginReceipts): string {
	if (!receipts.verified) {
		// The platform may name a gap this version has no words for: shown as it was named.
		const gap = receipts.gap
			? (GAP_WORDS[receipts.gap] ?? plain(receipts.gap))
			: "the journal could not be checked";
		const reason = receipts.invalidReason ? ` (${plain(receipts.invalidReason)})` : "";
		return pc.yellow(`not verified: ${gap}${reason}`);
	}
	if (receipts.reads.length === 0)
		return `${pc.green("verified")} ${pc.dim("·")} the agent made no request to the site`;
	return `${pc.green("verified")} ${pc.dim(`· ${answerers(receipts.reads)}`)}`;
}

function readLine(read: OriginRead): string {
	const address = read.origin
		? plain(read.origin + read.path) + (read.queryRemoved ? "?…" : "")
		: "(an address that could not be read)";
	const ending =
		read.state === "delivered"
			? [read.status, read.bytes === undefined ? undefined : size(read.bytes)]
					.filter((part) => part !== undefined)
					.join(" · ")
			: plain(read.state);
	return `    ${plain(read.method)} ${address}${ending ? `  ${pc.dim(ending)}` : ""}`;
}

/**
 * What the gateway in front of the run's site recorded, as result lines: nothing for a run that had no
 * gateway (the field is absent) or that is still live, and a line saying so when a finished run's receipts
 * could not be read, which is not the same as a run that read nothing.
 */
export function originReceiptLines(
	run: Pick<StandaloneEvidence, "originReceipts">,
	live: boolean,
): string[] {
	const receipts = run.originReceipts;
	if (receipts === undefined || live) return [];
	if (receipts === null)
		return [
			`  ${pc.bold("Site reads")}  ${pc.yellow("not available: the run's receipts could not be read")}`,
		];
	const stopped = receipts.stopped ? pc.dim(" · stopped early: the reads up to then") : "";
	const lines = [`  ${pc.bold("Site reads")}  ${verdict(receipts)}${stopped}`];
	for (const read of receipts.reads.slice(0, LISTED_READS)) lines.push(readLine(read));
	const more = receipts.reads.length - LISTED_READS;
	if (more > 0) lines.push(pc.dim(`    … and ${more} more (--json lists every read)`));
	return lines;
}
