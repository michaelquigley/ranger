---
title: feed Ranger CI builds to Push
state: pending
created: 2026-12-22
since: 2026-12-22
kind: story
blocked_on:
  - push:shared-ci-archive-script-for-push-feed
---

Have GitHub Actions produce a Ranger build that `push feed` can install unchanged. Use Push's [shared archive helper](https://github.com/michaelquigley/push/blob/main/docs/future/roadmap/shared-ci-archive-script-for-push-feed.md) once published. Keep the existing `make push` route available.

## Ranger

In `.github/workflows/ci.yml`, keep the tests, frontend build, headless check and Linux amd64 stamp. Pin the Push scripts to a release with the helper. Package the stamped binary with `_push/ci/archive.sh ./ranger CHANGELOG.md docs/current` using the published interface. Check the [feed contract](https://github.com/michaelquigley/push/blob/main/docs/current/feed.md). The archive root holds `ranger` and `build.json`. The record gives the stamped version, full Ranger commit, full GitHub ref and `linux/amd64` target.

Build pull requests and branches as usual. Upload `ranger-linux-amd64.tar.gz` as `ranger-linux-amd64` only for pushes to `refs/heads/main` or `refs/tags/v*`, excluding deletions. Replace the artifact on reruns. In particular, a push to the **branch** `v2` must leave no feed artifact. GitHub lists it under the same name as a possible tag, and a mismatched ref stops the poll.

For a version tag, attach the same bytes to the draft as `ranger-<tag>-linux-amd64.tar.gz`. Check a branch build, a main build and a tag build. Compare the installed executable with the one in the archive.

## First pickup

After a compatible push to `main` or a version tag, have push-hq add `michaelquigley/ranger`, workflow `ci.yml`, binary `ranger`, with a separate CI entry such as `ranger-ci`. Confirm the depot has that run before pointing a machine at it. A release feed can wait for a compatible published release.
