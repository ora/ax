import { defineConfig } from "tsup";

export default defineConfig([
	// The bin: one self-contained CJS executable. citty and picocolors are
	// bundled in (noExternal), so `npx ax` has zero install friction.
	{
		entry: { main: "src/main.ts" },
		format: ["cjs"],
		dts: false,
		splitting: false,
		sourcemap: false,
		banner: { js: "#!/usr/bin/env node" },
		noExternal: [/.*/],
		platform: "node",
		esbuildOptions(options) {
			options.minify = true;
			options.preserveSymlinks = true;
		},
	},
	// The library: `import { audit } from "ax"` - esm + cjs, unminified,
	// no shebang. It has no runtime dependencies (picocolors and citty are
	// CLI-only), so nothing needs bundling here. Declarations come from
	// `tsc -p tsconfig.lib.json` in the build script: tsup's dts step needs the
	// TypeScript compiler API, which TypeScript 7 (native port) does not expose.
	{
		esbuildOptions(options) {
			options.preserveSymlinks = true;
		},
		entry: { index: "src/index.ts", run: "src/run.ts" },
		noExternal: [/.*/],
		format: ["esm", "cjs"],
		// A bundled CommonJS package (yaml, read by request documents) still calls `require` for
		// Node's built-ins; an ES module has none, so the ESM build makes one. The CJS build has its own.
		banner: ({ format }) =>
			format === "esm"
				? {
						js: 'import { createRequire as __axCreateRequire } from "node:module";\nconst require = __axCreateRequire(import.meta.url);',
					}
				: {},
		dts: false,
		splitting: false,
		sourcemap: false,
		platform: "node",
	},
]);
