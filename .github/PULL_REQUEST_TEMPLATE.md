## What and why

<!-- What changes, and why. Link the issue: Closes #123 -->

## Checklist

- [ ] `pnpm verify` passes locally
- [ ] No framework imports and no `node:*` imports in `src/`
- [ ] New or changed behaviour has tests (bug fixes include a failing-first test)
- [ ] TSDoc updated for every touched export
- [ ] Changeset added (`pnpm changeset`) if the published package changes
- [ ] No new runtime dependency, or the reason is explained above
- [ ] Commits are signed and follow Conventional Commits

## Public API impact

- [ ] None
- [ ] Minor: new export or option
- [ ] Major: breaking change (migration notes in the changeset)
