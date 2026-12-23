import test from "node:test";
import assert from "node:assert/strict";
import { metaBlock, parseNote } from "../src/lib/notes.js";

const capture = {
  url: "http://localhost:3000/a?token=x", page_path: "/a", selector: "main > h1", element_tag: "h1", element_text: "Olá",
  element_rel_x: 412, element_rel_y: 530, page_x_percent: 3150, page_y: 212,
};
const issue = (body, extra) => ({ number: 7, url: "https://x/7", closed: false, author: "ana", createdAt: "2026-12-23T12:00:00Z", body, ...extra });

test("o bloco oculto volta como anotação", () => {
  const note = parseNote(issue(`Texto livre\n\n${metaBlock({ capture, comment: " Trocar ", priority: "high" })}`));
  assert.equal(note.number, 7);
  assert.equal(note.status, "open");
  assert.equal(note.comment, "Trocar");
  assert.equal(note.priority, "high");
  assert.equal(note.selector, "main > h1");
  assert.equal(note.element_rel_x, 412);
  assert.equal(parseNote(issue(metaBlock({ capture, comment: "a", priority: "low" }), { closed: true, closedAt: "2026-12-24T00:00:00Z" })).status, "resolved");
});

test("texto do usuário não fecha o comentário, não menciona ninguém e volta intacto", () => {
  const comment = "fim --> <b>oi</b> --- @fulano #12\nlinha 2 \"aspas\" \\ {{url}}";
  const block = metaBlock({ capture, comment, priority: "normal" });
  assert.equal(block.match(/--/g).length, 2);
  assert.doesNotMatch(block.slice(4, -3), /[<>@#\n]/);
  assert.equal(parseNote(issue(block)).comment, comment);
});

test("a query string não vai para o bloco oculto", () => {
  assert.doesNotMatch(metaBlock({ capture, comment: "a", priority: "low" }), /token/);
});

test("issues comuns ou com bloco inválido são ignoradas", () => {
  for (const body of [null, undefined, "", "bug comum", "<!-- visual-review: {quebrado} -->", '<!-- visual-review: {"v":1} -->']) {
    assert.equal(parseNote(issue(body)), null);
  }
});

test("valores fora do esperado são contidos", () => {
  const note = parseNote(issue('<!-- visual-review: {"page_path":"/a","comment":5,"priority":"x","element_rel_x":1e9,"page_y":"1"} -->'));
  assert.deepEqual([note.comment, note.priority, note.element_rel_x, note.page_y, note.selector], ["", "normal", 1000, 0, ""]);
});
