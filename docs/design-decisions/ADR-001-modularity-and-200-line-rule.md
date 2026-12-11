# ADR-001: Modular Architecture, Cohesion Boundaries & 200-Line Guideline

> **Status:** Accepted  
> **Core Principle:** Optimize for **high cohesion, low coupling, clear module boundaries, and testability** — not artificial micro-fragmentation.

---

## 1. Revised File-Length Guideline

1. **Ordinary Application Source Cap (`<= 200 LOC`):** Ordinary hand-authored runtime source files (`.ts`, `.tsx`, `.go`, `.py`) are kept at or below 200 lines by organizing cleanly into cohesive layers.
2. **Explicit Exclusions:** The 200-line check **excludes**:
   - Generated code (`*.pb.go`, `*.generated.ts`, OpenAPI/GraphQL codegen)
   - Lockfiles (`pnpm-lock.yaml`, `go.sum`)
   - SQL migrations (`*.sql`), database seed files, and test fixtures/snapshots
   - Protocol Buffer / JSON Schema / TLA+ formal specification definitions (`*.proto`, `*.schema.json`, `*.tla`)
3. **Documented Cohesion Exceptions:** If splitting an inherently cohesive state machine, SQL query builder, or test suite below 200 lines would *harm* readability or introduce pointless indirection, a file may exceed 200 lines **only** with an explicit top-of-file justification:
   - `// @line-limit-exception: <concise technical rationale>` (hard safety ceiling: 350 lines unless generated).
   - `scripts/check-line-limits.sh` prints all exceptions in CI output for transparent review.

---

## 2. Architectural Boundary Fitness (Separate from Line Count)

Line count never enforces architecture on its own. Module boundaries inside the Core Commerce modular monolith and extracted services are enforced independently via automated **architecture fitness checks** (`scripts/check-arch-fitness.mjs`):
- Each bounded context exposes an explicit public facade (`index.ts` / `contracts/`).
- Context `A` **cannot** import `repositories/`, `domain/`, or internal tables of Context `B`.
- Cross-context database `JOIN`s are forbidden (`core` SQL linter / schema ownership tests).
- Shared cross-cutting primitives (`Result`, `AppError`, `Idempotency`, `CorrelationCtx`, `CircuitBreaker`) reside in `packages/*` without circular dependencies.
