import { metaBlock } from "./notes.js";

export const PRIORITIES = { low: "Sugestão", normal: "Normal", high: "Urgente" };

export const VARIABLES = {
  comment: "Comentário (no título, em uma linha e com até 72 caracteres)",
  priority: "Prioridade escolhida",
  url: "URL completa",
  path: "Caminho da página",
  query: "Query string, com o ?",
  title: "Título da página",
  selector: "Seletor CSS do elemento",
  tag: "Tag HTML do elemento",
  element_text: "Resumo legível do elemento",
  viewport: "Largura × altura da janela",
  rel_x: "Posição horizontal do clique no elemento, em %",
  rel_y: "Posição vertical do clique no elemento, em %",
  page_x: "Posição horizontal do clique na página, em %",
  page_y: "Posição vertical do clique na página, em px",
  timestamp: "Data e hora do envio, em ISO 8601",
};

export const DEFAULT_TEMPLATE = {
  title: "[Revisão] {{path}}: {{comment}}",
  body: `{{comment}}

---

- **Página:** <{{url}}>
- **Título da página:** \`{{title}}\`
- **Prioridade:** {{priority}}
- **Elemento:** \`{{tag}}\`
- **Texto do elemento:** \`{{element_text}}\`
- **Seletor CSS:** \`{{selector}}\`
- **Posição no elemento:** {{rel_x}} × {{rel_y}}
- **Viewport:** {{viewport}}
- **Registrado em:** {{timestamp}}
`,
};

const PLACEHOLDER = /\{\{\s*(\w+)\s*\}\}/g;
const MAX_TITLE = 255;
const MAX_TITLE_COMMENT = 72;

function oneLine(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function truncate(text, max) {
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}

function inline(value) {
  return oneLine(value).replaceAll("`", "'");
}

function percent(value, scale) {
  return `${Math.round((Number(value) || 0) / (scale / 1000)) / 10}%`;
}

function replace(text, values) {
  return text.replace(PLACEHOLDER, (match, name) => (Object.hasOwn(values, name) ? values[name] : match));
}

function hasOnlyEmptyValues(line, values) {
  const names = [...line.matchAll(PLACEHOLDER)].map((match) => match[1]);
  return names.length > 0 && names.every((name) => values[name] === "");
}

export function unknownVariables({ title, body }) {
  const names = [...`${title}\n${body}`.matchAll(PLACEHOLDER)].map((match) => match[1]);
  return [...new Set(names)].filter((name) => !Object.hasOwn(VARIABLES, name));
}

export function renderIssue(template, { capture, comment, priority, now = new Date() }) {
  const values = {
    comment: String(comment).trim(),
    priority: PRIORITIES[priority] ?? PRIORITIES.normal,
    url: inline(capture.url),
    path: inline(capture.page_path),
    query: inline(capture.page_query),
    title: inline(capture.page_title),
    selector: inline(capture.selector),
    tag: inline(capture.element_tag),
    element_text: inline(capture.element_text),
    viewport: `${Number(capture.viewport_width) || 0} × ${Number(capture.viewport_height) || 0}`,
    rel_x: percent(capture.element_rel_x, 1000),
    rel_y: percent(capture.element_rel_y, 1000),
    page_x: percent(capture.page_x_percent, 10000),
    page_y: `${Number(capture.page_y) || 0}px`,
    timestamp: now.toISOString(),
  };
  const titleValues = { ...values, comment: truncate(oneLine(comment), MAX_TITLE_COMMENT) };
  const body = template.body
    .split("\n")
    .filter((line) => !hasOnlyEmptyValues(line, values))
    .map((line) => replace(line, values))
    .join("\n");
  return { title: truncate(oneLine(replace(template.title, titleValues)), MAX_TITLE), body: `${body.trim()}\n\n${metaBlock({ capture, comment, priority })}` };
}
