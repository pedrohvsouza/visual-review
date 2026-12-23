(() => {
  const TAG_LABELS = {
    a: "Link", article: "Artigo", aside: "Lateral", audio: "Áudio", button: "Botão", canvas: "Canvas",
    details: "Detalhes", dialog: "Diálogo", div: "Bloco", fieldset: "Grupo", figcaption: "Legenda", figure: "Figura",
    footer: "Rodapé", form: "Formulário", h1: "Título principal", h2: "Título", h3: "Título", h4: "Título",
    h5: "Título", h6: "Título", header: "Cabeçalho", iframe: "Quadro", img: "Imagem", input: "Campo",
    label: "Rótulo", legend: "Legenda", li: "Item", main: "Conteúdo principal", nav: "Navegação", ol: "Lista",
    p: "Parágrafo", section: "Seção", select: "Seleção", span: "Texto", summary: "Resumo", svg: "Ícone",
    table: "Tabela", td: "Célula", textarea: "Campo de texto", th: "Cabeçalho da tabela", tr: "Linha",
    ul: "Lista", video: "Vídeo",
  };
  const TEST_ATTRIBUTES = ["data-testid", "data-test-id", "data-test", "data-cy", "data-qa"];
  const BOUNDARY_TAGS = new Set(["main", "header", "footer", "body"]);
  const IMAGE_CONTAINERS = "a, button, figure, article, li";
  const MIN_LEVELS = 5;
  const MAX_SUMMARY = 300;
  const GENERATED_ID = /[:«»]|^(radix|headlessui|react-aria|mui|ember|ext-gen)\b|\d{4,}|[0-9a-f]{8}-[0-9a-f]{4}/i;

  const collapse = (value) => String(value ?? "").replace(/\s+/g, " ").trim();
  const truncate = (text, max = MAX_SUMMARY) => (text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`);
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const tagOf = (el) => el.localName.toLowerCase();

  function isUnique(selector, el) {
    const found = el.ownerDocument.querySelectorAll(selector);
    return found.length === 1 && found[0] === el;
  }

  function anchorSelector(el) {
    for (const name of TEST_ATTRIBUTES) {
      const value = el.getAttribute(name);
      if (!value?.trim()) continue;
      const selector = `[${name}="${CSS.escape(value)}"]`;
      if (isUnique(selector, el)) return selector;
    }
    const id = el.getAttribute("id") ?? "";
    if (/^[a-z]/i.test(id) && id.length <= 60 && !GENERATED_ID.test(id)) {
      const selector = `#${CSS.escape(id)}`;
      if (isUnique(selector, el)) return selector;
    }
    return "";
  }

  function segment(el) {
    const tag = CSS.escape(tagOf(el));
    const siblings = [...(el.parentElement?.children ?? [])].filter((item) => item.localName === el.localName);
    return siblings.length > 1 ? `${tag}:nth-of-type(${siblings.indexOf(el) + 1})` : tag;
  }

  function buildSelector(el) {
    const parts = [];
    for (let node = el; node; node = node.parentElement) {
      const anchor = anchorSelector(node);
      parts.unshift(anchor || segment(node));
      if (anchor) break;
      const boundary = BOUNDARY_TAGS.has(tagOf(node));
      if ((boundary || parts.length >= MIN_LEVELS) && isUnique(parts.join(" > "), el)) break;
    }
    return parts.join(" > ");
  }

  function compactImageSrc(src) {
    if (!src || /^(data|blob):/i.test(src)) return "";
    try {
      let url = new URL(src, location.href);
      const inner = /\/_(next|vercel)\/image$/.test(url.pathname) && url.searchParams.get("url");
      if (inner) url = new URL(inner, location.href);
      return url.pathname;
    } catch {
      return "";
    }
  }

  function describeImage(img) {
    let label = collapse(img.getAttribute("alt")) || collapse(img.getAttribute("aria-label"));
    const container = label ? null : img.closest(IMAGE_CONTAINERS);
    if (container) {
      label =
        collapse(container.querySelector("h1, h2, h3, h4, h5, h6")?.innerText) ||
        collapse(container.getAttribute("aria-label")) ||
        collapse(container.innerText);
    }
    const src = compactImageSrc(img.getAttribute("src"));
    return truncate(label && src ? `${label} (${src})` : label || src);
  }

  function describeElement(el) {
    if (tagOf(el) === "img") return describeImage(el);
    for (const name of ["aria-label", "alt", "placeholder", "title"]) {
      const value = collapse(el.getAttribute(name));
      if (value) return truncate(value);
    }
    return truncate(collapse(el instanceof HTMLElement ? el.innerText : el.textContent));
  }

  function elementLabel(el) {
    return TAG_LABELS[tagOf(el)] ?? tagOf(el);
  }

  function currentPath() {
    return location.pathname.replace(/\/+$/, "") || "/";
  }

  function findElement(selector) {
    try {
      return document.querySelector(selector);
    } catch {
      return null;
    }
  }

  function pinPosition(note) {
    const element = findElement(note.selector);
    const rect = element?.getBoundingClientRect();
    if (rect?.width > 0 && rect.height > 0) {
      return {
        element,
        x: rect.left + (rect.width * note.element_rel_x) / 1000,
        y: rect.top + (rect.height * note.element_rel_y) / 1000,
      };
    }
    const docWidth = document.documentElement.scrollWidth || innerWidth;
    return { element: null, x: (docWidth * note.page_x_percent) / 10000 - scrollX, y: note.page_y - scrollY };
  }

  function captureElement(el, { clientX, clientY }) {
    const rect = el.getBoundingClientRect();
    const docWidth = document.documentElement.scrollWidth || innerWidth;
    const relative = (offset, size) => (size > 0 ? clamp(Math.round((offset / size) * 1000), 0, 1000) : 0);
    return {
      url: location.href,
      page_path: currentPath(),
      page_query: location.search,
      page_title: document.title,
      selector: buildSelector(el),
      element_tag: tagOf(el),
      element_text: describeElement(el),
      element_rel_x: relative(clientX - rect.left, rect.width),
      element_rel_y: relative(clientY - rect.top, rect.height),
      page_x_percent: clamp(Math.round(((clientX + scrollX) / docWidth) * 10000), 0, 10000),
      page_y: Math.max(0, Math.round(clientY + scrollY)),
      viewport_width: innerWidth,
      viewport_height: innerHeight,
    };
  }

  globalThis.VisualReview = {
    ...globalThis.VisualReview, buildSelector, captureElement, currentPath, describeElement, elementLabel, pinPosition,
  };
})();
