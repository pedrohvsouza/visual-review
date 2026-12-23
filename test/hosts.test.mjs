import test from "node:test";
import assert from "node:assert/strict";
import { accountOrigins, findProject, hostOrigins, normalizeHost, parseHosts } from "../src/lib/hosts.js";

test("normalizeHost aceita URLs coladas, portas e curingas", () => {
  assert.equal(normalizeHost("https://Staging.MeuSite.com/rota?x=1#a"), "staging.meusite.com");
  assert.equal(normalizeHost("localhost:3000"), "localhost:3000");
  assert.equal(normalizeHost("http://localhost:3000/"), "localhost:3000");
  assert.equal(normalizeHost("*.meusite.com"), "*.meusite.com");
  assert.equal(normalizeHost("*.meusite.com:8443"), "*.meusite.com:8443");
  assert.equal(normalizeHost("127.0.0.1:8080"), "127.0.0.1:8080");
  assert.equal(normalizeHost("ação.com"), new URL("http://ação.com").hostname);
});

test("normalizeHost recusa entradas inválidas", () => {
  for (const value of ["", "*", "*.", "a b", "foo.*.com", "site.com:porta", "<all_urls>"]) assert.equal(normalizeHost(value), null, value);
});

test("parseHosts separa válidos de inválidos e remove repetidos", () => {
  assert.deepEqual(parseHosts("a.com\nhttps://a.com/x, b.com\n*.*"), { hosts: ["a.com", "b.com"], invalid: ["*.*"] });
});

test("findProject respeita porta, curinga e especificidade", () => {
  const projects = [
    { id: "any", hosts: ["localhost"] },
    { id: "port", hosts: ["localhost:3000"] },
    { id: "wild", hosts: ["*.site.com"] },
    { id: "deep", hosts: ["*.app.site.com"] },
    { id: "exact", hosts: ["staging.site.com"] },
  ];
  const idFor = (url) => findProject(projects, url)?.id;
  assert.equal(idFor("http://localhost:3000/a"), "port");
  assert.equal(idFor("http://localhost:4000/a"), "any");
  assert.equal(idFor("https://site.com/"), "wild");
  assert.equal(idFor("https://x.app.site.com/"), "deep");
  assert.equal(idFor("https://staging.site.com/"), "exact");
  assert.equal(idFor("https://notsite.com/"), undefined);
  assert.equal(idFor("chrome://extensions"), undefined);
});

test("porta padrão do protocolo casa com a porta explícita", () => {
  assert.ok(findProject([{ hosts: ["a.com:443"] }], "https://a.com/"));
  assert.equal(findProject([{ hosts: ["a.com:443"] }], "http://a.com/"), null);
});

test("origens de permissão não levam porta", () => {
  assert.deepEqual(hostOrigins("localhost:3000"), ["http://localhost/*", "https://localhost/*"]);
  assert.deepEqual(accountOrigins({ provider: "gitlab", baseUrl: "https://git.empresa.com:8443/gitlab" }), ["https://git.empresa.com/*"]);
  assert.deepEqual(accountOrigins({ provider: "github", baseUrl: "https://github.com" }), []);
});
