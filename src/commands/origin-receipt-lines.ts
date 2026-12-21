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

/**
 * Characters that reorder or hide the text around them on a terminal (bidirectional controls, zero-width
 * marks). A recorded path is whatever URL the agent asked for, so they would let it rearrange its own line.
 */
const HIDDEN_FORMATTING = /[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;

/** A recorded string as it may reach the terminal: no controls, nothing that reorders or hides text. */
function visible(value: string): string {
	return plain(value).replace(HIDDEN_FORMATTING, "");
}

/** The platform's own counts, worded: nothing here is counted by ax (AGENTS.md invariant 1). */
function counted(counts: OriginReceipts["counts"]): string {
	const requests = `${counts.total} ${counts.total === 1 ? "request" : "requests"}`;
	const endings = [`${counts.delivered} delivered`];
	if (counts.failed > 0) endings.push(`${counts.failed} failed`);
	if (counts.pending > 0) endings.push(`${counts.pending} pending`);
	return `${requests} · ${endings.join(", ")}`;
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
	if (receipts.counts.total === 0)
		return `${pc.green("verified")} ${pc.dim("·")} the agent made no request to the site`;
	return `${pc.green("verified")} ${pc.dim(`· ${counted(receipts.counts)}`)}`;
}

/**
 * One read: how it ended when that was not a delivery, then whatever the gateway recorded of it, then who
 * answered when it was not the site and whether its route was one the run did not declare.
 */
function readLine(read: OriginRead): string {
	const address = read.origin
		? visible(read.origin + read.path) + (read.queryRemoved ? "?…" : "")
		: "(an address that could not be read)";
	const ending = [
		read.state === "delivered" ? undefined : plain(read.state),
		read.status,
		read.bytes === undefined ? undefined : size(read.bytes),
		read.answeredBy === "origin" ? undefined : "answered by a stand-in",
		read.declaredRoute ? undefined : "undeclared route",
	]
		.filter((part) => part !== undefined)
		.join(" · ");
	return `    ${visible(read.method)} ${address}${ending ? `  ${pc.dim(ending)}` : ""}`;
}

/**
 * What the gateway in front of the run's site recorded, as result lines: nothing for a run that had no
 * gateway (the field is absent) or that is still live. A finished run with no receipts is not a run that read
 * nothing: ora had not stored them yet (a run canceled elsewhere ends a moment before they are) or could not
 * read them, so the line says how to ask again.
 */
export function originReceiptLines(
	run: Pick<StandaloneEvidence, "originReceipts" | "runId">,
	live: boolean,
): string[] {
	const receipts = run.originReceipts;
	if (receipts === undefined || live) return [];
	if (receipts === null)
		return [
			`  ${pc.bold("Site reads")}  ${pc.yellow(`not available yet: ax run view ${visible(run.runId)} reads them again`)}`,
		];
	const stopped = receipts.stopped ? pc.dim(" · stopped early: the reads up to then") : "";
	const lines = [`  ${pc.bold("Site reads")}  ${verdict(receipts)}${stopped}`];
	const listed = receipts.reads.slice(0, LISTED_READS);
	for (const read of listed) lines.push(readLine(read));
	const more = receipts.counts.total - listed.length;
	if (more > 0) lines.push(pc.dim(`    … and ${more} more (--json lists every read)`));
	return lines;
}
