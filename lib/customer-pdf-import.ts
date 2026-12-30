export type ImportCustomer={name:string;phone:string;email:string;cpf:string;birthDate:string};
const empty=():ImportCustomer=>({name:"",phone:"",email:"",cpf:"",birthDate:""});
const normalized=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
const digits=(s:string)=>s.replace(/\D/g,"");
const nameOk=(s:string)=>s.length>=2&&s.length<=120&&/^[\p{L}][\p{L}\p{M} .'-]*$/u.test(s)&&!(/^(nome|cliente|clientes|total|pagina|relatorio|telefone|email|cpf|cadastro|gerado|data)(\b|$)/i.test(normalized(s)));
export function importIdentityKeys(row:ImportCustomer){
  const phone=digits(row.phone).replace(/^55(?=\d{10,11}$)/,"");
  return [row.cpf&&"cpf:"+digits(row.cpf),row.email&&"email:"+normalized(row.email),phone&&"phone:"+phone,"name:"+normalized(row.name).replace(/\s+/g," ")].filter(Boolean);
}
export function validateImportCustomer(raw:unknown):ImportCustomer|null{
  if(!raw||typeof raw!=="object")return null;
  const obj=raw as Record<string,unknown>;
  const row=empty();
  for(const k of Object.keys(row) as (keyof ImportCustomer)[]){
    if(typeof obj[k]!=="string")return null;
    row[k]=obj[k].trim();
  }
  if(!nameOk(row.name)||row.email.length>180||row.phone.length>40||row.cpf.length>14||row.birthDate.length>10)return null;
  if(row.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email))return null;
  if(row.phone&&!/^\d{10,13}$/.test(digits(row.phone)))return null;
  if(row.cpf&&!/^\d{11}$/.test(digits(row.cpf)))return null;
  if(row.cpf){const d=digits(row.cpf);if(/^(\d)\1{10}$/.test(d)||[9,10].some(n=>[...d.slice(0,n)].reduce((a,x,i)=>a+Number(x)*(n+1-i),0)*10%11%10!==Number(d[n])))return null;}
  if(row.birthDate){
    const d=new Date(row.birthDate+"T12:00:00Z");
    if(!/^\d{4}-\d{2}-\d{2}$/.test(row.birthDate)||!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==row.birthDate||d>new Date())return null;
  }
  return {...row,email:row.email.toLowerCase(),cpf:digits(row.cpf)};
}
function asField(s:string):keyof ImportCustomer|null{
  const f=normalized(s);
  if(/^(nome|cliente|nome completo)$/.test(f))return "name";
  if(/^(telefone|celular|whatsapp|fone|contato)$/.test(f))return "phone";
  if(/^(e-?mail)$/.test(f))return "email";
  if(f==="cpf")return "cpf";
  if(/^(nascimento|data de nascimento)$/.test(f))return "birthDate";
  return null;
}
function convert(field:keyof ImportCustomer,value:string){
  if(field==="birthDate"&&/^\d{2}\/\d{2}\/\d{4}$/.test(value))return value.split("/").reverse().join("-");
  return value==="-"||value==="—"?"":value;
}
/** Only candidate rows with a recognizable layout; never guess names from arbitrary text. */
export function parseCustomerPdfRows(lines:string[]){
  const rows:ImportCustomer[]=[];let current=empty();let columns:(keyof ImportCustomer|null)[]=[];
  const flush=()=>{if(nameOk(current.name))rows.push(current);current=empty();};
  for(const raw of lines){
    const line=raw.trim();if(!line)continue;
    const label=line.match(/^(nome(?: completo)?|cliente|telefone|celular|whatsapp|fone|e-?mail|cpf|(?:data de )?nascimento)\s*:\s*(.*)$/i);
    if(label){const field=asField(label[1]);if(field){if(field==="name")flush();current[field]=convert(field,label[2].trim());}continue;}
    const parts=line.includes("|")?line.split("|").map(s=>s.trim()):line.split(/\t+| {2,}/).map(s=>s.trim());
    if(parts.length<2)continue;
    if(asField(parts[0])==="name"&&parts.slice(1).some(p=>asField(p))){flush();columns=parts.map(asField);continue;}
    if(!nameOk(parts[0]))continue;
    const row=empty();row.name=parts[0];
    if(columns.length&&parts.length===columns.length){
      columns.forEach((f,i)=>{if(f)row[f]=convert(f,parts[i]);});
    }else if(line.includes("|")){
      // Conventional Gromma export: name | phone | email.
      if(parts.length!==3||parts[1]&&!/^[+()\d .-]+$/.test(parts[1])||parts[2]&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(parts[2]))continue;
      row.phone=parts[1];row.email=parts[2];
    }else continue;
    flush();rows.push(row);
  }
  flush();
  return rows;
}
