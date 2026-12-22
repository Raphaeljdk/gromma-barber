const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),ts=require("typescript");
const root=path.resolve(__dirname,".."),read=p=>fs.readFileSync(path.join(root,p),"utf8"),mod={exports:{}};
new Function("module","exports",ts.transpileModule(read("lib/totem-config.ts"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(mod,mod.exports);
test("Totem: config por filial e token revogável sem alterar workspace",()=>{const {readTotems,totemRoot,validRequestDay}=mod.exports,c={token:"a".repeat(64),enabled:true,name:"Loja",welcome:"Olá",logo:"",accent:"#112233",background:"#ffffff",text:"#000000"};const root=totemRoot({operations:{test:true}},"unit1",c);assert.deepEqual(root.operations,{test:true});assert.equal(readTotems(root).unit1.token,c.token);assert.equal(readTotems(totemRoot(root,"unit1",{...c,token:"b".repeat(64)})).unit1.token,"b".repeat(64));assert.equal(validRequestDay("2026-02-30","2026-02-01"),false);});
test("Totem público confirma agendamento e protege acesso",()=>{const page=read("app/totem/[tenant]/[unit]/[token]/page.tsx"),action=read("lib/totem-booking.ts"),server=read("app/totem/[tenant]/[unit]/[token]/actions.ts");assert.doesNotMatch(page,/customers:|appointments:/);assert.match(action,/cfg.token!==token/);assert.match(action,/appointment.create/);assert.match(action,/status:"CONFIRMED"/);assert.match(server,/isolationLevel:"Serializable"/);assert.doesNotMatch(action,/ws.waitlist.push/);});
test("Logo, posição e tamanho são preservados por filial",()=>{const c={token:"a".repeat(64),enabled:true,name:"Loja",welcome:"Olá",logo:"data:image/png;base64,YQ==",accent:"#123456",background:"#ffffff",text:"#000000",logoPosition:"right",logoSize:150};const saved=mod.exports.readTotems(mod.exports.totemRoot({},"u",c)).u;assert.equal(saved.logo,c.logo);assert.equal(saved.logoPosition,"right");assert.equal(saved.logoSize,150);assert.equal(saved.accent,"#123456");});

test("Gradiente, superfícies e cores são persistidos sem alterar configurações antigas",()=>{const {readTotems,totemRoot,totemBackground,totemAppearance}=mod.exports,c={token:"a".repeat(64),enabled:true,name:"Loja",welcome:"Olá",logo:"",accent:"#abcd12",background:"#123456",text:"#ffffff",backgroundMode:"gradient",backgroundEnd:"#654321",gradientAngle:225,surface:"#345678",buttonText:"#111111"};const root=totemRoot({operations:{keep:true}},"u",c),saved=readTotems(root).u;assert.deepEqual(root.operations,{keep:true});assert.equal(saved.backgroundMode,"gradient");assert.equal(saved.surface,"#345678");assert.equal(saved.buttonText,"#111111");assert.equal(totemBackground(saved),"linear-gradient(225deg, #123456 0%, #654321 100%)");assert.equal(totemBackground({...c,backgroundMode:"solid"}),"#123456");assert.equal(totemAppearance({background:"#112233"}).surface,"#112233");assert.equal(totemAppearance({gradientAngle:999}).gradientAngle,360);assert.equal(totemAppearance({backgroundEnd:"url(test)"}).backgroundEnd,"#f2f5f7");});
test("Editor e totem público usam o mesmo tema e a gravação revalida o link",()=>{assert.match(read("components/totem-appearance-editor.tsx"),/totemStyle\(draft\)/);assert.match(read("components/public-totem-flow.tsx"),/totemStyle\(brand\)/);assert.match(read("app/totem/[tenant]/[unit]/[token]/page.tsx"),/backgroundMode,backgroundEnd,gradientAngle,surface,buttonText/);assert.match(read("app/erp/[tenant]/totem-settings-actions.ts"),/revalidatePath\(publicPath\)/);});

test("Salvamento do totem mantém o rascunho em caso de erro, otimiza logo e valida gravação",()=>{const editor=read("components/totem-appearance-editor.tsx"),action=read("app/erp/[tenant]/totem-settings-actions.ts");assert.match(editor,/optimizeLogo\(file\)/);assert.match(editor,/saveTotemEditor\(data\)/);assert.match(editor,/if\(!result.ok\)/);assert.match(action,/confirmed.logo!==cfg.logo/);assert.match(action,/uploaded="data:"/);assert.doesNotMatch(action,/BLOB_READ_WRITE_TOKEN/);assert.match(read("components/public-totem-flow.tsx"),/Telefone com DDD/);assert.match(read("components/public-totem-flow.tsx"),/000\.000\.000-00/);});

test("Check-in permite escolher telefone ou CPF sem revelar cadastros ambíguos",()=>{const ui=read("components/public-totem-flow.tsx"),server=read("lib/totem-booking.ts");assert.match(ui,/checkMethod==="cpf"/);assert.match(ui,/Forma de identificação/);assert.match(server,/phoneOk===cpfOk/);assert.match(server,/ids.length!==1/);assert.match(server,/eligible.length!==1/);});
test("Comandas têm preferência local de exibição e preservam a duração",()=>{const board=read("components/erp-agenda-board.tsx"),css=read("app/totem-appearance.css");assert.match(board,/Modelo da comanda/);assert.match(board,/savePreferences\(\{cardMode:/);assert.match(board,/height: Math.max\(1, height - Math.min\(6,height\/5\)\)/);assert.match(css,/agenda-readable-card/);assert.match(css,/position:static!important/);});

test("Totem tem apenas agendamento, check-in e checkout e chegada só no dia atual",()=>{const modules=read("components/totem-modules.ts"),ui=read("components/public-totem-flow.tsx"),server=read("lib/totem-booking.ts");assert.deepEqual([...modules.matchAll(/id:"([^"]+)"/g)].map(x=>x[1]),["booking","checkin","checkout"]);assert.match(ui,/No local/);assert.match(server,/startsAt:\{gte:start,lt:end\}/);assert.match(server,/status:"CHECKED_IN"/);assert.match(server,/function locateCheckout/);assert.match(server,/serviceCommand.findMany/);assert.doesNotMatch(server,/serviceCommand.update/);});

test("Check-in consulta somente o dia atual por telefone ou CPF, cria comanda ausente e localiza itens",async()=>{
 const compiled=ts.transpileModule(read("lib/totem-booking.ts"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText, exportsModule={exports:{}};
 const dependencies={"@/lib/customer-portal-auth":{verifyPassword:async p=>p==="ok"},"@/lib/totem-config":{phoneDigits:s=>s.replace(/\D/g,"")},"@/lib/customer-reports-model":{dayKey:()=>"2026-12-14"},"@/lib/totem-booking-model":{validCpf:s=>s==="52998224725"}};
 new Function("require","module","exports",compiled)(name=>dependencies[name]||{},exportsModule,exportsModule.exports);
 const {checkin,locateCheckout}=exportsModule.exports,ctx={shop:{id:"shop"},branch:{id:"unit"},ws:{bookedServices:[]}};
 let updates=0,audits=0,creates=0,dayMatches=true,ambiguous=false,command=null;
 const tx={
  $queryRaw:async(strings,...values)=>{assert.match(strings.join(" "),/regexp_replace/);assert.equal(values[0],"shop");return ambiguous?[{id:"c",active:true},{id:"c2",active:true}]:[{id:"c",active:true}]},
  customerPortalAccount:{findFirst:async({where})=>{assert.equal(where.barberShopId,"shop");assert.equal(where.customerId,"c");return {passwordHash:"test"}}},
  appointment:{findMany:async({where})=>{assert.equal(where.barberShopId,"shop");assert.equal(where.unitId,"unit");assert.equal(where.startsAt.gte.toISOString(),"2026-12-14T03:00:00.000Z");assert.equal(where.startsAt.lt.toISOString(),"2026-12-15T03:00:00.000Z");return dayMatches?[{id:"a",status:"CONFIRMED",customerId:"c",barberId:"b"}]:[]},
  findFirst:async()=>({id:"a",status:"CONFIRMED",customerId:"c",service:{name:"Corte",price:50},command}),
  updateMany:async({data})=>{assert.equal(data.status,"CHECKED_IN");updates++;return {count:1}}},
  adminAuditLog:{create:async()=>{audits++}},
  serviceCommand:{create:async({data})=>{creates++;assert.equal(data.appointmentId,"a");command={id:"command",total:50,subtotal:50,discount:0,items:[{id:"i",description:"Corte",quantity:1,total:50}]};return command},
  findMany:async({where})=>{assert.equal(where.unitId,"unit");assert.equal(where.barberShopId,"shop");assert.equal(where.status,"OPEN");return command?[command]:[]}}
 };
 await checkin(tx,ctx,"11990004321","","a");await checkin(tx,ctx,"","52998224725","a");assert.equal(updates,2);assert.equal(audits,2);assert.equal(creates,1);
 dayMatches=false;await assert.rejects(checkin(tx,ctx,"11990004321","","a"));assert.equal(updates,2);
 await assert.rejects(locateCheckout(tx,ctx,"","52998224725","wrong"));const result=await locateCheckout(tx,ctx,"","52998224725","ok");assert.equal(result.total,50);assert.equal(result.items[0].description,"Corte");
 ambiguous=true;await assert.rejects(locateCheckout(tx,ctx,"11990004321",""));assert.equal(creates,1);
});

test("O layout de cada filial é independente do tema e dos demais totens",()=>{
  const {readTotems,totemRoot,totemLayout,totemLayouts}=mod.exports;
  const cfg={token:"a".repeat(64),name:"Centro",logo:"",accent:"#123456",enabled:true};
  const original=totemRoot({operations:{keep:true}},"centro",cfg);
  assert.equal(readTotems(original).centro.layout,"gallery");
  assert.equal(totemLayout("desconhecido"),"gallery");
  assert.deepEqual(totemLayouts,["gallery","list","featured","split"]);
  for(const layout of totemLayouts) {
    const updated=totemRoot(original,"norte",{...cfg,token:"b".repeat(64),layout});
    const {centro,norte}=readTotems(updated);
    assert.equal(centro.layout,"gallery");
    assert.equal(centro.token,cfg.token);
    assert.equal(norte.layout,layout);
    assert.equal(norte.accent,cfg.accent);
    assert.deepEqual(updated.operations,{keep:true});
  }
});
