// Jest unit-test configuration for the Kicks monorepo (docs/testing.md).
// Every workspace is native ESM ("type": "module"), so ts-jest compiles TypeScript
// to ESM and Jest runs with Node's --experimental-vm-modules flag (see the
// root "test" script). Tests import `describe`, `expect`, `jest` etc. from
// '@jest/globals'. Unit tests are `*.test.ts` files placed next to the code
// they test.
import tsJest from 'ts-jest';

/**
 * Settings shared by every workspace project.
 * @param {string} tsconfig Path to the workspace tsconfig that ts-jest compiles with.
 * @returns {import('jest').Config}
 */
function workspaceProject(tsconfig) {
  return {
    ...tsJest.createDefaultEsmPreset({ tsconfig }),
    testEnvironment: 'node',
    // Keep tests independent: reset mock calls and implementations between tests.
    clearMocks: true,
    restoreMocks: true,
  };
}

/** Maps the NodeNext-style `./file.js` specifiers used in source to the `.ts` file. */
const relativeJsExtension = { '^(\\.{1,2}/.*)\\.js$': '$1' };

/** Resolves `@kicks/shared` to its TypeScript source, as dev and typecheck already do. */
const sharedSource = { '^@kicks/shared$': '<rootDir>/../shared/src/index.ts' };

/** @type {import('jest').Config} */
const config = {
  projects: [
    {
      ...workspaceProject('<rootDir>/tsconfig.json'),
      displayName: 'shared',
      rootDir: '<rootDir>/shared',
      testMatch: ['<rootDir>/src/**/*.test.ts'],
      moduleNameMapper: { ...relativeJsExtension },
    },
    {
      ...workspaceProject('<rootDir>/tsconfig.json'),
      displayName: 'server',
      rootDir: '<rootDir>/server',
      testMatch: ['<rootDir>/src/**/*.test.ts'],
      moduleNameMapper: { ...sharedSource, ...relativeJsExtension },
    },
    {
      ...workspaceProject('<rootDir>/tsconfig.app.json'),
      displayName: 'client',
      rootDir: '<rootDir>/client',
      testMatch: ['<rootDir>/src/**/*.test.ts'],
      moduleNameMapper: {
        ...sharedSource,
        '^@/(.*)$': '<rootDir>/src/$1',
        ...relativeJsExtension,
      },
    },
  ],
};

export default config;
