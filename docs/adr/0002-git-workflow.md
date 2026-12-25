# ADR-0002: Use short-lived branches and Conventional Commits

- **Status:** accepted
- **Date:** 2026-04-21, revised 2026-12-24
- **Deciders:** Alan Salazar

## Context

`main` must stay in a state that builds and passes the tests. The history should
explain why a line exists without opening an issue tracker.

## Considered options

1. **Gitflow**: long-lived `develop` and `release` branches. It solves the
   maintenance of several released versions, which this project does not have.
2. **Trunk-based development**: branches that live for a few days and merge into
   `main` through a pull request.

## Decision

Option 2, with [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/).
Each commit has one responsibility, and its message names the behaviour or the
component that changes.

## Consequences

- CI runs on every pull request and on `main`.
- The `conventional-pre-commit` hook rejects messages that do not follow the
  format. The accepted types are listed in
  [`CONTRIBUTING.md`](../../CONTRIBUTING.md).
- A pull request that makes a significant technical decision includes an ADR.

## Links

- [Trunk-based development](https://trunkbaseddevelopment.com/)
