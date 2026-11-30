import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["src/**/*.{js,jsx,ts,tsx}"],
    rules: {
      "no-restricted-syntax": ["error",
        { selector: "JSXOpeningElement[name.name='select'], JSXSelfClosingElement[name.name='select']", message: "PDC design: use AppleSelect/AppleMultiSelect; native select menus do not follow DESIGN_SYSTEM.md." },
        { selector: "JSXOpeningElement[name.name='input']:has(JSXAttribute[name.name='type'][value.value=/^(date|datetime-local|month|week)$/]), JSXSelfClosingElement[name.name='input']:has(JSXAttribute[name.name='type'][value.value=/^(date|datetime-local|month|week)$/])", message: "PDC design: use AppleDatePicker; native date menus do not follow DESIGN_SYSTEM.md." },
        { selector: "JSXOpeningElement[name.name='title'], JSXSelfClosingElement[name.name='title']", message: "PDC design: SVG title creates an unstyled native tooltip. Use ApplePopover role=tooltip with apple-tooltip." },
        { selector: "JSXOpeningElement[name.name=/^(svg|g|circle|path|line|rect|text)$/] > JSXAttribute[name.name='title'], JSXSelfClosingElement[name.name=/^(svg|g|circle|path|line|rect|text)$/] > JSXAttribute[name.name='title'], FunctionDeclaration[id.name='ScheduleGeneratorChart'] JSXAttribute[name.name='title']", message: "PDC design: native chart title tooltips are prohibited. Use the shared Apple tooltip surface." },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
