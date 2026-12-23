import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";
import { ROOT, findChrome } from "./support/chrome.mjs";

const PAGE = `<!doctype html><html><head><title>Loja \`teste\`</title><link rel="stylesheet" href="/site.css"></head><body>
<header><a id="home" href="/outra">Início</a></header>
<main>
  <h1>Nossos produtos</h1>
  <ul><li><button data-testid="buy">Comprar</button></li><li><button data-testid="buy">Comprar</button></li></ul>
  <button id="save" disabled>Salvar</button>
  <iframe title="Mapa" src="/quadro"></iframe>
  <button id="open">Abrir diálogo</button>
  <dialog id="site-dialog"><p id="inside">Texto no diálogo</p></dialog>
</main><script src="/site.js"></script></body></html>`;
const SITE_CSS = "div, button, dialog { background: red; font-size: 40px } iframe { display: block; width: 300px; height: 100px } main { height: 2000px }";
const SITE_JS = `
  window.log = [];
  for (const type of ["pointerdown", "mousedown", "click", "keydown"]) document.addEventListener(type, (e) => window.log.push(type), true);
  document.querySelector("#open").onclick = () => document.querySelector("#site-dialog").showModal();`;

const issues = [];
const comments = [];
let failNext = null;
const server = http.createServer((request, response) => {
  const send = (status, type, body) => {
    response.writeHead(status, { "Content-Type": type, "Content-Security-Policy": "default-src 'self'" });
    response.end(body);
  };
  const { pathname, searchParams } = new URL(request.url, "http://localhost");
  const project = "/api/v4/projects/grupo%2Floja";
  if (pathname.startsWith(project)) {
    const json = (status, data) => send(status, "application/json", JSON.stringify(data));
    let raw = "";
    request.on("data", (chunk) => (raw += chunk));
    request.on("end", () => {
      const body = raw ? JSON.parse(raw) : {};
      const [, number, notes] = pathname.slice(`${project}/issues`.length).split("/");
      if (pathname === project) return json(200, { issues_enabled: true });
      if (request.method === "GET") return json(200, issues.filter((issue) => issue.state === searchParams.get("state")));
      if (notes) {
        comments.push({ number: Number(number), body: body.body });
        return json(201, {});
      }
      if (number) {
        const issue = issues[number - 1];
        issue.state = body.state_event === "close" ? "closed" : "opened";
        issue.closed_at = issue.state === "closed" ? new Date().toISOString() : null;
        return json(200, issue);
      }
      if (failNext) {
        json(failNext, { message: "403 Forbidden" });
        failNext = null;
        return;
      }
      if (!body.title) return json(400, { error: "title is missing" });
      const iid = issues.length + 1;
      issues.push({
        ...body, iid, state: "opened", web_url: `http://localhost:${port}/issues/${iid}`, author: { name: "Ana Souza" },
        created_at: new Date().toISOString(), token: request.headers["private-token"], cookie: request.headers.cookie,
      });
      json(201, issues.at(-1));
    });
    return;
  }
  if (request.url === "/site.css") return send(200, "text/css", SITE_CSS);
  if (request.url === "/site.js") return send(200, "text/javascript", SITE_JS);
  if (request.url === "/quadro") return send(200, "text/html", "<p>dentro</p>");
  send(200, "text/html; charset=utf-8", PAGE);
});
await new Promise((resolve) => server.listen(0, resolve));
const { port } = server.address();
const site = `http://localhost:${port}`;

// O pedido de permissão do Chrome não pode ser aceito por automação, então a cópia de teste já nasce com ela.
const work = fs.mkdtempSync(path.join(os.tmpdir(), "visual-review-"));
const extension = path.join(work, "extension");
for (const item of ["src", "icons", "fonts"]) fs.cpSync(path.join(ROOT, item), path.join(extension, item), { recursive: true });
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8"));
manifest.host_permissions.push("http://localhost/*", "https://localhost/*");
fs.writeFileSync(path.join(extension, "manifest.json"), JSON.stringify(manifest));

const shots = process.env.SHOTS;
if (shots) fs.mkdirSync(shots, { recursive: true });
const shot = async (page, name) => shots && page.screenshot({ path: path.join(shots, `${name}.png`) });

const context = await chromium.launchPersistentContext(path.join(work, "profile"), {
  executablePath: findChrome(),
  viewport: { width: 1100, height: 800 },
  colorScheme: process.env.SCHEME ?? "light",
  args: ["--headless=new", `--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
});

context.setDefaultTimeout(5000);

async function overlayOf(page) {
  const session = await context.newCDPSession(page);
  const worlds = new Map();
  session.on("Runtime.executionContextCreated", ({ context: c }) => worlds.set(c.id, c));
  session.on("Runtime.executionContextDestroyed", ({ executionContextId }) => worlds.delete(executionContextId));
  session.on("Runtime.executionContextsCleared", () => worlds.clear());
  await session.send("Runtime.enable");
  const run = async (expression) => {
    const world = [...worlds.values()].findLast((c) => c.origin.startsWith("chrome-extension://"));
    if (!world) return undefined;
    const { result, exceptionDetails } = await session.send("Runtime.evaluate", {
      contextId: world.id, returnByValue: true, awaitPromise: true,
      expression: `(() => { const o = globalThis.VisualReview?.overlay; const $ = (s) => o?.root.querySelector(s); return ${expression}; })()`,
    });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  const until = async (expression, label = expression) => {
    for (let i = 0; i < 100; i += 1) {
      const value = await run(expression);
      if (value) return value;
      await page.waitForTimeout(50);
    }
    throw new Error(`Tempo esgotado: ${label}`);
  };
  return { run, until };
}

const center = async (page, selector) => {
  const box = await page.locator(selector).first().boundingBox();
  return [box.x + box.width / 2, box.y + box.height / 2];
};

async function step(name, fn) {
  await fn();
  console.log(`ok - ${name}`);
}

let failed = false;
try {
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
  const base = `chrome-extension://${new URL(worker.url()).host}`;
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  await page.goto(`${site}/produtos/?cor=azul`);
  const overlay = await overlayOf(page);
  const options = await context.newPage();
  options.on("pageerror", (error) => errors.push(String(error)));

  await step("sem projeto, nada é injetado", async () => {
    assert.equal(await page.locator("visual-review-root").count(), 0);
  });

  await step("configurar um site novo cria conta e projeto em sequência", async () => {
    await options.goto(`${base}/src/options/options.html#new=${encodeURIComponent(`localhost:${port}`)}`);
    const account = options.locator("#account-dialog");
    await account.getByLabel("GitLab").check();
    await account.getByLabel("URL base").fill(`${site}/`);
    await account.getByLabel("Token de acesso").fill("segredo");
    await shot(options, "conta");
    await account.getByRole("button", { name: "Salvar conta" }).click();
    const project = options.locator("#project-dialog");
    await project.waitFor();
    assert.equal(await project.getByLabel("Sites, um por linha").inputValue(), `localhost:${port}`);
    await project.getByRole("button", { name: "Salvar projeto" }).click();
    assert.match(await project.getByRole("alert").textContent(), /Informe o repositório/);
    await project.getByLabel("Nome").fill("Loja");
    await project.getByLabel("Repositório").fill(`${site}/grupo/loja`);
    await project.getByRole("button", { name: "Testar acesso" }).click();
    await project.getByText("Tudo certo").waitFor();
    await shot(options, "projeto");
    await project.getByRole("button", { name: "Salvar projeto" }).click();
    await options.locator("#projects").getByText("grupo/loja").waitFor();
    await shot(options, "opcoes");
  });

  await step("a aba que já estava aberta recebe o botão, isolado do CSS do site", async () => {
    await overlay.until("o?.host.isConnected && !$('.fab').hidden", "botão flutuante");
    assert.equal(await overlay.run("getComputedStyle($('.fab')).fontSize"), "13px");
    await overlay.until("[...document.fonts].filter((f) => f.family.includes('Visual Review') && f.status === 'loaded').length === 4", "fontes");
    await page.bringToFront();
    await shot(page, "botao");
  });

  await step("a página não alcança o conteúdo do overlay nem o token", async () => {
    assert.equal(await page.evaluate(() => document.querySelector("visual-review-root").shadowRoot), null);
    const access = await overlay.run("chrome.storage.local.get().then(() => 'liberado', () => 'bloqueado')");
    assert.equal(access, "bloqueado");
    assert.ok(!JSON.stringify(await overlay.run("o.project")).includes("segredo"));
  });

  await step("Alt+R abre a barra; ao marcar, o clique não chega ao site", async () => {
    await page.keyboard.press("Alt+KeyR");
    await overlay.until("!$('.bar').hidden && !o.marking");
    await shot(page, "barra");
    await overlay.run("$('.mark').click()");
    await overlay.until("o.marking");
    await page.evaluate(() => (window.log.length = 0));
    await page.mouse.move(...(await center(page, "h1")));
    await overlay.until("!$('.highlight').hidden");
    assert.equal(await overlay.run("$('.highlight-label').textContent"), "Título principal");
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector("h1")).cursor), "crosshair");
    await shot(page, "marcando");
    await page.mouse.click(...(await center(page, "#home")));
    await overlay.until("$('dialog')");
    assert.equal(new URL(page.url()).pathname, "/produtos/");
    assert.deepEqual(await page.evaluate(() => window.log), []);
    assert.notEqual(await page.evaluate(() => getComputedStyle(document.querySelector("h1")).cursor), "crosshair");
  });

  await step("a issue chega ao provedor com metadados, labels e token", async () => {
    await page.keyboard.press("Control+Enter");
    await overlay.until("!$('dialog .error').hidden");
    await page.keyboard.type("Trocar o texto r");
    assert.deepEqual(await page.evaluate(() => window.log.filter((type) => type !== "keydown")), []);
    await overlay.run("$('input[value=high]').click()");
    await shot(page, "modal");
    failNext = 403;
    await page.keyboard.press("Control+Enter");
    await overlay.until("$('dialog .error').textContent.includes('permissão')");
    assert.equal(await overlay.run("$('textarea').value"), "Trocar o texto r");
    await page.keyboard.press("Control+Enter");
    await overlay.until("!$('.toast').hidden && !$('dialog')");
    await overlay.until("$('.pin')");
    await shot(page, "toast");
    assert.equal(await overlay.run("$('.toast a').href"), `${site}/issues/1`);
    const [issue] = issues;
    assert.equal(issue.token, "segredo");
    assert.equal(issue.cookie, undefined);
    assert.equal(issue.title, "[Revisão] /produtos: Trocar o texto r");
    assert.equal(issue.labels, "revisao-site,urgente");
    for (const text of [`<${site}/produtos/?cor=azul>`, "`#home`", "`Início`", "Urgente", "`Loja 'teste'`"]) assert.ok(issue.description.includes(text), text);
  });

  const captureAt = async (selector) => {
    if (!(await overlay.run("o.marking"))) await overlay.run("(o.startMarking(), true)");
    const point = await center(page, selector);
    await page.mouse.move(...point);
    await page.mouse.click(...point);
    await overlay.until("$('dialog')");
    const context = await overlay.run("$('.modal-context').textContent");
    await page.keyboard.press("Escape");
    await overlay.until("!$('dialog')");
    await overlay.run("o.closeBar()");
    return context;
  };

  await step("botão desabilitado e iframe podem ser marcados", async () => {
    assert.match(await captureAt("#save"), /^Botão, "Salvar"/);
    assert.match(await captureAt("iframe"), /^Quadro, "Mapa"/);
  });

  const pinOffset = async (selector) => {
    const pin = await overlay.run("(() => { const r = $('.pin').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()");
    const [x, y] = await center(page, selector);
    return Math.hypot(pin[0] - x, pin[1] - y);
  };

  await step("o pin fica no ponto marcado e acompanha rolagem e mudanças de layout", async () => {
    assert.equal(await overlay.run("$('.pin').textContent"), "1");
    assert.equal(await overlay.run("$('.pin').dataset.priority"), "high");
    assert.ok((await pinOffset("#home")) < 2);
    await page.evaluate(() => scrollTo(0, 150));
    await page.waitForTimeout(100);
    assert.ok((await pinOffset("#home")) < 2);
    await page.evaluate(() => {
      scrollTo(0, 0);
      document.querySelector("header").insertAdjacentHTML("afterbegin", "<p id=aviso>Aviso novo no topo</p>");
    });
    await page.waitForTimeout(100);
    assert.ok((await pinOffset("#home")) < 2);
    await page.evaluate(() => document.querySelector("#aviso").remove());
  });

  await step("depois de recarregar, o pin volta a partir da issue; fora da página, não", async () => {
    await page.reload();
    await overlay.until("$('.pin') && !$('.pins').hidden");
    assert.ok((await pinOffset("#home")) < 2);
    await page.evaluate(() => history.pushState(null, "", "/outra-rota"));
    await overlay.until("!$('.pin')");
    await page.evaluate(() => history.back());
    await overlay.until("$('.pin')");
  });

  await step("lista, card, resolver com nota e reabrir", async () => {
    await page.keyboard.press("Alt+KeyR");
    await overlay.until("!$('.bar').hidden");
    await overlay.run("$('.list-toggle').click()");
    assert.equal(await overlay.run("$('.list-toggle').textContent"), "Lista desta página (1)");
    await shot(page, "lista");
    await overlay.run("$('.list-item').click()");
    await overlay.until("$('.drawer').hidden && !$('.card').hidden");
    await shot(page, "card");
    assert.match(await overlay.run("$('.card').textContent"), /Anotação #1.*Aberta.*Trocar o texto r.*Ana Souza.*Prioridade: Urgente/);
    await overlay.run("$('.card textarea').focus()");
    await page.keyboard.type("Feito");
    await overlay.run("(o.loadNotes(), true)");
    await page.waitForTimeout(200);
    assert.equal(await overlay.run("$('.card textarea').value"), "Feito");
    await overlay.run("$('.card .inline-actions button').click()");
    await overlay.until("!$('.pin') && $('.card').hidden");
    assert.equal(issues[0].state, "closed");
    assert.deepEqual(comments, [{ number: 1, body: "Feito" }]);
    await overlay.run("o.resolvedInput.click()");
    await overlay.until("$('.pin')?.dataset.status === 'resolved'");
    await overlay.run("$('.pin').click()");
    await overlay.until("$('.card').textContent.includes('Resolvida em')");
    await shot(page, "resolvida");
    await overlay.run("$('.card .inline-actions button').click()");
    await overlay.until("$('.pin').dataset.status === 'open'");
    assert.equal(issues[0].state, "opened");
    await page.keyboard.press("Escape");
    await overlay.until("$('.card').hidden");
    await overlay.run("o.closeBar()");
  });

  await step("seletores apontam para um único elemento", async () => {
    const selectors = await overlay.run(`[...document.querySelectorAll('body *')].map((el) => {
      const s = VisualReview.buildSelector(el); const f = document.querySelectorAll(s);
      return f.length === 1 && f[0] === el ? null : s; }).filter(Boolean)`);
    assert.deepEqual(selectors, []);
    assert.equal(await overlay.run("VisualReview.buildSelector(document.querySelectorAll('[data-testid=buy]')[1])"), "main > ul > li:nth-of-type(2) > button");
  });

  await step("funciona sobre um dialog modal do site, sem fechá-lo", async () => {
    await page.locator("#open").click();
    await page.keyboard.press("Alt+KeyR");
    await overlay.until("o.marking");
    const point = await center(page, "#inside");
    await page.mouse.move(...point);
    await overlay.until("!$('.highlight').hidden");
    await page.mouse.click(...point);
    await overlay.until("$('dialog')");
    await page.keyboard.type("dentro");
    assert.equal(await overlay.run("$('textarea').value"), "dentro");
    await page.keyboard.press("Escape");
    await overlay.until("!$('dialog')");
    assert.equal(await page.evaluate(() => document.querySelector("#site-dialog").open), true);
  });

  await step("a injeção vale para novas navegações e só para os sites do projeto", async () => {
    await page.goto(`${site}/outra`);
    await page.locator("visual-review-root").waitFor({ state: "attached" });
    await page.goto(`http://127.0.0.1:${port}/`);
    await page.waitForTimeout(500);
    assert.equal(await page.locator("visual-review-root").count(), 0);
    await page.goto(`${site}/`);
    await page.locator("visual-review-root").waitFor({ state: "attached" });
  });

  await step("popup mostra o projeto da aba, e desativar remove o botão", async () => {
    const [tabId] = await worker.evaluate(async (url) => (await chrome.tabs.query({ url: `${url}/*` })).map((t) => t.id), "http://localhost");
    const popup = await context.newPage();
    await popup.addInitScript((id) => {
      const query = chrome.tabs.query.bind(chrome.tabs);
      chrome.tabs.query = async (filter) => (filter.active ? [await chrome.tabs.get(id)] : query(filter));
      window.close = () => {};
    }, tabId);
    popup.on("pageerror", (error) => errors.push(String(error)));
    await popup.setViewportSize({ width: 300, height: 220 });
    await popup.goto(`${base}/src/popup/popup.html`);
    await popup.getByRole("heading", { name: "Loja" }).waitFor();
    await shot(popup, "popup");
    await popup.getByRole("button", { name: "Marcar ponto" }).click();
    await overlay.until("o.marking");
    await popup.getByLabel("Ativar neste projeto").uncheck();
    await page.locator("visual-review-root").waitFor({ state: "detached" });
    await popup.getByLabel("Ativar neste projeto").check();
    await page.locator("visual-review-root").waitFor({ state: "attached" });
    await popup.close();
  });

  await step("template personalizado vale e variável desconhecida é recusada", async () => {
    await options.bringToFront();
    const form = options.locator("#template-form");
    await form.getByLabel("Título da issue").fill("{{nada}}");
    await form.getByRole("button", { name: "Salvar template" }).click();
    await form.getByText("Variáveis desconhecidas: {{nada}}").waitFor();
    await form.getByLabel("Título da issue").fill("{{tag}} em {{path}}");
    await form.getByRole("button", { name: "Salvar template" }).click();
    await form.getByText("Template salvo.").waitFor();
    await page.bringToFront();
    await overlay.run("(o.startMarking(), true)");
    await page.mouse.click(...(await center(page, "h1")));
    await overlay.until("$('dialog')");
    await page.keyboard.type("ok");
    await page.keyboard.press("Control+Enter");
    await overlay.until("!$('.toast').hidden");
    assert.equal(issues.at(-1).title, "h1 em /");
  });

  await step("reinjetar os scripts troca o overlay antigo por um que funciona", async () => {
    await page.evaluate(() => (document.querySelector("visual-review-root").old = true));
    await worker.evaluate(async () => {
      const [tab] = await chrome.tabs.query({ url: "http://localhost/*" });
      const files = ["src/content/capture.js", "src/content/styles.js", "src/content/overlay.js"];
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files });
    });
    await page.waitForFunction(() => document.querySelector("visual-review-root") && !document.querySelector("visual-review-root").old);
    assert.equal(await page.locator("visual-review-root").count(), 1);
    await page.bringToFront();
    await overlay.until("o.project");
    await overlay.run("(o.startMarking(), true)");
    await page.waitForFunction(() => getComputedStyle(document.body).cursor === "crosshair");
    await page.mouse.click(...(await center(page, "h1")));
    await page.waitForTimeout(200);
    await page.keyboard.type("depois de reinjetar");
    await page.keyboard.press("Control+Enter");
    await page.waitForTimeout(800);
    assert.ok(issues.at(-1).description.startsWith("depois de reinjetar"));
  });

  assert.deepEqual(errors, []);
} catch (error) {
  failed = true;
  console.error(error);
} finally {
  await context.close();
  server.close();
  fs.rmSync(work, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
