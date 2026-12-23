const META_PATTERN = /<!-- visual-review: (\{.*\}) -->/;
const ESCAPES = { "<": "\\u003c", ">": "\\u003e", "@": "\\u0040", "#": "\\u0023", "--": "-\\u002d" };

export function metaBlock({ capture, comment, priority }) {
  const meta = {
    v: 1,
    comment: String(comment).trim(),
    priority,
    page_path: capture.page_path,
    selector: capture.selector,
    element_tag: capture.element_tag,
    element_text: capture.element_text,
    element_rel_x: capture.element_rel_x,
    element_rel_y: capture.element_rel_y,
    page_x_percent: capture.page_x_percent,
    page_y: capture.page_y,
  };
  // Sem estes escapes, o texto poderia fechar o comentário HTML ou mencionar pessoas e issues.
  return `<!-- visual-review: ${JSON.stringify(meta).replace(/--|[<>@#]/g, (match) => ESCAPES[match])} -->`;
}

function text(value, max) {
  return typeof value === "string" ? value.slice(0, max) : "";
}

function number(value, max) {
  return Number.isFinite(value) ? Math.min(max, Math.max(0, value)) : 0;
}

export function parseNote(issue) {
  const match = META_PATTERN.exec(issue.body ?? "");
  if (!match) return null;
  let meta;
  try {
    meta = JSON.parse(match[1]);
  } catch {
    return null;
  }
  if (!text(meta.page_path, 2000)) return null;
  return {
    number: issue.number,
    url: issue.url,
    status: issue.closed ? "resolved" : "open",
    author: text(issue.author, 200),
    createdAt: issue.createdAt ?? null,
    closedAt: issue.closed ? (issue.closedAt ?? null) : null,
    comment: text(meta.comment, 5000),
    priority: ["low", "normal", "high"].includes(meta.priority) ? meta.priority : "normal",
    page_path: text(meta.page_path, 2000),
    selector: text(meta.selector, 2000),
    element_tag: text(meta.element_tag, 100),
    element_text: text(meta.element_text, 300),
    element_rel_x: number(meta.element_rel_x, 1000),
    element_rel_y: number(meta.element_rel_y, 1000),
    page_x_percent: number(meta.page_x_percent, 10000),
    page_y: number(meta.page_y, 10_000_000),
  };
}
