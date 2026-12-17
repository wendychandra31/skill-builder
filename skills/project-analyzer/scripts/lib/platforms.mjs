// Platform facts the validators rely on. Each entry records where it came from and when it was checked.
// Update the source and date whenever a fact is re-verified.

export const SPEC_FIELDS = {
  name: { required: true },
  description: { required: true },
  license: { required: false },
  compatibility: { required: false },
  metadata: { required: false },
  "allowed-tools": { required: false, experimental: true },
};

export const SPEC_SOURCE = { url: "https://agentskills.io/specification", checked: "2026-12-17" };

export const NAME_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const NAME_MAX = 64;
export const DESCRIPTION_MAX = 1024;
export const COMPATIBILITY_MAX = 500;
export const SKILL_MD_MAX_LINES = 500;
export const BODY_TOKEN_BUDGET = 5000;

// Claude Code accepts these extra frontmatter fields. Claude Code ignores unknown fields, but claude.ai uploads
// and the Skills API reject any field outside SPEC_FIELDS, so each one is a portability warning.
export const CLAUDE_CODE_FIELDS = new Set([
  "when_to_use", "argument-hint", "arguments", "disable-model-invocation", "user-invocable", "disallowed-tools",
  "model", "effort", "context", "agent", "background", "hooks", "paths", "shell",
]);
export const CLAUDE_CODE_SOURCE = { url: "https://code.claude.com/docs/en/skills", checked: "2026-12-17" };
export const CLAUDE_CODE_LISTING_MAX = 1536;

// Codex: description limit reported by the Codex skills page in a 2026-12-17 search result; the redirected
// build-skills page read the same day did not state it. Treated as a warning, not an error.
export const CODEX_DESCRIPTION_MAX = 500;
export const CODEX_SOURCE = { url: "https://learn.chatgpt.com/docs/build-skills", checked: "2026-12-17" };
export const OPENAI_YAML_KEYS = {
  interface: new Set(["display_name", "short_description", "icon_small", "icon_large", "brand_color", "default_prompt"]),
  policy: new Set(["allow_implicit_invocation"]),
  dependencies: new Set(["tools"]),
};

export const PLATFORMS = ["claude-code", "codex", "cursor", "agent-skills-generic"];
export const PLATFORM_STATUSES = ["verified", "partially-verified", "designed-not-tested", "unsupported"];
