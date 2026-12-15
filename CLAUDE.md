# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Build & Check Commands

```bash
pnpm build                # Build all gadgets to dist/
pnpm test                 # Run Vitest tooling tests
pnpm lint                 # oxlint + Stylelint
pnpm lint:js              # oxlint only
pnpm lint:css             # Stylelint only
pnpm lint:fix             # Auto-fix
pnpm fmt                  # Format code with oxfmt
pnpm fmt:check            # Check formatting without writing files
```

`pnpm build` type-checks the project, discovers the entries under `src/gadgets/`, and builds each gadget in memory. Once all builds succeed, it validates and replaces `dist/` while holding a publish lock. Scripts produce `<GadgetName>.min.js` IIFEs and sourcemaps. Style-only entries produce `<GadgetName>.min.css`. CI checks that the tracked artifacts match the build.

## Project Structure

See [CONTRIBUTING.md](CONTRIBUTING.md) for the gadget layout and contribution workflow. Gadget entries are single `index.ts`, `index.tsx`, or `index.scss` files in `src/gadgets/<GadgetName>/`; the directory name determines the artifact name.

## Code Standards

- **Language**: TypeScript (strict)
- **Module format**: ESM, built as IIFE
- **Indentation**: 4 spaces for source, 2 for JSON and YAML, LF line endings
- **Quotes/Semicolons**: Single quotes, semicolons required
- **Braces**: braces required for all control structures (`if`/`else`/`for`/`while`/`do`), no brace-less single-line bodies — enforced by `curly: ['error', 'all']`
- **Package manager**: pnpm
- **JSX**: Preact (`jsxImportSource: preact`)
- **Path alias**: `@/` → `src/`
- **Linter**: oxlint (`oxlint.config.ts`, extending `@saoutax/config/oxlint`, plus `react` plugin, MediaWiki globals `$`/`mw`/`OO`, `typescript/no-floating-promises`, `typescript/no-misused-promises`, and `import/no-unassigned-import` allowing `**/*.scss`/`**/*.css`). Formatting rules are intentionally not linted — oxfmt owns them. Type-aware linting is on via `oxlint-tsgolint`; `pnpm build` still runs `tsc` for type checking. `pnpm lint:js` covers the whole repo (`src/`, `scripts/`, `tests/`, and root `*.config.ts`). Avoid `{{` inside JSDoc descriptions — oxlint's jsdoc parser fails to read the tags of a block containing it
- **Formatter**: oxfmt (`oxfmt.config.ts`, extending `@saoutax/config/oxfmt`: tabWidth 4, printWidth 100, singleQuote, semi, trailingComma all, arrowParens avoid, endOfLine lf, final newline required, sortImports enabled) — use `pnpm fmt:check` to run the same check as CI
- **TypeScript strict options**: `tsconfig.base.json` extends `@saoutax/config/tsconfig` (`strict`, `noUncheckedIndexedAccess`, `noImplicitOverride`, `erasableSyntaxOnly`, `verbatimModuleSyntax`, `isolatedModules`) with `moduleResolution: Bundler` and `composite: true`; `tsconfig.json` references `tsconfig.app.json` and `tsconfig.node.json`

## Gadget Architecture Conventions

1. Use the index entry convention described in CONTRIBUTING.md
2. Each gadget is a self-executing IIFE with an early-return guard clause using `mw.config.get()`
3. Use `mw.util.addPortletLink()` or jQuery to add UI entry points
4. Use `api.get`, `api.post` and `api.postWithToken` from `@/shared/api` for MediaWiki API calls. Pass the response type as the generic argument; those types come from `types-mediawiki-response` (`ApiQueryResponse`, `ApiParseResponse`, `ApiEditResponse`, …), and site-private responses live in `src/types/moegirl/mediawiki-response.d.ts`. The wrappers inject `formatversion: 2` by default, so call sites must not repeat it
5. Keep complex initialization and helpers in focused files alongside the entry; group components when useful
6. Import shared MediaWiki helpers by module from `@/shared/` and keep gadget-specific helpers in the gadget directory.
7. Preact components in `components/`, mounted via `render()`
8. Style-only gadgets (e.g. DisambigLinks) use `index.scss` as the entry point
9. Global MediaWiki types come from `types-mediawiki`, wired up through the `types` field in `tsconfig.app.json`
10. `tsconfig.json` enables `strict` + `noUncheckedIndexedAccess` — watch type safety
