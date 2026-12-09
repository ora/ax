// What each of ax's commands on Ora's front needs a credential to carry, declared once: a
// sign-in asks for exactly these (AX_SCOPES in sign-in-target.ts), and every hint that names a
// scope reads them from here.

/** A command's calls on Ora's front, by the scopes they need. */
export interface PlatformFeature {
	readonly scopes: readonly string[];
}

/** `--tunnel ora`: create and delete the tunnel (tunnels:write), and hold its connection (tunnels:connect). */
export const TUNNEL_FEATURE: PlatformFeature = { scopes: ["tunnels:write", "tunnels:connect"] };

export const RUNS_FEATURE: PlatformFeature = { scopes: ["runs:read", "runs:write"] };

/**
 * A run's or a set's setup that names one of the organization's secrets (an MCP server's token, a
 * private repository's, a script's or the agent's own): binding one by name needs secrets:bind.
 * A sign-in asks for it beside the runs scopes; a run with no secret never uses it.
 */
export const SECRET_BINDING_FEATURE: PlatformFeature = { scopes: ["secrets:bind"] };

/**
 * `ax secrets`: list the organization's secrets by name (secrets:read), create one and delete one
 * (secrets:write; a delete finds the secret's id in the list first). A value is never read back.
 */
export const SECRETS_FEATURE: PlatformFeature = { scopes: ["secrets:read", "secrets:write"] };

export const PLANS_FEATURE: PlatformFeature = { scopes: ["billing:read"] };

/** Front management scopes available at sign-in. Transmitter minting needs a separate approval. */
export const FRONT_FEATURE: PlatformFeature = {
	scopes: [
		"front.sites:read",
		"front.sites:write",
		"front.connect:read",
		"front.connect:write",
		"front.traffic:read",
		"front.pages:read",
		"front.pages:write",
		"front.access:read",
		"front.access:write",
		"front.requests:read",
		"front.requests:write",
		"front.actions:read",
		"front.actions:write",
		"front.transmitters:mint",
	],
};

/** Every feature ax has on Ora's front. */
export const PLATFORM_FEATURES: readonly PlatformFeature[] = [
	TUNNEL_FEATURE,
	RUNS_FEATURE,
	SECRET_BINDING_FEATURE,
	SECRETS_FEATURE,
	PLANS_FEATURE,
	FRONT_FEATURE,
];

/** How a hint names a feature's scopes: `tunnels:write + tunnels:connect`. */
export function scopeList(feature: PlatformFeature): string {
	return feature.scopes.join(" + ");
}
