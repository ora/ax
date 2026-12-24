import type { DocumentKind } from "./shape";

// Where the platform serves the JSON Schema of each request document (public, no credential), and
// the line that points an editor at it from a YAML document.

export const schemaUrl = (origin: string, kind: DocumentKind): string =>
	`${origin.replace(/\/+$/, "")}/studio/v1/schemas/${kind}.json`;

/** The first line of a YAML request document: editors that speak the YAML language server validate against it. */
export const schemaModeline = (origin: string, kind: DocumentKind): string =>
	`# yaml-language-server: $schema=${schemaUrl(origin, kind)}`;
