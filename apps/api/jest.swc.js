// SWC transform shared by the unit and e2e Jest configs.
// Also compiles @pg-search/shared (ESM) to CommonJS, since Jest can't require ESM.
module.exports = [
  '@swc/jest',
  {
    jsc: {
      target: 'es2023',
      parser: { syntax: 'typescript', decorators: true },
      transform: { legacyDecorator: true, decoratorMetadata: true },
    },
    module: { type: 'commonjs' },
    sourceMaps: 'inline',
  },
];
