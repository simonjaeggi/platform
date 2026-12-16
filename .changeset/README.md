# Changesets

Every change to a published package comes with a changeset: run `pnpm changeset`, pick the packages and the bump
(patch: fix, minor: new feature, major: breaking), and write one line for the changelog. On `main`, the release workflow
opens a "Version packages" PR; merging it publishes to npm.
