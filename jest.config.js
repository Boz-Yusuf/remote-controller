// Metro'nun kullandığı dönüştürücü. `expo` paketinin içinde geldiği için oradan bulunur.
const expoPreset = require.resolve('babel-preset-expo', {
  paths: [require.resolve('expo/package.json')],
});

/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/src'],
  testMatch: ['**/__tests__/**/*.test.ts'],
  transform: {
    '\\.[jt]sx?$': ['babel-jest', { presets: [expoPreset], babelrc: false, configFile: false }],
  },
};
