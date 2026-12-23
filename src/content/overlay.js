(() => {
  const { captureElement, currentPath, describeElement, elementLabel, markingStyles, overlayStyles, pinPosition } =
    globalThis.VisualReview;
  const HOST_TAG = "visual-review-root";
  const BLOCKED_EVENTS = [
    "pointerdown", "pointerup", "mousedown", "mouseup", "touchstart", "touchend", "click", "dblclick", "auxclick", "contextmenu",
  ];
  const HOST_STYLE = {
    all: "initial", position: "fixed", inset: "0", width: "100vw", height: "100dvh", margin: "0", padding: "0",
    border: "0", background: "transparent", overflow: "visible", "pointer-events": "none", "z-index": "2147483647",
  };
  const STATUS_LABELS = { open: "Aberta", resolved: "Resolvida" };
  const PRIORITY_LABELS = { low: "Sugestão", normal: "Normal", high: "Urgente" };
  const TOAST_MS = 6000;

  function h(tag, props = {}, ...children) {
    const { dataset, ...rest } = props;
    const node = Object.assign(document.createElement(tag), rest);
    Object.assign(node.dataset, dataset);
    node.append(...children);
    return node;
  }

  function button(className, textContent, onClick, props = {}) {
    const node = h("button", { type: "button", className, textContent, ...props });
    if (onClick) node.addEventListener("click", onClick);
    return node;
  }

  function sheet(css) {
    const styles = new CSSStyleSheet();
    styles.replaceSync(css);
    return styles;
  }

  function shorten(text, max) {
    return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
  }

  function formatDate(value) {
    const date = new Date(value ?? NaN);
    if (Number.isNaN(date.getTime())) return "";
    return new Intl.DateTimeFormat("pt-BR", {
      day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
    }).format(date);
  }

  function noteDot(note) {
    return h("span", { className: "dot", dataset: { status: note.status, priority: note.priority } });
  }

  async function loadFonts() {
    const fonts = await chrome.runtime.sendMessage({ type: "fonts" });
    if (!Array.isArray(fonts)) return;
    for (const { family, weight, data } of fonts) {
      if ([...document.fonts].some((font) => font.family.replaceAll('"', "") === family && font.weight === weight)) continue;
      const bytes = Uint8Array.from(atob(data), (char) => char.charCodeAt(0));
      document.fonts.add(await new FontFace(family, bytes, { weight }).load());
    }
  }

  class Overlay {
    project = null;
    notes = [];
    loadError = "";
    selected = null;
    open = false;
    drawerOpen = false;
    marking = false;
    dialog = null;
    target = null;
    pointer = null;
    pins = new Map();
    listeners = new AbortController();
    markingSheet = sheet(markingStyles);

    constructor() {
      this.host = document.createElement(HOST_TAG);
      this.host.popover = "manual";
      for (const [name, value] of Object.entries(HOST_STYLE)) this.host.style.setProperty(name, value, "important");
      this.root = this.host.attachShadow({ mode: "closed" });
      this.root.adoptedStyleSheets = [sheet(overlayStyles)];
      this.build();
      this.path = currentPath();
      this.listen();
      this.ready = this.refresh();
    }

    listen() {
      const { signal } = this.listeners;
      const options = { capture: true, signal };
      addEventListener("keydown", (event) => this.onKeydown(event), options);
      for (const type of BLOCKED_EVENTS) {
        addEventListener(type, (event) => this.onPointerEvent(event), { ...options, passive: false });
      }
      addEventListener("mousemove", (event) => this.onMouseMove(event), options);
      addEventListener("scroll", () => this.schedule(), { ...options, passive: true });
      addEventListener("resize", () => this.schedule(), options);
      addEventListener("load", () => this.schedule(), options);
      document.addEventListener("visibilitychange", () => document.hidden || this.loadNotes(), { signal });
      navigation.addEventListener("currententrychange", () => this.onNavigate(), { signal });
      for (const type of ["keydown", "keyup", "keypress", "input", "focusin", "focusout", "paste", "copy", "cut"]) {
        this.host.addEventListener(type, (event) => event.stopPropagation());
      }

      this.observer = new MutationObserver(() => this.schedule());
      this.observer.observe(document.documentElement, {
        childList: true, subtree: true, attributes: true,
        attributeFilter: ["class", "style", "hidden", "open", "aria-hidden", "aria-expanded", "data-state"],
      });

      this.onMessage = (message, _sender, sendResponse) => {
        const handler = { refresh: () => this.refresh(), "start-marking": () => this.startFromPopup() }[message.type];
        if (!handler) return false;
        handler().then(() => sendResponse(true));
        return true;
      };
      chrome.runtime.onMessage.addListener(this.onMessage);
    }

    build() {
      this.highlight = h("div", { className: "highlight", hidden: true });
      this.highlightLabel = h("span", { className: "highlight-label" });
      this.highlight.append(this.highlightLabel);
      this.pinLayer = h("div", { className: "pins" });
      this.fab = button("fab", "Abrir Modo Revisão", () => this.openBar(), { title: "Alt+R" });

      this.barCount = h("span", { className: "bar-count" });
      this.barHint = h("p", { className: "bar-hint", textContent: "Clique no elemento. Esc cancela." });
      this.barError = h("p", { className: "error", role: "alert" });
      this.markButton = button("button button-primary mark", "Marcar ponto", () =>
        this.marking ? this.stopMarking() : this.startMarking(),
      );
      this.listButton = button("button list-toggle", "", () => this.setDrawer(!this.drawerOpen));
      this.pinsInput = h("input", { type: "checkbox" });
      this.resolvedInput = h("input", { type: "checkbox" });
      this.pinsInput.addEventListener("change", () => this.savePreferences());
      this.resolvedInput.addEventListener("change", () => this.savePreferences());
      const options = h(
        "div", { className: "options", role: "group", ariaLabel: "Pins" },
        h("span", { className: "options-label", textContent: "Pins" }),
        h("label", { className: "check" }, this.pinsInput, h("span", { textContent: "Mostrar pins" })),
        h("label", { className: "check" }, this.resolvedInput, h("span", { textContent: "Incluir resolvidos" })),
      );
      this.bar = h(
        "div", { className: "bar", hidden: true },
        h(
          "div", { className: "bar-head" }, h("span", { className: "bar-title", textContent: "Modo Revisão" }), this.barCount,
          button("button button-ghost minimize", "Minimizar", () => this.closeBar(), { title: "Alt+R" }),
        ),
        h("div", { className: "bar-actions" }, this.markButton, this.listButton),
        this.barHint, this.barError, options,
      );

      this.list = h("ul", { className: "list" });
      this.drawer = h(
        "aside", { className: "drawer", hidden: true, ariaLabel: "Lista desta página" },
        h(
          "div", { className: "drawer-head" }, h("h2", { className: "drawer-title", textContent: "Lista desta página" }),
          button("button button-ghost", "Fechar", () => this.setDrawer(false)),
        ),
        this.list,
      );
      this.card = h("section", { className: "card", hidden: true, ariaLabel: "Detalhe da anotação" });
      this.toast = h("div", { className: "toast", hidden: true, role: "status" });
      this.ui = h(
        "div", { className: "ui" },
        this.highlight, this.pinLayer, this.fab, this.bar, this.card, this.drawer, this.toast,
      );
      this.root.append(this.ui);
    }

    async refresh() {
      const context = await chrome.runtime.sendMessage({ type: "context" }).catch(() => null);
      this.project = context?.repo ? context : null;
      if (!this.project) {
        this.closeBar();
        this.select(null);
        this.setDrawer(false);
        this.dialog?.close();
        this.host.remove();
        return;
      }
      this.pinsInput.checked = this.project.overlay.pins;
      this.resolvedInput.checked = this.project.overlay.resolved;
      this.fonts ??= loadFonts().catch(() => {});
      this.render();
      this.show();
      this.loadNotes();
    }

    async send(message) {
      const failure = "A extensão não respondeu. Recarregue a página e tente de novo.";
      if (!this.isAlive()) return { ok: false, error: "A extensão foi atualizada. Recarregue a página." };
      try {
        return (await chrome.runtime.sendMessage(message)) ?? { ok: false, error: failure };
      } catch {
        return { ok: false, error: failure };
      }
    }

    async loadNotes() {
      if (!this.project || !this.isAlive()) return;
      const request = (this.request = Symbol("request"));
      const result = await this.send({ type: "list-notes", path: this.path, includeResolved: this.resolvedInput.checked });
      if (request !== this.request) return;
      this.loadError = result.ok ? "" : `Não foi possível carregar os pins. ${result.error}`;
      if (result.ok) this.notes = result.notes;
      this.renderNotes();
    }

    onNavigate() {
      const path = currentPath();
      if (path === this.path) return;
      this.path = path;
      this.notes = [];
      this.select(null);
      this.loadNotes();
    }

    async savePreferences() {
      this.renderNotes();
      await this.send({ type: "save-preferences", pins: this.pinsInput.checked, resolved: this.resolvedInput.checked });
      this.loadNotes();
    }

    show() {
      if (!this.host.isConnected) document.documentElement.append(this.host);
      if (!this.host.matches(":popover-open")) this.host.showPopover();
      this.schedule();
    }

    // Sair e voltar à top layer coloca o overlay acima de diálogos que o site abriu depois dele.
    raise() {
      if (this.host.matches(":popover-open")) this.host.hidePopover();
      this.show();
    }

    destroy() {
      this.stopMarking();
      this.listeners.abort();
      this.observer.disconnect();
      this.host.remove();
      if (this.isAlive()) chrome.runtime.onMessage.removeListener(this.onMessage);
    }

    isAlive() {
      return Boolean(chrome.runtime?.id);
    }

    async startFromPopup() {
      await this.ready;
      if (!this.project || this.dialog) return;
      this.openBar();
      this.startMarking();
    }

    // Um dialog modal do site deixa a barra inerte, então nesse caso a marcação começa direto.
    openBar() {
      this.open = true;
      this.raise();
      this.render();
      this.loadNotes();
      if (document.querySelector("dialog:modal")) this.startMarking();
    }

    closeBar() {
      this.open = false;
      this.stopMarking();
      this.render();
    }

    setDrawer(open) {
      this.drawerOpen = open;
      this.drawer.hidden = !open;
      this.render();
    }

    visibleNotes() {
      return this.notes.filter((note) => note.status !== "resolved" || this.resolvedInput.checked);
    }

    render() {
      const count = this.visibleNotes().length;
      this.fab.hidden = this.open;
      this.bar.hidden = !this.open;
      this.barCount.textContent = count === 1 ? "1 anotação" : `${count} anotações`;
      this.listButton.textContent = `Lista desta página (${count})`;
      this.listButton.ariaExpanded = String(this.drawerOpen);
      this.markButton.textContent = this.marking ? "Cancelar marcação" : "Marcar ponto";
      this.markButton.ariaPressed = String(this.marking);
      this.barHint.hidden = !this.marking;
      this.pinLayer.classList.toggle("is-marking", this.marking);
      this.barError.textContent = this.loadError;
      this.barError.hidden = !this.loadError;
    }

    renderNotes() {
      this.render();
      this.renderPins();
      this.renderList();
      this.renderCard();
    }

    renderPins() {
      this.pins.clear();
      this.pinLayer.hidden = !this.pinsInput.checked;
      this.pinLayer.replaceChildren(
        ...this.visibleNotes().map((note) => {
          const selected = note.number === this.selected;
          const pin = button(`pin${selected ? " is-selected" : ""}`, "", () => this.select(note.number), {
            dataset: { status: note.status, priority: note.priority },
            ariaLabel: `Anotação #${note.number}: ${shorten(note.comment, 120)}`,
            ariaPressed: String(selected),
          });
          pin.append(h("span", { className: "pin-dot", textContent: note.number }));
          this.pins.set(note, pin);
          return pin;
        }),
      );
      this.positionPins();
    }

    positionPins() {
      if (this.pinLayer.hidden) return;
      for (const [note, pin] of this.pins) {
        const { x, y } = pinPosition(note);
        pin.style.left = `${x}px`;
        pin.style.top = `${y}px`;
      }
    }

    schedule() {
      if (this.frame || !this.host.isConnected) return;
      this.frame = requestAnimationFrame(() => {
        this.frame = null;
        this.positionPins();
        this.updateHighlight();
      });
    }

    renderList() {
      const rows = this.visibleNotes().map((note) => {
        const item = button(`list-item${note.number === this.selected ? " is-selected" : ""}`, "", () => {
          this.setDrawer(false);
          this.select(note.number);
          this.scrollTo(note);
        });
        item.append(
          h(
            "span", { className: "list-head" }, noteDot(note), h("span", { className: "list-id", textContent: `#${note.number}` }),
            h("span", { className: "list-meta", textContent: `${STATUS_LABELS[note.status]}, ${PRIORITY_LABELS[note.priority]}` }),
          ),
          h("span", { className: "list-comment", textContent: note.comment }),
          h("span", { className: "list-element", textContent: shorten(note.element_text || note.selector, 72) }),
        );
        return h("li", {}, item);
      });
      if (!rows.length) rows.push(h("li", { className: "list-empty", textContent: "Nenhuma anotação nesta página" }));
      this.list.replaceChildren(...rows);
    }

    select(number) {
      this.selected = number;
      this.renderNotes();
    }

    scrollTo(note) {
      const behavior = matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
      const { element } = pinPosition(note);
      if (element) element.scrollIntoView({ block: "center", behavior });
      else scrollTo({ top: Math.max(0, note.page_y - 180), behavior });
    }

    renderCard() {
      const note = this.notes.find((item) => item.number === this.selected);
      const key = note ? JSON.stringify(note) : "";
      if (key === this.cardKey) return;
      this.cardKey = key;
      this.card.hidden = !note;
      this.card.replaceChildren();
      if (!note) return;

      const date = formatDate(note.createdAt);
      const meta = h(
        "div", { className: "meta" },
        h("span", { textContent: [note.author || "Sem autor", date].filter(Boolean).join(", ") }),
        h("span", { textContent: `Prioridade: ${PRIORITY_LABELS[note.priority]}` }),
      );
      if (note.element_text) meta.append(h("span", { className: "element", textContent: note.element_text }));
      meta.append(h("code", { className: "selector", textContent: note.selector }));
      this.card.append(
        h(
          "div", { className: "card-head" },
          h("h2", { className: "card-title" }, "Anotação ", h("span", { className: "id", textContent: `#${note.number}` })),
          noteDot(note), h("span", { className: "card-status", textContent: STATUS_LABELS[note.status] }),
          button("button button-ghost card-close", "Fechar", () => this.select(null), { ariaLabel: "Fechar detalhe" }),
        ),
        h("p", { className: "comment", textContent: note.comment }),
        meta,
        h(
          "div", { className: "section" },
          h("a", {
            className: "issue-link", href: note.url, target: "_blank", rel: "noopener noreferrer", textContent: `Issue #${note.number}`,
          }),
        ),
        note.status === "resolved" ? this.reopenSection(note) : this.resolveSection(note),
      );
    }

    resolveSection(note) {
      const input = h("textarea", { className: "textarea", maxLength: 1000, rows: 3, placeholder: "Opcional" });
      const submit = button("button", "Marcar como resolvida", () => this.updateNote(note, true, input.value, submit));
      return h(
        "div", { className: "section" },
        h("label", { className: "field" }, h("span", { className: "field-label", textContent: "Nota de resolução" }), input),
        h("p", { className: "hint", textContent: "Vai como comentário na issue, que é fechada." }),
        h("div", { className: "inline-actions" }, submit),
      );
    }

    reopenSection(note) {
      const submit = button("button", "Reabrir", () => this.updateNote(note, false, "", submit));
      const date = formatDate(note.closedAt);
      return h(
        "div", { className: "section" },
        h("p", { className: "meta", textContent: date ? `Resolvida em ${date}` : "Resolvida" }),
        h("div", { className: "inline-actions" }, submit),
      );
    }

    async updateNote(note, resolved, comment, submit) {
      const label = submit.textContent;
      submit.disabled = true;
      submit.textContent = "Salvando...";
      const result = await this.send({ type: "update-note", number: note.number, resolved, comment });
      submit.disabled = false;
      submit.textContent = label;
      if (!result.ok) return this.showToast(result.error);
      this.request = null;
      const index = this.notes.indexOf(this.notes.find((item) => item.number === note.number));
      if (result.note && index >= 0) this.notes = this.notes.with(index, result.note);
      if (this.selected === note.number && resolved) this.selected = null;
      this.renderNotes();
      this.showToast(result.warning ?? `Anotação #${note.number} ${resolved ? "resolvida" : "reaberta"}`);
    }

    startMarking() {
      if (this.dialog) return;
      this.marking = true;
      this.raise();
      this.hideToast();
      if (!document.adoptedStyleSheets.includes(this.markingSheet)) {
        document.adoptedStyleSheets = [...document.adoptedStyleSheets, this.markingSheet];
      }
      this.render();
    }

    stopMarking() {
      if (!this.marking) return;
      this.marking = false;
      this.pointer = null;
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter((item) => item !== this.markingSheet);
      this.updateHighlight();
      this.render();
    }

    onKeydown(event) {
      if (!this.isAlive()) return this.destroy();
      if (!this.project || this.dialog) return;
      const shortcut = event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && event.code === "KeyR";
      if (shortcut && !event.repeat) {
        if (this.open) this.closeBar();
        else this.openBar();
      } else if (event.key === "Escape" && this.marking) {
        this.stopMarking();
      } else if (event.key === "Escape" && this.selected !== null) {
        this.select(null);
      } else if (event.key === "Escape" && this.drawerOpen) {
        this.setDrawer(false);
      } else if (!shortcut) {
        return;
      }
      event.preventDefault();
      event.stopImmediatePropagation();
    }

    onPointerEvent(event) {
      if (!this.marking || event.target === this.host) return;
      event.stopImmediatePropagation();
      if (!event.type.startsWith("touch")) event.preventDefault();
      if (event.type !== "click") return;
      if (!this.isAlive()) return this.destroy();
      const target = this.pick(event.clientX, event.clientY);
      if (!target) return;
      const capture = captureElement(target, event);
      const label = this.describe(target, 80);
      this.stopMarking();
      this.openDialog(capture, label);
    }

    onMouseMove(event) {
      if (!this.marking) return;
      this.pointer = { x: event.clientX, y: event.clientY };
      this.schedule();
    }

    // markingStyles tira os pointer events de iframes e controles desabilitados, que engoliriam o clique;
    // por isso eles são procurados pela posição, dentro do elemento encontrado.
    pick(x, y) {
      const found = document.elementFromPoint(x, y);
      if (!found || found === this.host) return null;
      const inert = [...found.querySelectorAll("iframe, button:disabled, input:disabled, select:disabled, textarea:disabled")];
      const covered = inert.findLast((item) => {
        const rect = item.getBoundingClientRect();
        return item.checkVisibility() && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
      });
      const target = covered ?? found;
      return target === document.documentElement || target === document.body ? null : target;
    }

    describe(el, max) {
      const text = /^h[1-6]$/.test(el.localName) ? "" : describeElement(el);
      return text ? `${elementLabel(el)}, "${shorten(text, max)}"` : elementLabel(el);
    }

    updateHighlight() {
      const target = this.marking && this.pointer ? this.pick(this.pointer.x, this.pointer.y) : null;
      this.highlight.hidden = !target;
      if (target && target !== this.target) this.highlightLabel.textContent = this.describe(target, 60);
      this.target = target;
      if (!target) return;
      const rect = target.getBoundingClientRect();
      Object.assign(this.highlight.style, {
        left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px`,
      });
      this.highlight.dataset.placement = rect.top < 34 ? "inside" : "above";
    }

    openDialog(capture, label) {
      const comment = h("textarea", {
        className: "textarea", name: "comment", required: true, maxLength: 5000, rows: 4, placeholder: "Descreva o ajuste",
      });
      const priorities = Object.entries(PRIORITY_LABELS).map(([value, text]) =>
        h(
          "label", { className: "priority-option" },
          h("input", { type: "radio", name: "priority", value, checked: value === "normal" }), h("span", { textContent: text }),
        ),
      );
      const labels = h("input", {
        className: "input", type: "text", name: "labels", value: this.project.labels.join(", "), autocomplete: "off",
      });
      const error = h("p", { className: "error", hidden: true, role: "alert" });
      const cancel = button("button", "Cancelar", () => dialog.close());
      const submit = h("button", { className: "button button-primary", type: "submit", textContent: "Salvar anotação" });
      const form = h(
        "form", { className: "modal-form", noValidate: true },
        h("h2", { className: "modal-title", id: "title", textContent: "Nova anotação" }),
        h(
          "div", { className: "modal-context" },
          h("p", { textContent: `${label}, ${capture.selector}` }),
          h("p", { textContent: shorten(capture.url, 200) }),
          h("p", { textContent: `${this.project.provider}, ${this.project.repo}` }),
        ),
        h("label", { className: "field" }, h("span", { className: "label", textContent: "Comentário" }), comment),
        h(
          "fieldset", { className: "priority" }, h("legend", { className: "label", textContent: "Prioridade" }),
          h("div", { className: "priority-options" }, ...priorities),
        ),
        h("label", { className: "field" }, h("span", { className: "label", textContent: "Labels, separadas por vírgula" }), labels),
        error,
        h("div", { className: "modal-actions" }, cancel, submit),
      );
      const dialog = h("dialog", { className: "modal" }, form);
      dialog.setAttribute("aria-labelledby", "title");
      this.dialog = dialog;

      const showError = (message) => {
        error.textContent = message;
        error.hidden = false;
      };
      let sending = false;
      const save = async () => {
        if (sending) return;
        if (!comment.value.trim()) {
          showError("Escreva um comentário.");
          comment.focus();
          return;
        }
        sending = true;
        error.hidden = true;
        submit.disabled = cancel.disabled = true;
        submit.textContent = "Salvando...";
        const result = await this.send({
          type: "create-issue",
          capture,
          comment: comment.value,
          priority: new FormData(form).get("priority"),
          labels: labels.value.split(",").map((item) => item.trim()).filter(Boolean),
        });
        sending = false;
        if (result.ok) {
          dialog.close();
          this.addNote(result);
          return;
        }
        submit.disabled = cancel.disabled = false;
        submit.textContent = "Salvar anotação";
        showError(result.error);
      };

      form.addEventListener("submit", (event) => {
        event.preventDefault();
        save();
      });
      comment.addEventListener("input", () => (error.hidden = true));
      comment.addEventListener("keydown", (event) => {
        if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) save();
      });
      dialog.addEventListener("cancel", (event) => {
        if (sending) event.preventDefault();
      });
      dialog.addEventListener("close", () => {
        dialog.remove();
        this.dialog = null;
      });
      this.ui.append(dialog);
      dialog.showModal();
      comment.focus();
    }

    addNote({ number, url, note }) {
      if (note?.page_path === this.path) {
        this.request = null;
        this.notes = [...this.notes.filter((item) => item.number !== number), note];
        this.renderNotes();
      }
      const link = h("a", { href: url, target: "_blank", rel: "noopener noreferrer", textContent: "Abrir issue" });
      this.showToast(`Anotação #${number} salva`, link);
    }

    showToast(text, ...extra) {
      this.toast.replaceChildren(h("span", { textContent: text }), ...extra);
      this.toast.hidden = false;
      clearTimeout(this.toastTimer);
      this.toastTimer = setTimeout(() => this.hideToast(), TOAST_MS);
    }

    hideToast() {
      clearTimeout(this.toastTimer);
      this.toast.hidden = true;
    }
  }

  globalThis.VisualReview.overlay?.destroy();
  document.querySelectorAll(HOST_TAG).forEach((host) => host.remove());
  globalThis.VisualReview.overlay = new Overlay();
})();
