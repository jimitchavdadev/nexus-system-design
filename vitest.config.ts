import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@nexus/db': resolve(__dirname, 'packages/db/src/index.ts'),
      '@nexus/shared-types': resolve(__dirname, 'packages/shared-types/src/index.ts'),
      '@nexus/observability': resolve(__dirname, 'packages/observability/src/index.ts'),
      '@nexus/cache': resolve(__dirname, 'packages/cache/src/index.ts'),
      '@nexus/resilience': resolve(__dirname, 'packages/resilience/src/index.ts'),
      '@nexus/ids': resolve(__dirname, 'packages/ids/src/index.ts'),
      '@nexus/event-schemas': resolve(__dirname, 'packages/event-schemas/src/index.ts'),
      '@nexus/labs/raft': resolve(__dirname, 'laboratories/consensus/raft-cluster.ts'),
      '@nexus/labs/election': resolve(__dirname, 'laboratories/consensus/leader-election.ts'),
      '@nexus/labs/crdt': resolve(__dirname, 'laboratories/distributed-systems/crdt.ts'),
      '@nexus/labs/quorum': resolve(__dirname, 'laboratories/distributed-systems/quorum-kv.ts'),
      '@nexus/sims/multi-region': resolve(__dirname, 'simulations/multi-region/three-region-sim.ts'),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    fileParallelism: false,
    testTimeout: 15000,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary'],
      reportsDirectory: 'data/generated/coverage',
      include: [
        'packages/*/src/**/*.ts',
        'services/*/src/**/*.ts',
        'laboratories/**/*.ts',
        'simulations/**/*.ts',
      ],
      exclude: ['**/server.ts', '**/cli.ts', '**/seed.ts', '**/dist/**'],
    },
  },
});
