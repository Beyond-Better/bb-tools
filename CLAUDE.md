# bb-tools

`@beyondbetter/tools`, published to JSR. Framework guidelines: [GUIDELINES.md](GUIDELINES.md).
Keeping the types in step with bb-saas: [docs/keeping-in-sync.md](docs/keeping-in-sync.md).

## Release

Work lands on `develop`; `main` only receives release PRs. **Pushing a `v*.*.*` tag publishes to
JSR**, and a published version can't be replaced. There is no changelog or GitHub release; the PR
body is the release note.

1. **Review what ships:** `git fetch --tags origin`, then `git log origin/main..develop`. Local
   `develop` is often ahead of origin with unpushed work, all of which goes out.
2. **Pick the version.** Additive changes have been patch bumps (0.2.1, 0.2.2, 0.2.4).
3. **Bump:** edit `version` in `deno.jsonc`, then
   `deno task update-version && deno fmt shared/version.ts`. The script's output fails
   `deno fmt --check` until formatted.
4. **Check:** `deno fmt --check`, `deno task lint`, `deno task check`, `deno task test`,
   `deno publish --dry-run --allow-dirty`. CI does not run the tests, so run them here.
5. **Commit** `deno.jsonc` and `shared/version.ts` as `Release vX.Y.Z`, and push to `develop`.
6. **PR** `develop` → `main`, titled `Release vX.Y.Z`, summarising the changes for plugin authors.
   When CI passes, merge with a merge commit (not squash).
7. **Tag the merge commit on `main`:** `git tag -a vX.Y.Z -m vX.Y.Z <merge-sha>`, then
   `git push origin vX.Y.Z`.
8. **Verify:** the "Publish to JSR" run succeeds and `https://jsr.io/@beyondbetter/tools/meta.json`
   shows the new `latest`. Try what changed from the published package. Deno refuses versions less
   than 24 hours old by default; pass `--min-dep-age=0` for this test.
9. **Level the branches:** fast-forward `develop` to `main`, locally and on origin.

In a Claude Code sandbox, git over SSH fails with `Permission denied (publickey)` because the keys
are hidden; those commands need to run outside the sandbox.
