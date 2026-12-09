# CI and release management

## Current CI

The repository workflow checks the web application with formatting, linting, type checking, tests, and a production build. It does not deploy the application or apply database migrations.

## Release principles

1. Review changes before merge.
2. Require the relevant CI checks to pass.
3. Keep deployment credentials in the deployment platform's secret store.
4. Require explicit approval for production changes.
5. Verify application health after an approved release.

This repository does not claim to have an operational production release pipeline.
