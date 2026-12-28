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
