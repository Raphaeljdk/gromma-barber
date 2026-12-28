// Editable accounting draft; values are not tax calculations or an XML generator.
// Each operation/item may need its own rule. Never use these fields as unconditional defaults.
type Field={key:string;label:string;kind?:"rate"|"flag"|"code"|"text";max?:number;pattern?:string;hint?:string};
type Group={title:string;description:string;fields:Field[]};
export const TAX_GROUPS:Group[]=[
 {title:"Natureza da operação (NFC-e)",description:"Perfil de venda de mercadorias. A contabilidade deve definir as regras por produto e operação.",fields:[
 {key:"operationCode",label:"Código interno da operação (TME)",kind:"code",max:12},{key:"operationName",label:"Nome da operação",max:90},{key:"operationNature",label:"Natureza da operação",max:60},{key:"cfop",label:"CFOP",kind:"code",pattern:"[0-9]{4}",max:4},{key:"crt",label:"CRT do emitente",kind:"code",pattern:"[1-4]",max:1},{key:"seriesNfce",label:"Série NFC-e",kind:"code",pattern:"[0-9]{1,3}",max:3},{key:"origin",label:"Origem da mercadoria",kind:"code",pattern:"[0-8]",max:1},{key:"ncm",label:"NCM de referência (por produto)",kind:"code",pattern:"[0-9]{8}",max:8},{key:"cest",label:"CEST (quando aplicável)",kind:"code",pattern:"[0-9]{7}",max:7},{key:"unit",label:"Unidade comercial/tributável",max:6},{key:"benefit",label:"Código de benefício fiscal (cBenef)",kind:"code",max:15}]},
 {title:"ICMS, substituição tributária e FCP",description:"Preencher somente conforme regime, UF e operação. Não ativamos cálculo por padrão.",fields:[
 {key:"icmsCst",label:"CST ICMS",kind:"code",pattern:"[0-9]{2}",max:2},{key:"csosn",label:"CSOSN (Simples Nacional)",kind:"code",pattern:"[0-9]{3}",max:3},{key:"icmsBaseMode",label:"Modalidade de base ICMS",kind:"code",max:2},{key:"icmsRate",label:"Alíquota ICMS (%)",kind:"rate"},{key:"icmsReduction",label:"Redução base ICMS (%)",kind:"rate"},{key:"icmsCredit",label:"Crédito ICMS (%)",kind:"rate"},{key:"icmsStMode",label:"Modalidade base ICMS-ST",kind:"code",max:2},{key:"icmsStRate",label:"Alíquota ICMS-ST (%)",kind:"rate"},{key:"mva",label:"MVA ICMS-ST (%)",kind:"rate"},{key:"icmsStReduction",label:"Redução base ICMS-ST (%)",kind:"rate"},{key:"fcpRate",label:"FCP (%)",kind:"rate"},{key:"fcpStRate",label:"FCP-ST (%)",kind:"rate"},{key:"difal",label:"DIFAL (quando aplicável)",kind:"flag"}]},
 {title:"IPI, PIS e COFINS",description:"Códigos e alíquotas de referência; retenções e bases dependem do enquadramento.",fields:[
 {key:"ipiCst",label:"CST IPI",kind:"code",pattern:"[0-9]{2}",max:2},{key:"ipiEnq",label:"Enquadramento IPI",kind:"code",pattern:"[0-9]{3}",max:3},{key:"ipiRate",label:"Alíquota IPI (%)",kind:"rate"},{key:"pisCst",label:"CST PIS",kind:"code",pattern:"[0-9]{2}",max:2},{key:"pisNature",label:"Natureza da receita PIS",kind:"code",max:12},{key:"pisRate",label:"Alíquota PIS (%)",kind:"rate"},{key:"cofinsCst",label:"CST COFINS",kind:"code",pattern:"[0-9]{2}",max:2},{key:"cofinsNature",label:"Natureza da receita COFINS",kind:"code",max:12},{key:"cofinsRate",label:"Alíquota COFINS (%)",kind:"rate"},{key:"pisBase",label:"Regra de base PIS/COFINS",max:60},{key:"pisRetention",label:"Retenção PIS (%)",kind:"rate"},{key:"cofinsRetention",label:"Retenção COFINS (%)",kind:"rate"},{key:"csllRetention",label:"Retenção CSLL (%)",kind:"rate"},{key:"irrfRetention",label:"Retenção IRRF (%)",kind:"rate"},{key:"inssRetention",label:"Retenção INSS (%)",kind:"rate"}]},
 {title:"NFS-e e ISS",description:"Serviços e regras da prefeitura/padrão nacional; o código de serviço e NBS estão acima.",fields:[
 {key:"municipalServiceCode",label:"Código municipal do serviço",kind:"code",max:30},{key:"nationalServiceCode",label:"Código nacional de tributação",kind:"code",max:12},{key:"cnae",label:"CNAE (atividade)",kind:"code",pattern:"[0-9]{7}",max:7},{key:"issIncidence",label:"Município de incidência (IBGE)",kind:"code",pattern:"[0-9]{7}",max:7},{key:"issRate",label:"Alíquota ISS (%)",kind:"rate"},{key:"issRetained",label:"ISS retido",kind:"flag"},{key:"issTaxation",label:"Tributação / exigibilidade ISS",max:40},{key:"specialRegime",label:"Regime especial de tributação",max:40},{key:"seriesDps",label:"Série DPS/RPS",kind:"code",max:10},{key:"serviceDescription",label:"Descrição padrão do serviço",max:180}]},
 {title:"Reforma tributária – IBS, CBS e IS",description:"Campos de referência sujeitos à versão do leiaute e vigência; não constituem cálculo ou enquadramento.",fields:[
 {key:"ibsCbsCst",label:"CST IBS/CBS",kind:"code",pattern:"[0-9]{3}",max:3},{key:"cClassTrib",label:"Classificação tributária (cClassTrib)",kind:"code",pattern:"[0-9]{6}",max:6},{key:"ibsStateRate",label:"Alíquota IBS estadual (%)",kind:"rate"},{key:"ibsCityRate",label:"Alíquota IBS municipal (%)",kind:"rate"},{key:"cbsRate",label:"Alíquota CBS (%)",kind:"rate"},{key:"ibsReduction",label:"Redução IBS (%)",kind:"rate"},{key:"cbsReduction",label:"Redução CBS (%)",kind:"rate"},{key:"operationIndicator",label:"Indicador de operação NFS-e (cIndOp)",kind:"code",max:12},{key:"isCst",label:"CST imposto seletivo (se aplicável)",kind:"code",max:4},{key:"isClass",label:"Classificação trib. IS (se aplicável)",kind:"code",max:10},{key:"isRate",label:"Alíquota IS (%)",kind:"rate"}]},
 {title:"Outros dados",description:"Campos contábeis de referência. Não alteram estoque, caixa ou contabilidade ao salvar o rascunho.",fields:[
 {key:"accountingAccount",label:"Conta contábil",max:40},{key:"returnOperation",label:"CFOP de devolução (se aplicável)",kind:"code",pattern:"[0-9]{4}",max:4},{key:"taxMessage",label:"Informações complementares",max:300},{key:"fiscalReview",label:"Observações do contador",max:300}]},
];
export type FiscalTaxDraft=Record<string,string>;
export function parseFiscalTaxDraft(form:FormData):FiscalTaxDraft {
 const result:FiscalTaxDraft={};
 for(const group of TAX_GROUPS) for(const f of group.fields){
  const raw=form.get("tax_"+f.key);
  if(raw===null||raw==="")continue;
  if(typeof raw!=="string"||raw.length>(f.max??(f.kind==="rate"?12:120))||/[\x00-\x1f<>]/.test(raw))throw Error("tributação");
  const value=raw.trim();if(!value)continue;
  if(f.pattern&&!new RegExp("^(?:"+f.pattern+")$").test(value))throw Error("tributação");
  if(f.kind==="rate"&&(!/^\d{1,3}(?:[.,]\d{1,4})?$/.test(value)||Number(value.replace(",","."))>(f.key==="mva"?999.9999:100)))throw Error("tributação");
  if(f.kind==="flag"&&!["SIM","NAO"].includes(value))throw Error("tributação");
  result[f.key]=value;
 }
 return result;
}
export const XML_CHECKLIST=[
 "Identificação do documento: modelo, versão do leiaute, ambiente, série, número, data e município/UF conforme autorizador.",
 "Emitente: CNPJ, razão social, endereço, inscrições e regime tributário conforme cadastro oficial.",
 "Destinatário ou tomador: identificação, endereço e município quando exigidos. Não preencher com dados fictícios.",
 "Itens: descrição, código, quantidade, unidade, valores, descontos, classificação fiscal por produto/serviço, GTIN quando aplicável, unidades comercial e tributável, origem e tributos aplicáveis.",
 "Totais, pagamentos, descontos, bases e retenções calculados e conciliados com a comanda e o caixa.",
 "Certificado válido, assinatura, credenciamento, CSC/QR Code da NFC-e quando exigidos; segredos não ficam neste rascunho.",
 "Validação XSD e regras de negócio vigentes para UF/município, antes do envio; retorno, protocolo e tratamento de rejeição.",
];
