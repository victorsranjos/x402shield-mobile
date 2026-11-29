const jestExpoPreset = require("jest-expo/jest-preset");

module.exports = {
  ...jestExpoPreset,
  testTimeout: 15000,
  setupFilesAfterEnv: ["<rootDir>/jest.setup.js"],
  testMatch: ["<rootDir>/__tests__/**/*.test.(ts|tsx)"],
  transform: {
    ...jestExpoPreset.transform,
    "\\.mjs$": [
      "babel-jest",
      { configFile: require.resolve("./babel.config.js") },
    ],
  },
  transformIgnorePatterns: [
    "node_modules/(?!((jest-)?react-native|@react-native(-community)?)|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|@solana/.*|@solana-mobile/.*|@coral-xyz/.*|@supabase/.*|@x402shield/.*|@noble/.*|superstruct|jayson|uuid|rpc-websockets)",
  ],
  moduleNameMapper: {
    ...(jestExpoPreset.moduleNameMapper || {}),
    "^@x402shield/shared$": "<rootDir>/../../packages/shared/dist/src/index.js",
    "^rpc-websockets$": "<rootDir>/../../node_modules/rpc-websockets/dist/index.cjs",
  },
};
