# Contributing to Floatam

Thank you for considering a contribution.

## The rules that matter most

1. **Match the formatting discipline.** `camelCase` variables; `CamelCase` functions, classes, file
   names and fixed-string dict keys; 2-space indentation; double-quoted strings; parentheses around
   every `if` condition; a period-terminated comment above each statement or logical block; no
   hard-wrapped lines.
2. **Zero runtime dependencies.** A pull request that adds a CDN reference, a bundled library, or a
   network request will be declined — the offline `file://` portability is the product.
3. **Keep every menu documented.** A new tool must appear in: the app's tool grid, the app's Tools
   menu, the command palette (automatic), `Docs/MenuReference.md`, and `FEATURE-MATRIX.md` (with its
   original-suite mapping or a "new tool" row).
4. **Verify before you push.** `python3 scripts/verify-suite.py` must finish 32/32 green.
5. **Honest limits.** If a feature degrades on some browser, the degradation must be visible in the
   UI and listed in `KNOWN-ISSUES.md` — silent failures are defects.

## The workflow

1. Fork, then branch from `main` (`FeatureYourIdea` or `FixYourBug`).
2. Make the change; update the docs pages it touches; bump `CHANGELOG.md` under an "Unreleased"
   heading if one exists, or propose the release note in your PR description.
3. Run the verification suite and attach the tail of its output to the PR.
4. Open the pull request with: what changed, why, the verification output, and any known limits.

## Reporting bugs

Open an issue with: the exact tool name, the browser and version, the OS, whether you ran the
portable/PWA/desktop flavor, the console output (F12), and what you expected versus what happened.
File problems (paths with brackets, spaces, non-ASCII characters) are worth reporting with the exact
file name.

## Licensing

By contributing, you agree your contribution is licensed under the repository's [MIT License](LICENSE).


## The gates

Run `python scripts/verify-suite.py` before every commit — the CI runs exactly that suite (syntax, wiring, docs-vs-code counts, changelog structure, version agreement, links, hygiene), plus `npm run build` for the tree validation.
