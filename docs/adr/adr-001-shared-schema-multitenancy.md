# ADR-001 — Shared database, shared schema, `tenantId` discriminator

**Status:** Accepted · 2026-08-16

## Context

Every clinic is a tenant. Their data must never be visible to another tenant. Three standard isolation models exist: database per tenant, collection per tenant, or a shared schema with a discriminator column.

## Decision

All tenants share one MongoDB database and the same collections, isolated by a `tenantId` field present on every tenant-scoped document.

## Alternatives considered

**Database per tenant.** Strongest isolation, and the obvious answer under a compliance mandate. Rejected because at hundreds of tenants it makes cross-tenant analytics awkward, schema migration a fan-out operation, and connection pooling genuinely painful — for a benefit no current requirement asks for.

**Collection per tenant.** Same migration problem with weaker isolation than the database-per-tenant option it imitates. No advantage over either alternative.

## Consequences

A missing `tenantId` filter is a data-breach-class bug rather than a cosmetic one. That risk is mitigated by four layers (see `prd.md` §7.4), of which the load-bearing two are the repository base class that injects `tenantId` into every query, and the blocking isolation test suite.

If an enterprise deal later demands physical isolation, the `tenantId` discriminator makes per-tenant extraction mechanical rather than a rewrite.
