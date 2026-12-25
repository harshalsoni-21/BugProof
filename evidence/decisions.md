# Initial decisions

- Workspace inspection found no existing project or Git history; starting from a clean baseline is appropriate.
- Node.js and npm are the available application toolchain. Python and Docker are unavailable in this environment.
- Use npm scripts because npm is installed; invoke `npm.cmd` in PowerShell where the script shim is blocked.
- Start with a modular monolith and local SQLite. This reduces setup work while preserving a path to PostgreSQL.
- Start with Chromium and Markdown reporting. Add other browsers and PDF after the real execution and evidence workflow is reliable.
- Do not enable arbitrary remote browser runs until protections apply to actual connections and redirects, not just the submitted URL.
- No model identifier or reasoning-effort metadata was exposed in this session context. Record those as unavailable rather than guessing.
