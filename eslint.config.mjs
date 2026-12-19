import next from "eslint-config-next/core-web-vitals";
const config = [
 ...next,
 {ignores:[".next/**","node_modules/**","next-env.d.ts"]},
 {files:["tests/**/*.cjs"],rules:{"@next/next/no-assign-module-variable":"off"}}
];
export default config;
