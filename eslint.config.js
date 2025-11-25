export default [
  {
    ignores: [
      "node_modules/**",
      "export/**",
      "archive/**",
      "data/**",
      "*.zip",
      "*.log"
    ]
  },
  {
    files: ["**/*.js"],
    languageOptions: {
      ecmaVersion: 2021,
      sourceType: "module"
    },
    rules: {
      "no-unused-vars": ["warn", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
      quotes: ["warn", "double", { avoidEscape: true }],
      semi: ["warn", "always"]
    }
  }
];
