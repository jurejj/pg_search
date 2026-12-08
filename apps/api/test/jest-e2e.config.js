// E2E tests: test/**/*.e2e-spec.ts, against the pgsearch_test database.
module.exports = {
  testEnvironment: 'node',
  rootDir: '..',
  testRegex: 'test/.*\\.e2e-spec\\.ts$',
  transform: { '^.+\\.(t|j)s$': require('../jest.swc') },
  transformIgnorePatterns: ['/node_modules/(?!@pg-search/)'],
  globalSetup: '<rootDir>/test/global-setup.ts',
  setupFiles: ['<rootDir>/test/setup-env.ts'],
};
