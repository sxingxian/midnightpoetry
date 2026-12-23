import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { FlatCompat } from "@eslint/eslintrc";

const compat = new FlatCompat({ baseDirectory: dirname(fileURLToPath(import.meta.url)) });

const config = [
  { ignores: [".next/**", ".open-next/**", ".wrangler/**", "node_modules/**", "next-env.d.ts", "cloudflare-env.d.ts", "superior-niko/**"] },
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    rules: {
      "react/no-danger": "error",
    },
  },
  {
    // three.js scene code ported from the Blender prototypes: plain JavaScript in .ts files, typed at its edges (src/worlds/load.ts)
    files: ["src/worlds/**/*.ts"],
    rules: { "@typescript-eslint/ban-ts-comment": "off", "@typescript-eslint/no-unused-vars": "off", "prefer-const": "off", "no-var": "off", "@typescript-eslint/no-unused-expressions": "off" },
  },
];

export default config;
