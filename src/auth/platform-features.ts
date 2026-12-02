// What each of ax's commands on Ora's front needs a credential to carry, declared once: a
// sign-in asks for exactly these (AX_SCOPES in sign-in-target.ts), and every hint that names a
// scope reads them from here.

/** A command's calls on Ora's front, by the scopes they need. */
export interface PlatformFeature {
	readonly scopes: readonly string[];
}

/** `--tunnel ora`: create and delete the tunnel (tunnels:write), and hold its connection (tunnels:connect). */
export const TUNNEL_FEATURE: PlatformFeature = { scopes: ["tunnels:write", "tunnels:connect"] };

/** Evaluations on Ora's front: start a run or set (ax.sets:write), follow it and read its evidence (ax.sets:read). */
export const SETS_FEATURE: PlatformFeature = { scopes: ["ax.sets:read", "ax.sets:write"] };

/** Create and read Front sites, configure their website connections and verify installation. */
export const FRONT_SITES_FEATURE: PlatformFeature = {
	scopes: [
		"front.sites:read",
		"front.sites:write",
		"front.connect:read",
		"front.connect:write",
		"front.transmitters:mint",
	],
};

/** Every feature ax has on Ora's front. */
export const PLATFORM_FEATURES: readonly PlatformFeature[] = [
	TUNNEL_FEATURE,
	SETS_FEATURE,
	FRONT_SITES_FEATURE,
];

/** How a hint names a feature's scopes: `tunnels:write + tunnels:connect`. */
export function scopeList(feature: PlatformFeature): string {
	return feature.scopes.join(" + ");
}
