.PHONY: setup db-init migrate seed dev-lite test-all lint storage-audit measure-resources db-backup db-restore-verify verify-tla verify-offline coverage clean-generated

SHELL := /usr/bin/env bash

setup:
	cp -n .env.example .env || true
	pnpm install

db-init:
	bash scripts/init-postgres.sh

migrate:
	pnpm --filter @nexus/db migrate:up

seed:
	pnpm --filter @nexus/core-commerce seed

dev-lite: storage-audit
	@echo "Starting NEXUS Profile A (Lightweight Native) on :8101 (API) & :3100 (Portal)..."
	pnpm --parallel --filter @nexus/core-commerce --filter @nexus/portal dev

lint:
	node scripts/check-line-limits.mjs
	node scripts/check-arch-fitness.mjs
	pnpm typecheck

test-all: lint storage-audit
	pnpm vitest run

storage-audit:
	bash scripts/storage-audit.sh

measure-resources:
	bash scripts/measure-resources.sh

db-backup:
	bash scripts/db-backup.sh

db-restore-verify:
	bash scripts/db-restore-verify.sh

verify-tla:
	bash scripts/verify-tla.sh

verify-offline:
	bash scripts/verify-offline.sh

coverage:
	pnpm vitest run --coverage

clean-generated:
	rm -rf data/generated/* coverage/ test-results/
