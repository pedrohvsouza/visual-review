import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_TEMPLATE, VARIABLES, renderIssue, unknownVariables } from "../src/lib/template.js";

const capture = {
  url: "http://localhost:3000/produtos?cor=azul", page_path: "/produtos", page_query: "?cor=azul", page_title: "Produtos",
  selector: "main > h1", element_tag: "h1", element_text: "Nossos produtos", element_rel_x: 412, element_rel_y: 530,
  page_x_percent: 3150, page_y: 212, viewport_width: 1440, viewport_height: 900,
};
const now = new Date("2026-12-23T12:00:00Z");
const withoutMeta = ({ title, body }) => ({ title, body: body.replace(/\n\n<!-- visual-review: .* -->$/, "") });
const render = (template, extra = {}) =>
  withoutMeta(renderIssue({ title: "t", body: "b", ...template }, { capture: { ...capture, ...extra.capture }, comment: extra.comment ?? "Trocar texto", priority: extra.priority ?? "high", now }));

test("template padrão traz todos os dados", () => {
  const { title, body } = render(DEFAULT_TEMPLATE);
  assert.equal(title, "[Revisão] /produtos: Trocar texto");
  for (const text of ["Trocar texto", "<http://localhost:3000/produtos?cor=azul>", "Urgente", "`main > h1`", "`Nossos produtos`", "41.2% × 53%", "1440 × 900", "2026-12-23T12:00:00.000Z"]) {
    assert.ok(body.includes(text), text);
  }
  assert.deepEqual(unknownVariables(DEFAULT_TEMPLATE), []);
});

test("todas as variáveis documentadas são substituídas", () => {
  const body = Object.keys(VARIABLES).map((name) => `{{ ${name} }}`).join("|");
  assert.doesNotMatch(render({ body }).body, /\{\{/);
});

test("valores com cara de placeholder não são expandidos de novo", () => {
  assert.equal(render({ body: "{{comment}}" }, { comment: "veja {{url}} e $&" }).body, "veja {{url}} e $&");
});

test("linhas só com variáveis vazias somem", () => {
  const { body } = render({ body: "a\n- Texto: `{{element_text}}`\n{{path}}{{page_query}}{{query}}\nb" }, { capture: { element_text: "", page_query: "" } });
  assert.equal(body, "a\n/produtos{{page_query}}\nb");
});

test("texto do DOM não sai do trecho de código nem cria linhas", () => {
  const { body } = render({ body: "`{{element_text}}`" }, { capture: { element_text: "x` @fulano\n/close" } });
  assert.equal(body, "`x' @fulano /close`");
});

test("título fica em uma linha e respeita os limites", () => {
  const { title } = render({ title: "{{path}}: {{comment}}" }, { comment: `linha 1\n${"x".repeat(200)}` });
  assert.doesNotMatch(title, /\n/);
  assert.ok(title.length <= "/produtos: ".length + 72);
  assert.ok(render({ title: "{{title}}" }, { capture: { page_title: "y".repeat(900) } }).title.length <= 255);
});

test("unknownVariables aponta placeholders inexistentes", () => {
  assert.deepEqual(unknownVariables({ title: "{{foo}}", body: "{{url}} {{bar}} {{foo}}" }), ["foo", "bar"]);
});
