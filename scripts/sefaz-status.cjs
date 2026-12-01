"use strict";
const { readFileSync } = require("node:fs");
const { queryStatus } = require("../lib/fiscal/sefaz-status.cjs");
async function main() {
  const { SEFAZ_A1_PATH, SEFAZ_A1_PASSWORD, SEFAZ_UF, SEFAZ_MODEL } = process.env;
  if (!SEFAZ_A1_PATH || SEFAZ_A1_PASSWORD === undefined || !SEFAZ_UF || !SEFAZ_MODEL) {
    throw new Error("Configuração de homologação ausente.");
  }
  const pfx = readFileSync(SEFAZ_A1_PATH);
  try {
    const result = await queryStatus({ uf: SEFAZ_UF, model: SEFAZ_MODEL, pfx, passphrase: SEFAZ_A1_PASSWORD });
    console.log(JSON.stringify(result));
    if (!result.available) process.exitCode = 2;
  } finally { pfx.fill(0); }
}
main().catch(() => {
  // Do not print TLS errors, file paths or credentials.
  console.error("Consulta de homologação falhou. Confira certificado, senha, UF e conectividade.");
  process.exitCode = 1;
});
