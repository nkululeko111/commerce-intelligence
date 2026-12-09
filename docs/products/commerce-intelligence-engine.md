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

The agents and live AI orchestration are not currently implemented. This specification describes the product boundary, not a claim that those capabilities are active.

## Application boundary

The current application is the Next.js web app with server-side route handlers, Supabase Auth, and the Commerce Intelligence PostgreSQL schema. It has its own environment configuration and commerce migrations. It must not import or depend on unrelated applications, their services, authentication systems, agent definitions, prompts, tables, or environment variables.

## Trust and decision principles

- Distinguish verified facts, estimates, and assumptions.
- Preserve source evidence for research and supplier claims where available.
- Keep financial calculations deterministic and auditable.
- Require authenticated, owner-scoped access to commerce data.
- Do not present an unimplemented integration or agent as operational.
