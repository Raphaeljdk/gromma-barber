export const CLUB_CONTRACT_MAX_BYTES = 3 * 1024 * 1024;
// The stored template is private and served only as a download. Never trust the browser MIME type.
export async function readClubContractFile(entry: FormDataEntryValue | null) {
  if (!entry || typeof entry === "string" || entry.size === 0) return null;
  if (entry.size > CLUB_CONTRACT_MAX_BYTES) throw new Error("Arquivo acima de 3 MB.");
  const content = new Uint8Array(await entry.arrayBuffer());
  const head = Buffer.from(content.subarray(0, 12));
  const format = head.subarray(0,5).toString("ascii") === "%PDF-" ? { type:"application/pdf", ext:"pdf" }
    : head[0]===0xff&&head[1]===0xd8&&head[2]===0xff ? {type:"image/jpeg",ext:"jpg"}
    : head.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])) ? {type:"image/png",ext:"png"}
    : head.subarray(0,4).toString("ascii")==="RIFF"&&head.subarray(8,12).toString("ascii")==="WEBP" ? {type:"image/webp",ext:"webp"}
    : null;
  if (!format) throw new Error("Selecione PDF, JPEG, PNG ou WebP.");
  const base = entry.name.replace(/\.[^.]*$/,"").normalize("NFKC").replace(/[^a-zA-Z0-9 _-]/g,"_").trim().slice(0,90) || "contrato";
  return {fileName:base+"."+format.ext, contentType:format.type, content, size:content.byteLength};
}
