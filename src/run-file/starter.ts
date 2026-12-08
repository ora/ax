import { schemaModeline } from "./schemas";
import type { DocumentKind } from "./shape";

// `ax run init`: a starter request document, commented, showing a small realistic setup. Every value
// is an example to replace; secrets are named, never written out.

const RUN = `# A single run on Ora's front. Check it with: {{bin}} run validate -f {{file}}
# Start it with: {{bin}} run -f {{file}} (flags such as --agent or --domain override the fields here).
version: 1
goal: Find how to create an issue from the API, then create one in the Onboarding team
site: linear.app
# One agent, as harness or harness/model. Leave it out for your plan's default; {{bin}} run set agents lists them.
agent: claude-code
params:
  reasoningEffort: medium

setup:
  # Environment variable name -> the NAME of a secret in your organization on Ora's front (never a value).
  # Create one in Studio under Settings → Secrets (or from this CLI), then name it here.
  # One secret under two names: one variable is never set twice, so the agent and the MCP server each get their own.
  secrets:
    LINEAR_API_KEY: linear-api-key
    LINEAR_API_KEY_MCP: linear-api-key
  # Prepared before the agent starts. Instead of run, file: ./setup.sh reads a script from beside this document.
  script:
    run: |
      mkdir -p notes
      echo "Workspace ready" > notes/README.md
    timeout: 120
  packages:
    npm: ["@linear/sdk@58.1.0"]
  mcp:
    - name: linear
      url: https://mcp.linear.app/mcp
      headers:
        Authorization: Bearer \${LINEAR_API_KEY_MCP}
  # Secrets the agent itself can read, by environment variable name.
  env: [LINEAR_API_KEY]
  # A repository checked out first. A branch or tag is pinned to its commit with your git when it can read it.
  # repo:
  #   url: https://github.com/acme/linear-scripts
  #   ref: main
  # Skills: one of your Studio skills by its slug (Settings → Agent tools), or builtin:<id>.
  # skills: [issue-triage]
`;

const SET = `# A set of journeys on Ora's front. Check it with: {{bin}} run validate -f {{file}}
# Start it with: {{bin}} run set create -f {{file}} (flags such as --agents or --repeat override the fields here).
version: 1
site: linear.app
goals:
  - Find how to create an issue from the API
  - Find how to receive a webhook from Linear when an issue is updated
# 1 to 4 agents, as harness or harness/model, each alone or with its parameters.
agents:
  - claude-code
  - agent: codex
    params:
      reasoningEffort: high
repeat: 2

# Shared by every variant. Secrets are named: environment variable -> the NAME of a secret in your organization
# (create one in Studio under Settings → Secrets).
setup:
  secrets:
    LINEAR_API_KEY: linear-api-key

# 2 to 4 variants compare setups: every goal runs with every agent under each one.
# Leave variants out and set levels: true to compare levels of help instead.
variants:
  - name: plain
    label: Without MCP
    baseline: true
  - name: mcp
    label: Linear MCP
    setup:
      mcp:
        - name: linear
          url: https://mcp.linear.app/mcp
          headers:
            Authorization: Bearer \${LINEAR_API_KEY}
`;

const STARTERS: Readonly<Record<DocumentKind, string>> = { run: RUN, set: SET };

/** The default file name `ax run init` writes for each kind. */
export const STARTER_FILE: Readonly<Record<DocumentKind, string>> = {
	run: "run.yaml",
	set: "set.yaml",
};

/**
 * The starter document for `kind`, its first line pointing an editor at the schema on `origin`, its
 * comments naming `file` (the path it is written to) in the commands of `bin` that check and start it.
 */
export const starterDocument = (
	kind: DocumentKind,
	origin: string,
	file: string,
	bin = "ax",
): string =>
	`${schemaModeline(origin, kind)}\n${STARTERS[kind].replaceAll("{{file}}", file).replaceAll("{{bin}}", bin)}`;
