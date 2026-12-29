const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
const { chromium } = require("playwright");
const { PrismaClient } = require("@prisma/client");

if (process.env.GROMMA_TEST_ONLY_DATABASE !== "yes" ||
    !process.env.DATABASE_URL?.includes("127.0.0.1:5432/gromma_qa"))
  throw new Error("Execute apenas em PostgreSQL efêmero de QA.");
const origin = process.env.BROWSER_BASE_URL || "http://127.0.0.1:3100";
const db = new PrismaClient();
const makePassword = () => randomBytes(20).toString("hex");

async function fillRegistration(page, account) {
  await page.goto(origin + "/cadastro");
  await page.locator('input[name="tradeName"]').fill(account.name);
  await page.locator('input[name="document"]').fill(account.doc);
  await page.locator('input[name="city"]').fill("Cotia");
  await page.locator('select[name="state"]').selectOption("SP");
  await page.locator('input[name="ownerName"]').fill("Proprietário QA");
  await page.locator('input[name="email"]').fill(account.email);
  await page.locator('input[name="phone"]').fill("11900000000");
  await page.locator('input[name="password"]').fill(account.password);
  await page.locator('input[name="confirmation"]').fill(account.password);
  await page.locator('input[name="pilotConsent"]').check();
}
async function create(page, account) {
  await fillRegistration(page, account);
  await page.getByRole("button", { name: /^criar conta$/i }).click();
  await page.waitForURL(/\/erp\/GROMMA-[A-F0-9]{24}$/, { timeout: 45000 });
  const shop = await db.barberShop.findUnique({
    where: { document: account.doc }, include: { units:true, users:true, subscriptions:true },
  });
  assert.ok(shop);
  assert.equal(shop.accessReleased, true);
  assert.equal(shop.status, "APPROVED");
  assert.equal(shop.units.length, 1);
  assert.equal(shop.units[0].code, "MATRIZ");
  assert.equal(shop.users[0].role, "OWNER");
  assert.equal(shop.activePlan, null);
  assert.equal(shop.enabledFeatures.selfSignupPendingContract, true);
  assert.equal(shop.subscriptions.length, 0);
  const route = origin + "/erp/" + shop.tenantCode;
  const res = await page.goto(route);
  assert.equal(res.status(), 200);
  assert.equal(page.url(), route);
  await page.goto(route + "/plano");
  const contractButtons = page.getByRole("button",{name:/contratação em breve/i});
  // The workspace is streamed behind Suspense. Wait for the actual plan UI.
  try {
    await contractButtons.first().waitFor({state:"visible",timeout:30000});
    await contractButtons.nth(1).waitFor({state:"visible",timeout:30000});
  } catch (error) {
    console.error("Tela de planos:",page.url(),(await page.locator("body").innerText()).slice(-4000));
    throw error;
  }
  assert.equal(await contractButtons.count(),2);
  for (const button of await contractButtons.all()) assert.equal(await button.isEnabled(),false);
  await page.goto(route + "/fatura");
  await page.getByText("Nenhum plano contratado.",{exact:true}).waitFor();
  assert.equal(await page.getByRole("button",{name:/solicitar regularização/i}).count(),0);
  // Use Chromium itself so localhost secure-cookie handling matches a real user.
  const ai = await page.evaluate(async (url) => {
    const r = await fetch(url, {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({message:"QA"}),redirect:"manual",credentials:"same-origin"});
    return {status:r.status,body:await r.text()};
  }, "/api/erp/" + shop.tenantCode + "/gromma-ai");
  assert.equal(ai.status,403, "A chamada de IA deve retornar 403, não uma página redirecionada");
  assert.match(ai.body,/após a contratação/i);
  assert.equal(await db.grommaAiConversation.count({where:{barberShopId:shop.id}}),0);
  await page.goto(route);
  assert.equal(await db.tenantDevice.count({where:{userId:shop.users[0].id,revoked:false}}), 1);
  return route;
}

(async () => {
  const browser = await chromium.launch({ headless:true });
  try {
    const accounts = [
      {name:"Barbearia QA A", doc:"12345678909", email:"qa-a@example.test", password:makePassword()},
      {name:"Barbearia QA B", doc:"98765432100", email:"qa-b@example.test", password:makePassword()},
    ];
    const a = await browser.newPage();
    const aRoute = await create(a,accounts[0]);
    await a.close();

    // Existing login (not automatic signup session) also succeeds.
    const loginContext = await browser.newContext();
    const login = await loginContext.newPage();
    await login.goto(origin + "/cliente/login");
    await login.locator('input[name="email"]').fill(accounts[0].email);
    await login.locator('input[name="password"]').fill(accounts[0].password);
    await login.getByRole("button",{name:/entrar no sistema/i}).click();
    await login.waitForURL(aRoute,{timeout:45000});
    // Profile controls must remain available in the compact mobile header.
    await login.setViewportSize({width:390,height:844});
    await login.getByRole("button",{name:"Abrir menu do perfil"}).click();
    await login.getByRole("button",{name:"Editar perfil",exact:true}).click();
    let dialog=login.getByRole("dialog",{name:"Editar perfil"});
    await dialog.waitFor({state:"visible"});
    const bounds=await dialog.boundingBox();
    assert.ok(bounds.x>=0 && bounds.x+bounds.width<=391,"Modal deve caber no iPhone");
    await dialog.locator('input[name="name"]').fill("Proprietário QA Atualizado");
    await dialog.locator('input[name="phone"]').fill("11912345678");
    const image=await login.evaluate(()=>{const canvas=document.createElement("canvas");canvas.width=100;canvas.height=100;const ctx=canvas.getContext("2d");ctx.fillStyle="#123456";ctx.fillRect(0,0,100,100);return canvas.toDataURL("image/png").split(",")[1];});
    await dialog.locator('input[type="file"]').setInputFiles({name:"avatar.png",mimeType:"image/png",buffer:Buffer.from(image,"base64")});
    await dialog.getByRole("button",{name:"Salvar perfil"}).click();
    await dialog.getByRole("status").filter({hasText:"Perfil atualizado com sucesso."}).waitFor();
    const updated=await db.shopUser.findFirst({where:{email:accounts[0].email}});
    assert.equal(updated.name,"Proprietário QA Atualizado");
    assert.equal(updated.phone,"11912345678");
    const avatar=await db.centralItem.findUnique({where:{shop_kind_subject:{shop:updated.barberShopId,kind:"account-avatar",subject:updated.id}}});
    assert.match(JSON.parse(avatar.data).avatar,/^data:image\/jpeg;base64,/);
    await dialog.getByRole("button",{name:"Fechar",exact:true}).click();
    await login.reload();
    await login.locator(".erp-account-trigger .erp-account-avatar img").waitFor({state:"visible"});
    await login.setViewportSize({width:320,height:720});
    await login.getByRole("button",{name:"Abrir menu do perfil"}).click();
    await login.getByRole("button",{name:"Alterar senha",exact:true}).click();
    dialog=login.getByRole("dialog",{name:"Alterar senha"});
    await dialog.waitFor({state:"visible"});
    const narrow=await dialog.boundingBox();
    assert.ok(narrow.x>=0 && narrow.x+narrow.width<=321,"Modal deve caber em 320px");
    const newPassword=makePassword();
    await dialog.locator('input[name="currentPassword"]').fill("incorreta");
    await dialog.locator('input[name="newPassword"]').fill(newPassword);
    await dialog.locator('input[name="confirmPassword"]').fill(newPassword);
    await dialog.getByRole("button",{name:"Alterar senha",exact:true}).click();
    await dialog.getByRole("alert").filter({hasText:"A senha atual está incorreta."}).waitFor();
    await dialog.locator('input[name="currentPassword"]').fill(accounts[0].password);
    await dialog.locator('input[name="newPassword"]').fill(newPassword);
    await dialog.locator('input[name="confirmPassword"]').fill(newPassword);
    await dialog.getByRole("button",{name:"Alterar senha",exact:true}).click();
    await dialog.getByRole("status").filter({hasText:"Senha alterada."}).waitFor();
    assert.equal(await db.tenantDevice.count({where:{userId:updated.id,revoked:false}}),1);
    await dialog.getByRole("button",{name:"Fechar",exact:true}).click();
    await login.reload();
    await login.getByRole("button",{name:"Abrir menu do perfil"}).waitFor();
    const retryContext=await browser.newContext();
    const retry=await retryContext.newPage();
    await retry.goto(origin+"/cliente/login");
    await retry.locator('input[name="email"]').fill(accounts[0].email);
    await retry.locator('input[name="password"]').fill(accounts[0].password);
    await retry.getByRole("button",{name:/entrar no sistema/i}).click();
    await retry.waitForURL(/erro=credenciais/);
    await retry.locator('input[name="email"]').fill(accounts[0].email);
    await retry.locator('input[name="password"]').fill(newPassword);
    await retry.getByRole("button",{name:/entrar no sistema/i}).click();
    await retry.waitForURL(aRoute,{timeout:45000});
    await retryContext.close();
    console.log("Perfil, foto e mudança de senha validados em navegador real (390px e 320px).");
    await loginContext.close();

    const bContext = await browser.newContext();
    const b = await bContext.newPage();
    const bRoute = await create(b,accounts[1]);
    assert.notEqual(aRoute,bRoute);
    await b.goto(aRoute);
    await b.waitForURL(/\/cliente\/login/, {timeout:15000});
    await bContext.close();

    const duplicate = await browser.newPage();
    await fillRegistration(duplicate, {...accounts[0], name:"Duplicada", email:"qa-other@example.test"});
    await duplicate.getByRole("button",{name:/^criar conta$/i}).click();
    await duplicate.getByRole("alert").filter({hasText:/já existe um cadastro/i}).waitFor({timeout:15000});
    assert.equal(await db.barberShop.count(), 2);
    await duplicate.close();
    console.log("Cadastro, login, isolamento, duplicidade, contratação bloqueada e ausência de assinatura/fatura validados em PostgreSQL real.");
  } finally {
    await browser.close();
    await db.$disconnect();
  }
})().catch(error => { console.error(error); process.exitCode=1; });
