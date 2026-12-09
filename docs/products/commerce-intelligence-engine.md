# ZAR HORIZON Commerce Intelligence Engine

## Identity

The ZAR HORIZON Commerce Intelligence Engine is a standalone business application owned by Zar Horizon (Pty) Ltd.

## Purpose and scope

The product supports commerce research, product intelligence, and commercial operations. Its exclusive domain includes:

- product discovery and market research,
- trend and seasonal intelligence,
- customer and competitor research,
- supplier discovery and evaluation,
- deterministic product profitability and landed-cost calculations,
- opportunity scoring,
- Amazon marketplace intelligence,
- product listing preparation,
- inventory intelligence and sales performance,
- commerce forecasting and commercial decision support.

## Intended AI architecture

The intended central orchestrator is the **Chief Commerce Intelligence Agent**. Specialist agents, if implemented, must be limited to commerce research, evidence handling, evaluation, and commercial operations. They must not acquire capabilities or data from unrelated product domains.

A bounded Chief workflow and twelve commerce-specialist roles are implemented in the application. The worker uses Tavily search and page extraction with optional SearXNG retrieval, analyzes the retrieved evidence with a configured LLM, passes structured findings between specialists, persists their outputs and source-linked unverified evidence, and synthesizes a job result. Scheduled jobs also save a structured report before attempting configurable SMTP delivery. Deterministic financial scenarios and gated opportunity assessments are available for manually maintained products; innovation and merchandising roles can return source-indexed proposals. Research execution still requires the migrations, provider credentials, and worker credentials. This specification describes the product boundary, not a claim that the remaining product vision is active. See [current build status](../../BUILD_STATUS.md).

## Application boundary

The current application is the Next.js web app with server-side route handlers, Supabase Auth, and the Commerce Intelligence PostgreSQL schema. It has its own environment configuration and commerce migrations. It must not import or depend on unrelated applications, their services, authentication systems, agent definitions, prompts, tables, or environment variables.

## Trust and decision principles

- Distinguish verified facts, estimates, and assumptions.
- Preserve source evidence for research and supplier claims where available.
- Keep financial calculations deterministic and auditable.
- Require authenticated, owner-scoped access to commerce data.
- Do not present an unimplemented integration or agent as operational.
