// Smoke test real em Chromium, sem dados de clientes ou autenticação administrativa.
// Executado no CI em Next.js local, em vez de acessar a produção.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const base = process.env.BROWSER_BASE_URL || "http://127.0.0.1:3100";
const snapshots = path.resolve(process.cwd(), "artifacts/browser-smoke");
fs.mkdirSync(snapshots, { recursive: true });

async function ensureNoHorizontalOverflow(page, location, viewport) {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    bodyWidth: document.body.scrollWidth,
  }));
  assert.ok(metrics.scrollWidth <= metrics.innerWidth + 2,
    `${location} ${viewport}: overflow horizontal (${JSON.stringify(metrics)})`);
}


async function ensureWhiteBrandHeader(page) {
  const result = await page.evaluate(async () => {
    const root = document.documentElement;
    const originalTheme = root.dataset.theme;
    const header = document.querySelector(".public-header");
    const logo = header.querySelector(".gromma-platform-logo--horizontal");
    await logo.decode();
    const styles = [];
    try {
      for (const theme of ["light", "dark"]) {
        root.dataset.theme = theme;
        const nav = header.querySelector(".desktop-nav");
        const button = header.querySelector(".desktop-nav .login-button");
        const mobileMenu = header.querySelector(".mobile-nav summary");
        const link = nav.querySelector("a:not(.btn)");
        styles.push({
          theme,
          header: getComputedStyle(header).backgroundColor,
          brand: getComputedStyle(logo).backgroundColor,
          blend: getComputedStyle(logo).mixBlendMode,
          nav: getComputedStyle(link).color,
          button: getComputedStyle(button).backgroundColor,
          buttonText: getComputedStyle(button).color,
          menu: getComputedStyle(mobileMenu).color,
          artworkLoaded: logo.naturalWidth > 0,
        });
      }
    } finally {
      root.dataset.theme = originalTheme;
    }
    return styles;
  });
  for (const r of result) {
    assert.equal(r.header, "rgb(255, 255, 255)", JSON.stringify(r));
    assert.equal(r.brand, "rgba(0, 0, 0, 0)", JSON.stringify(r));
    assert.equal(r.blend, "multiply", JSON.stringify(r));
    assert.equal(r.nav, "rgb(11, 27, 54)", JSON.stringify(r));
    assert.equal(r.button, "rgb(11, 27, 54)", JSON.stringify(r));
    assert.equal(r.buttonText, "rgb(255, 255, 255)", JSON.stringify(r));
    assert.equal(r.menu, "rgb(11, 27, 54)", JSON.stringify(r));
    assert.equal(r.artworkLoaded, true, JSON.stringify(r));
  }
}

async function ensureWhiteSidebarBrand(page, device) {
  const result = await page.evaluate(() => {
    const root = document.documentElement;
    const originalTheme = root.dataset.theme;
    const fixture = document.createElement("div");
    fixture.id = "brand-sidebar-fixture";
    fixture.className = "tenant-erp";
    fixture.style.cssText = "position:fixed;inset:0;z-index:99999";
    fixture.innerHTML = '<aside class="demo-sidebar erp-sidebar is-mobile-open"><div class="erp-sidebar-head"><a href="/" class="brand erp-brand gromma-platform-brand gromma-platform-brand--sidebar"><img class="gromma-platform-logo gromma-platform-logo--horizontal" src="/branding/gromma-horizontal.jpeg" alt="Gromma Barber" width="1600" height="419"><img class="gromma-platform-logo gromma-platform-logo--mark" src="/branding/gromma-mark.jpeg" alt="Gromma Barber" width="1016" height="1014"></a><button class="erp-mobile-close">X</button><button class="erp-collapse">‹</button></div></aside>';
    document.body.appendChild(fixture);
    const sidebar = fixture.querySelector(".erp-sidebar");
    const header = fixture.querySelector(".erp-sidebar-head");
    const results = [];
    try {
      for (const theme of ["light", "dark"]) {
        root.dataset.theme = theme;
        for (const collapsed of [false, true]) {
          sidebar.classList.toggle("is-collapsed", collapsed);
          const horizontal = fixture.querySelector(".gromma-platform-logo--horizontal");
          const mark = fixture.querySelector(".gromma-platform-logo--mark");
          const controls = [fixture.querySelector(".erp-collapse"), fixture.querySelector(".erp-mobile-close")];
          results.push({
            theme, collapsed,
            header: getComputedStyle(header).backgroundColor,
            horizontal: getComputedStyle(horizontal).display,
            mark: getComputedStyle(mark).display,
            controlColors: controls.map(control => getComputedStyle(control).color),
          });
        }
      }
    } finally {
      fixture.remove();
      root.dataset.theme = originalTheme;
    }
    return results;
  });
  for (const r of result) {
    assert.equal(r.header, "rgb(255, 255, 255)", JSON.stringify(r));
    assert.ok(r.controlColors.every(color => color === "rgb(11, 27, 54)"), JSON.stringify(r));
    const compact = device.width >= 851 && r.collapsed;
    assert.equal(r.horizontal === "none", compact, JSON.stringify(r));
    assert.equal(r.mark !== "none", compact, JSON.stringify(r));
  }
}

async function ensureAgendaNavyControls(page, device) {
  await page.evaluate(() => {
    const fixture=document.createElement("div");
    fixture.id="agenda-navy-fixture";fixture.className="tenant-erp";
    fixture.style.cssText="position:fixed;inset:0;z-index:99999;overflow:auto;padding:8px";
    fixture.innerHTML='<div class="agenda-workspace agenda-interactive"><div class="agenda-top-actions"><div class="agenda-action-buttons"><button class="btn secondary">Bloquear horário</button><button class="btn secondary">Fila de espera</button><button class="btn">Novo agendamento</button></div></div><div class="agenda-toolbar"><button class="btn secondary">Agora</button><div class="agenda-period-controls"><a href="#" aria-label="Período anterior">‹</a><a href="#" class="agenda-today">Hoje</a><a href="#" aria-label="Próximo período">›</a></div><div class="agenda-view-tools"><div class="agenda-view-switch"><a href="#" class="active" aria-current="page">Dia</a><a href="#">Semana</a><a href="#">Mês</a></div></div></div><div class="agenda-booking-submit"><button class="btn">Confirmar agendamento</button></div></div>';
    document.body.append(fixture);
  });
  try {
    for(const theme of ["light","dark"]) {
      const results=await page.evaluate(theme=>{
        document.documentElement.dataset.theme=theme;
        const root=document.querySelector("#agenda-navy-fixture");
        const primary=[...root.querySelectorAll(".agenda-action-buttons > .btn:not(.secondary),.agenda-booking-submit .btn,.agenda-view-switch .active")];
        const nav=[...root.querySelectorAll(".agenda-toolbar > .btn,.agenda-period-controls > a,.agenda-view-switch a:not(.active)")];
        const read=items=>items.map(el=>({label:el.textContent,bg:getComputedStyle(el).backgroundColor,color:getComputedStyle(el).color,visible:el.getBoundingClientRect().width>0}));
        return {primary:read(primary),nav:read(nav),activeShadow:getComputedStyle(root.querySelector(".agenda-view-switch .active")).boxShadow};
      },theme);
      for(const r of results.primary){assert.equal(r.bg,"rgb(11, 27, 54)",JSON.stringify(r));assert.equal(r.color,"rgb(255, 255, 255)");assert.ok(r.visible);}
      for(const r of results.nav){assert.equal(r.bg,"rgb(23, 56, 95)",JSON.stringify(r));assert.equal(r.color,"rgb(255, 255, 255)");assert.ok(r.visible);}
      assert.notEqual(results.activeShadow,"none");
      await page.screenshot({path:path.join(snapshots,device.name+"-agenda-navy-"+theme+".png")});
    }
  } finally {
    await page.evaluate(()=>{document.querySelector("#agenda-navy-fixture")?.remove();document.documentElement.dataset.theme="light";});
  }
}

async function run() {
  const browser = await chromium.launch({ headless: true });
  const cases = [
    { name: "desktop", width: 1440, height: 900 },
    { name: "iphone", width: 390, height: 844 },
    { name: "small-mobile", width: 320, height: 700 },
  ];
  try {
    for (const device of cases) {
      const context = await browser.newContext({
        viewport: { width: device.width, height: device.height },
        reducedMotion: "reduce", deviceScaleFactor: 1,
      });
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", err => errors.push(err.message));
      try {
        const home = await page.goto(base + "/", { waitUntil: "domcontentloaded", timeout: 30000 });
        assert.equal(home.status(), 200, "Landing deve responder HTTP 200");
        assert.ok(await page.getByRole("heading", { level: 1 }).count(), "Título principal da home ausente");
        const homeTheme = await page.evaluate(() => ({
          theme: document.documentElement.dataset.theme,
          surface: getComputedStyle(document.querySelector(".home-presentation-card")).backgroundColor,
          heading: getComputedStyle(document.querySelector(".enterprise-hero h1")).color,
        }));
        assert.equal(homeTheme.theme, "light", "Novo visitante deve ver tema claro");
        assert.equal(homeTheme.surface, "rgb(255, 255, 255)", "Vitrine deve usar painel branco empresarial");
        assert.equal(homeTheme.heading, "rgb(25, 37, 54)", "Título público deve usar a cor da identidade ERP");
        await ensureWhiteBrandHeader(page);
        await ensureNoHorizontalOverflow(page, "Home", device.name);
        await page.screenshot({ path: path.join(snapshots, device.name + "-home.png"),
          fullPage: true });

        const login = await page.goto(base + "/login", { waitUntil: "domcontentloaded", timeout: 30000 });
        assert.equal(login.status(), 200, "Login deve responder HTTP 200");
        assert.ok(await page.getByRole("heading", { name: /Entre no seu ambiente/i }).isVisible());
        const forms = page.locator("form");
        assert.equal(await forms.count(), 2, "Entradas de cliente e administração devem estar separadas");
        assert.ok(await page.getByRole("button", { name: /Entrar como cliente/i }).isVisible());
        assert.ok(await page.getByRole("button", { name: /Entrar como administrador/i }).isVisible());
        assert.equal(await page.locator('input[type="email"]').count(), 2);
        assert.equal(await page.locator('input[type="password"]').count(), 2);
        for (const input of await page.locator('input[type="email"]').all()) {
          await input.fill("qa@example.invalid");
          assert.equal(await input.inputValue(), "qa@example.invalid");
        }
        const loginColors = await page.evaluate(() => ({
          panel: getComputedStyle(document.querySelector(".login-form-card")).backgroundColor,
          input: getComputedStyle(document.querySelector(".embedded-login-form .input")).backgroundColor,
        }));
        assert.equal(loginColors.panel, "rgb(255, 255, 255)", "Login deve usar os mesmos painéis do ERP");
        assert.equal(loginColors.input, "rgb(255, 255, 255)", "Formulário deve manter campos legíveis");
        await ensureWhiteBrandHeader(page);
        await ensureWhiteSidebarBrand(page, device);
        await ensureAgendaNavyControls(page, device);
        await ensureNoHorizontalOverflow(page, "Login", device.name);
        await page.screenshot({ path: path.join(snapshots, device.name + "-login.png"),
          fullPage: true });

        // Fixture tests actual compiled application CSS with a non-default brand,
        // no production token or database access required.
        await page.evaluate(() => {
          const fixture=document.createElement("div");
          fixture.id="kiosk-theme-fixture";
          fixture.style.cssText="position:fixed;inset:0;z-index:99999;overflow:auto";
          fixture.innerHTML='<main class="gromma-kiosk" data-totem-brand style="--kiosk-bg:#123456;--kiosk-wallpaper:linear-gradient(225deg,#123456 0%,#654321 100%);--kiosk-surface:#345678;--kiosk-text:#ffffff;--kiosk-accent:#abcd12;--kiosk-on-accent:#111111"><div class="kiosk-shell"><header><h1>Totem de teste</h1></header><div class="kiosk-modules"><button><strong>Novo agendamento</strong><span>Escolha um horário</span></button></div><form><label>Nome<input placeholder="Nome"/></label><button class="kiosk-primary" type="button"><span>Confirmar</span></button></form></div></main>';
          document.body.appendChild(fixture);
        });
        for(const theme of ["light","dark"]){
          const colors=await page.evaluate(theme=>{
            document.documentElement.dataset.theme=theme;
            const root=document.querySelector("#kiosk-theme-fixture"),style=s=>getComputedStyle(root.querySelector(s));
            return {gradient:style("main").backgroundImage,heading:style("h1").color,surface:style(".kiosk-modules button").backgroundColor,field:style("input").backgroundColor,primary:style(".kiosk-primary").backgroundColor,primaryText:style(".kiosk-primary span").color};
          },theme);
          assert.match(colors.gradient,/linear-gradient\(225deg, rgb\(18, 52, 86\).*rgb\(101, 67, 33\)/);
          assert.equal(colors.heading,"rgb(255, 255, 255)");
          assert.equal(colors.surface,"rgb(52, 86, 120)");
          assert.equal(colors.field,"rgb(52, 86, 120)");
          assert.equal(colors.primary,"rgb(171, 205, 18)");
          assert.equal(colors.primaryText,"rgb(17, 17, 17)");
        }
        await page.screenshot({path:path.join(snapshots,device.name+"-totem-theme.png")});
        await page.evaluate(()=>{document.querySelector("#kiosk-theme-fixture")?.remove();document.documentElement.dataset.theme="light";});
        await page.evaluate(()=>{
          const fixture=document.createElement("div");fixture.id="agenda-card-fixture";fixture.className="tenant-erp";fixture.style.cssText="position:fixed;inset:0;z-index:99999;overflow:auto;--erp-text:#182330;--erp-panel-2:#eaf0f3;--erp-panel:#ffffff;--erp-border:#cccccc";
          fixture.innerHTML='<div class="agenda-interactive" style="position:relative;height:400px">'+[["compact","short",112,50],["auto","medium",180,79],["detailed","tall",260,125]].map(([mode,size,w,h],i)=>'<button class="agenda-appointment confirmed agenda-readable-card" data-card-mode="'+mode+'" data-card-size="'+size+'" style="top:'+(i*105)+'px;left:10px;width:'+w+'px;height:'+h+'px"><span class="agenda-card-top"><time>09:30 – 10:05</time><span class="agenda-card-status">Confirmado</span></span><strong>Cliente de teste com nome longo</strong><small>Corte de cabelo</small><span class="agenda-signals"><span>●</span></span></button>').join("")+'</div>';
          document.body.append(fixture);
        });
        for(const theme of ["light","dark"]){
          const results=await page.evaluate(theme=>{document.documentElement.dataset.theme=theme;return [...document.querySelectorAll("#agenda-card-fixture .agenda-readable-card")].map(card=>{const name=card.querySelector("strong"),bounds=card.getBoundingClientRect(),n=name.getBoundingClientRect();return {nameVisible:n.height>0&&n.top>=bounds.top&&n.bottom<=bounds.bottom,color:getComputedStyle(name).color,font:getComputedStyle(name).fontSize,overflow:getComputedStyle(card).overflow,mode:card.dataset.cardMode};});},theme);
          for(const r of results){assert.equal(r.nameVisible,true,JSON.stringify(r));assert.equal(r.font,"12px");assert.equal(r.overflow,"hidden");assert.notEqual(r.color,"rgba(0, 0, 0, 0)");}
        }
        await page.screenshot({path:path.join(snapshots,device.name+"-agenda-cards.png")});
        await page.evaluate(()=>{document.querySelector("#agenda-card-fixture")?.remove();document.documentElement.dataset.theme="light";});
        assert.deepEqual(errors, [], "Erros de renderização JS nas páginas públicas");
        process.stdout.write("OK Chromium " + device.name + " (home e login sem overflow)\n");
      } finally {
        await context.close();
      }
    }
  } finally { await browser.close(); }
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
