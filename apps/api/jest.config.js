// Unit tests: src/**/*.spec.ts
module.exports = {
  testEnvironment: 'node',
  rootDir: 'src',
  testRegex: '.*\\.spec\\.ts$',
  transform: { '^.+\\.(t|j)s$': require('./jest.swc') },
  transformIgnorePatterns: ['/node_modules/(?!@pg-search/)'],
};
