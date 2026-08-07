import tseslint from "typescript-eslint";
import nextPlugin from "@next/eslint-plugin-next";

export function makeConfig() {
  return tseslint.config(
    { ignores: [".next/**", "dist/**", "node_modules/**", "*.gen.*", "next-env.d.ts"] },
    ...tseslint.configs.recommended,
    {
      files: ["**/*.{ts,tsx}"],
      plugins: { "@next/next": nextPlugin },
      rules: {
        ...nextPlugin.configs.recommended.rules,
        ...nextPlugin.configs["core-web-vitals"].rules,
        "@typescript-eslint/no-explicit-any": "off",
        "@typescript-eslint/no-unused-vars": ["warn", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }]
      }
    }
  );
}
