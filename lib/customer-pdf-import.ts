export type ImportCustomer={name:string;phone:string;email:string;cpf:string;birthDate:string;address?:string};
const empty=():ImportCustomer=>({name:"",phone:"",email:"",cpf:"",birthDate:"",address:""});
const normalized=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
const digits=(s:string)=>s.replace(/\D/g,"");
const nameOk=(s:string)=>s.length>=2&&s.length<=120&&/\p{L}/u.test(s)&&!/[\u0000-\u001f\u007f]/.test(s)&&!(/^(nome|cliente|clientes|total|pagina|relatorio|telefone|email|cpf|cadastro|gerado|data)(\b|$)/i.test(normalized(s)));
export function importIdentityKeys(row:ImportCustomer){
  const phone=digits(row.phone).replace(/^55(?=\d{10,11}$)/,"");
  const name=normalized(row.name).replace(/\s+/g," ");
  const email=normalized(row.email);
  return [row.cpf&&"cpf:"+digits(row.cpf),email&&"name-email:"+name+":"+email,phone&&"name-phone:"+name+":"+phone,
    row.birthDate&&"name-birth:"+name+":"+row.birthDate,!email&&!phone&&!row.cpf&&!row.birthDate&&"name-only:"+name].filter(Boolean);
}
export function validateImportCustomer(raw:unknown):ImportCustomer|null{
  if(!raw||typeof raw!=="object")return null;
  const obj=raw as Record<string,unknown>;
  const row=empty();
  for(const k of Object.keys(row) as (keyof ImportCustomer)[]){
    if(k==="address"&&obj[k]===undefined)continue;
    if(typeof obj[k]!=="string")return null;
    row[k]=(obj[k] as string).trim();
  }
  if(!nameOk(row.name)||row.email.length>180||row.phone.length>40||row.cpf.length>14||row.birthDate.length>10||(row.address??"").length>500)return null;
  if(row.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email))return null;
  if(row.phone&&!/^\d{10,13}$/.test(digits(row.phone)))return null;
  if(row.cpf&&!/^\d{11}$/.test(digits(row.cpf)))return null;
  if(row.cpf){const d=digits(row.cpf);if(/^(\d)\1{10}$/.test(d)||[9,10].some(n=>[...d.slice(0,n)].reduce((a,x,i)=>a+Number(x)*(n+1-i),0)*10%11%10!==Number(d[n])))return null;}
  if(row.birthDate){
    const d=new Date(row.birthDate+"T12:00:00Z");
    if(!/^\d{4}-\d{2}-\d{2}$/.test(row.birthDate)||!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==row.birthDate||d>new Date()||d.getUTCFullYear()<1901)return null;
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
  return /^(?:-|—|N\/A|#+)$/i.test(value)?"":value;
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

export const MAX_IMPORT_CUSTOMERS=2500;
type ImportPreview={rows:ImportCustomer[];invalidFields:number;invalidNames:number};
const clean=(v:unknown)=>String(v??"").trim().replace(/^(?:N\/A|NULL|#+|—|-)$/i,"");
const dateValue=(v:unknown)=>v instanceof Date&&Number.isFinite(v.getTime())?v.toISOString().slice(0,10):convert("birthDate",clean(v));
function candidate(fields:Record<string,unknown>, result:ImportPreview){
  const row=empty();
  row.name=clean(fields.name).replace(/\s*-\s*COMPLETE O CADASTRO IMEDIATAMENTE$/i,"").trim();
  if(!nameOk(row.name)){result.invalidNames++;return;}
  row.address=clean(fields.address).slice(0,500);
  for(const key of ["phone","email","cpf","birthDate"] as const){
    const value=key==="birthDate"?dateValue(fields[key]):clean(fields[key]);
    if(!value)continue;
    const check=validateImportCustomer({...row,[key]:value});
    if(check)row[key]=check[key];else result.invalidFields++;
  }
  result.rows.push(row);
}
const resultEmpty=():ImportPreview=>({rows:[],invalidFields:0,invalidNames:0});
/** Maps headers, including exports with an ID preceding the customer name. */
export function parseCustomerTable(matrix:unknown[][]):ImportPreview{
  const result=resultEmpty();
  const headerIndex=matrix.findIndex(row=>row.some(c=>asField(clean(c))==="name")&&row.some(c=>["phone","email","cpf"].includes(asField(clean(c))??"")));
  if(headerIndex<0)return result;
  const header=matrix[headerIndex].map(c=>normalized(clean(c)));
  for(const values of matrix.slice(headerIndex+1)){
    if(!values.some(v=>clean(v)))continue;
    const fields:Record<string,unknown>={};
    header.forEach((h,i)=>{const field=asField(h);if(field)fields[field]=values[i];});
    const address=["logradouro","numero","bairro","cidade","uf"].map(h=>clean(values[header.indexOf(h)])).filter(v=>v&&!v.includes("@"));
    fields.address=address.join(", ")||clean(values[header.indexOf("endereco")]);
    candidate(fields,result);
    if(result.rows.length>MAX_IMPORT_CUSTOMERS)break;
  }
  return result;
}
export type PdfCustomerCell={x:number;y:number;text:string;width:number};
/** Excel printouts can overlap columns visually. The PDF text coordinates still identify each cell. */
export function parsePositionedCustomerPdf(pages:PdfCustomerCell[][]):ImportPreview|null{
  const result=resultEmpty();
  let columns:{x:number;field:keyof ImportCustomer|"id"|"street"|"district"|"number"|"state"|"city"}[]=[];
  for(const page of pages){
    const groups=new Map<number,PdfCustomerCell[]>();
    for(const cell of page){const y=Math.round(cell.y/3)*3;const cells=groups.get(y)??[];cells.push(cell);groups.set(y,cells);}
    for(const [,cells] of [...groups].sort(([a],[b])=>b-a)){
      const header=cells.find(c=>normalized(c.text)==="id");
      // A horizontal print continuation without the ID/name columns cannot be safely joined.
      if(columns.length&&cells.some(c=>normalized(c.text)==="cidade")&&cells.some(c=>asField(c.text)==="birthDate")&&!header){return result;}
      if(header&&cells.some(c=>asField(c.text)==="name")){
        columns=cells.flatMap(c=>{
          const h=normalized(c.text);
          const field=asField(h)??({id:"id",logradouro:"street",bairro:"district",numero:"number",uf:"state",cidade:"city"} as const)[h as "id"];
          return field?[{x:c.x,field}]:[];
        }).sort((a,b)=>a.x-b.x);
        continue;
      }
      if(!columns.length)continue;
      const id=columns.find(c=>c.field==="id")!;
      if(!cells.some(c=>c.x>=id.x-3&&c.x<id.x+30&&/^\d{5,12}$/.test(c.text.trim())))continue;
      const fields:Record<string,unknown>={};
      for(const c of cells){
        const col=columns.find(k=>Math.abs(k.x-c.x)<4)??columns.find((k,i)=>k.field==="number"&&c.x>=k.x&&c.x<(columns[i+1]?.x??k.x+45)&&/^\d+$/.test(c.text.trim()));
        if(col&&col.field!=="id")fields[col.field]=[fields[col.field],c.text].filter(Boolean).join(" ");
      }
      fields.address=[fields.street,fields.number,fields.district,fields.city,fields.state].map(clean).filter(v=>v&&!v.includes("@")).join(", ");
      candidate(fields,result);
      if(result.rows.length>MAX_IMPORT_CUSTOMERS)return result;
    }
  }
  return columns.length?result:null;
}
