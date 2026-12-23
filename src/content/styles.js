globalThis.VisualReview = {
  ...globalThis.VisualReview,
  markingStyles: `
    *, *::before, *::after { cursor: crosshair !important; }
    iframe, button:disabled, input:disabled, select:disabled, textarea:disabled { pointer-events: none !important; }
  `,
  overlayStyles: `
    *, *::before, *::after { box-sizing: border-box; }
    h2, p { margin: 0; }
    button { margin: 0; }

    .ui {
      --surface: #ffffff;
      --raised: #f4f4f5;
      --text: #171717;
      --text-2: #525252;
      --text-3: #6b6b6b;
      --line: rgba(23, 23, 23, 0.08);
      --line-strong: rgba(23, 23, 23, 0.14);
      --accent: #22606f;
      --accent-hover: #1a5563;
      --accent-soft: #e7eff1;
      --on-accent: #ffffff;
      --negative: #dc2626;
      --font: "Visual Review Sans", system-ui, -apple-system, "Segoe UI", sans-serif;
      --mono: "Visual Review Mono", ui-monospace, "SFMono-Regular", Menlo, monospace;
      --s-1: 4px;
      --s-2: 8px;
      --s-3: 12px;
      --s-4: 16px;
      --s-5: 20px;
      --s-6: 24px;
      --s-8: 32px;
      --r-tag: 6px;
      --r-control: 8px;
      --r-card: 12px;
      --r-panel: 16px;
      --shadow-sm: 0 1px 2px rgba(0, 0, 0, 0.05);
      --shadow-float: 0 8px 24px rgba(0, 0, 0, 0.06);
      --ease: cubic-bezier(0.22, 1, 0.36, 1);
      --t-fast: 140ms;
      color-scheme: light;
      color: var(--text);
      font-family: var(--font);
      font-size: 15px;
      line-height: 22px;
      text-align: left;
      -webkit-font-smoothing: antialiased;
    }

    .fab, .bar, .card, .drawer, .toast, .modal { pointer-events: auto; }

    .ui {
      --pin-open: var(--accent);
      --pin-high: #b42318;
      --pin-resolved: #15803d;
    }

    .ui [hidden] {
      display: none !important;
    }

    .ui :focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 2px;
    }

    .fab {
      position: fixed;
      right: var(--s-4);
      bottom: var(--s-4);
      z-index: 30;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      height: 36px;
      padding: 0 var(--s-3);
      background: var(--surface);
      border: 1px solid var(--line-strong);
      border-radius: var(--r-control);
      box-shadow: var(--shadow-float);
      color: var(--text-2);
      font-family: var(--font);
      font-size: 13px;
      line-height: 18px;
      font-weight: 500;
      cursor: pointer;
      transition: background-color var(--t-fast) var(--ease), border-color var(--t-fast) var(--ease),
        color var(--t-fast) var(--ease);
    }

    .fab:hover {
      background: var(--raised);
      border-color: var(--text-3);
      color: var(--text);
    }

    .bar {
      position: fixed;
      right: var(--s-4);
      bottom: var(--s-4);
      z-index: 30;
      display: flex;
      flex-direction: column;
      gap: var(--s-3);
      width: 288px;
      max-width: calc(100vw - var(--s-8));
      padding: var(--s-3);
      background: var(--surface);
      border: 1px solid var(--line-strong);
      border-radius: var(--r-card);
      box-shadow: var(--shadow-float);
      font-family: var(--font);
      color: var(--text);
    }

    .bar-head {
      display: flex;
      align-items: center;
      gap: var(--s-2);
      min-height: 28px;
    }

    .bar-title {
      font-size: 13px;
      line-height: 18px;
      font-weight: 500;
    }

    .bar-count {
      margin-right: auto;
      color: var(--text-3);
      font-family: var(--mono);
      font-size: 11px;
      line-height: 16px;
      white-space: nowrap;
    }

    .bar-actions {
      display: flex;
      flex-direction: column;
      gap: var(--s-2);
    }

    .button {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: var(--s-2);
      min-height: 32px;
      padding: 0 var(--s-3);
      background: var(--surface);
      border: 1px solid var(--line-strong);
      border-radius: var(--r-control);
      color: var(--text);
      font-family: var(--font);
      font-size: 13px;
      line-height: 18px;
      font-weight: 500;
      white-space: nowrap;
      cursor: pointer;
      transition: background-color var(--t-fast) var(--ease), border-color var(--t-fast) var(--ease),
        color var(--t-fast) var(--ease);
    }

    .button:hover {
      background: var(--raised);
    }

    .button[disabled],
    .button[aria-disabled="true"] {
      opacity: 0.5;
      cursor: not-allowed;
    }

    .button-primary {
      background: var(--accent);
      border-color: var(--accent);
      color: var(--on-accent);
    }

    .button-primary:hover {
      background: var(--accent-hover);
      border-color: var(--accent-hover);
      color: var(--on-accent);
    }

    .button-ghost {
      background: transparent;
      border-color: transparent;
      color: var(--text-2);
    }

    .button-ghost:hover {
      background: var(--raised);
      color: var(--text);
    }

    .mark[aria-pressed="true"] {
      background: var(--accent-soft);
      border-color: var(--accent);
      color: var(--accent);
    }

    .minimize {
      min-height: 28px;
      padding: 0 var(--s-2);
      font-size: 12px;
    }

    .options {
      display: flex;
      flex-direction: column;
      gap: var(--s-1);
      padding-top: var(--s-2);
      border-top: 1px solid var(--line);
    }

    .options-label {
      color: var(--text-3);
      font-size: 11px;
      line-height: 16px;
      font-weight: 500;
    }

    .check {
      display: flex;
      align-items: center;
      gap: var(--s-2);
      min-height: 28px;
      color: var(--text-2);
      font-size: 13px;
      line-height: 18px;
      cursor: pointer;
    }

    .check input {
      width: 16px;
      height: 16px;
      margin: 0;
      accent-color: var(--accent);
      cursor: pointer;
    }

    .pins {
      position: fixed;
      inset: 0;
      z-index: 15;
      pointer-events: none;
    }

    .pin {
      position: fixed;
      display: grid;
      place-items: center;
      width: 44px;
      height: 44px;
      padding: 0;
      background: transparent;
      border: 0;
      pointer-events: auto;
      cursor: pointer;
      transform: translate(-50%, -50%);
    }

    .pin-dot {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 28px;
      height: 28px;
      padding: 0 5px;
      background: var(--pin-open);
      border: 2px solid var(--surface);
      border-radius: 999px;
      box-shadow: 0 0 0 1px var(--line-strong), var(--shadow-sm);
      color: var(--on-accent);
      font-family: var(--mono);
      font-size: 11px;
      line-height: 1;
      font-weight: 500;
      font-variant-numeric: tabular-nums;
      transition: background-color var(--t-fast) var(--ease), border-color var(--t-fast) var(--ease);
    }

    .pin:hover .pin-dot {
      border-color: var(--accent-soft);
    }

    .pin[data-status="resolved"] .pin-dot {
      background: var(--pin-resolved);
    }

    .pin[data-priority="high"]:not([data-status="resolved"]) .pin-dot {
      background: var(--pin-high);
    }

    .pin.is-selected .pin-dot {
      box-shadow: 0 0 0 2px var(--surface), 0 0 0 4px var(--accent);
    }

    .pin:focus-visible {
      outline: none;
    }

    .pin:focus-visible .pin-dot {
      box-shadow: 0 0 0 2px var(--surface), 0 0 0 4px var(--accent);
    }

    .dot {
      display: inline-block;
      flex: none;
      width: 8px;
      height: 8px;
      background: var(--pin-open);
      border-radius: 50%;
    }

    .dot[data-status="resolved"] {
      background: var(--pin-resolved);
    }

    .dot[data-priority="high"]:not([data-status="resolved"]) {
      background: var(--pin-high);
    }

    .highlight {
      position: fixed;
      z-index: 60;
      pointer-events: none;
      border: 2px solid var(--accent);
      border-radius: var(--r-tag);
      background: rgba(34, 96, 111, 0.08);
    }

    .highlight-label {
      position: absolute;
      left: -2px;
      bottom: 100%;
      max-width: min(320px, calc(100vw - var(--s-8)));
      margin-bottom: var(--s-1);
      padding: 2px var(--s-2);
      overflow: hidden;
      background: var(--accent);
      border-radius: var(--r-tag);
      color: var(--on-accent);
      font-family: var(--font);
      font-size: 11px;
      line-height: 16px;
      font-weight: 500;
      white-space: nowrap;
      text-overflow: ellipsis;
    }

    .highlight[data-placement="inside"] .highlight-label {
      top: var(--s-1);
      bottom: auto;
      left: var(--s-1);
      margin: 0;
    }

    .drawer {
      position: fixed;
      top: 0;
      right: 0;
      bottom: 0;
      z-index: 45;
      display: flex;
      flex-direction: column;
      width: min(360px, 100vw);
      background: var(--surface);
      border-left: 1px solid var(--line);
      box-shadow: var(--shadow-float);
      font-family: var(--font);
      color: var(--text);
    }

    .drawer-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--s-3);
      min-height: 56px;
      padding: var(--s-3) var(--s-4);
      border-bottom: 1px solid var(--line);
    }

    .drawer-title {
      font-size: 15px;
      line-height: 22px;
      font-weight: 500;
    }

    .list {
      flex: 1;
      margin: 0;
      padding: 0;
      overflow-y: auto;
      list-style: none;
    }

    .list-empty {
      padding: var(--s-5) var(--s-4);
      color: var(--text-3);
      font-size: 13px;
      line-height: 20px;
    }

    .list-item {
      display: flex;
      flex-direction: column;
      gap: var(--s-1);
      width: 100%;
      min-height: 56px;
      padding: var(--s-3) var(--s-4);
      background: var(--surface);
      border: 0;
      border-bottom: 1px solid var(--line);
      color: var(--text);
      font-family: var(--font);
      text-align: left;
      cursor: pointer;
      transition: background-color var(--t-fast) var(--ease);
    }

    .list-item:hover,
    .list-item.is-selected {
      background: var(--raised);
    }

    .list-head {
      display: flex;
      align-items: center;
      gap: var(--s-2);
      color: var(--text-3);
      font-size: 11px;
      line-height: 16px;
    }

    .list-id {
      color: var(--text-2);
      font-family: var(--mono);
      font-weight: 500;
    }

    .list-meta {
      margin-left: auto;
      white-space: nowrap;
    }

    .list-comment {
      overflow: hidden;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      color: var(--text);
      font-size: 13px;
      line-height: 20px;
    }

    .list-element {
      overflow: hidden;
      color: var(--text-3);
      font-size: 12px;
      line-height: 18px;
      white-space: nowrap;
      text-overflow: ellipsis;
    }

    .card {
      position: fixed;
      top: var(--s-4);
      right: var(--s-4);
      z-index: 40;
      display: flex;
      flex-direction: column;
      gap: var(--s-3);
      width: 340px;
      max-width: calc(100vw - var(--s-8));
      max-height: calc(100dvh - var(--s-8));
      padding: var(--s-4);
      overflow-y: auto;
      background: var(--surface);
      border: 1px solid var(--line-strong);
      border-radius: var(--r-card);
      box-shadow: var(--shadow-float);
      font-family: var(--font);
      color: var(--text);
    }

    .card-head {
      display: flex;
      align-items: center;
      gap: var(--s-2);
    }

    .card-title {
      font-size: 14px;
      line-height: 20px;
      font-weight: 500;
    }

    .id {
      color: var(--text-2);
      font-family: var(--mono);
      font-weight: 500;
    }

    .card-status {
      color: var(--text-2);
      font-size: 12px;
      line-height: 16px;
      white-space: nowrap;
    }

    .card-close {
      margin-left: auto;
      min-height: 28px;
      padding: 0 var(--s-2);
      font-size: 12px;
    }

    .comment {
      font-size: 14px;
      line-height: 22px;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }

    .meta {
      display: flex;
      flex-direction: column;
      gap: 2px;
      color: var(--text-3);
      font-size: 12px;
      line-height: 18px;
    }

    .element {
      overflow-wrap: anywhere;
    }

    .selector {
      overflow-wrap: anywhere;
      color: var(--text-3);
      font-family: var(--mono);
      font-size: 11px;
      line-height: 16px;
    }

    .section {
      display: flex;
      flex-direction: column;
      gap: var(--s-2);
      padding-top: var(--s-3);
      border-top: 1px solid var(--line);
    }

    .field-label {
      color: var(--text-2);
      font-size: 13px;
      line-height: 18px;
      font-weight: 500;
    }

    .input,
    .textarea {
      width: 100%;
      min-height: 36px;
      padding: var(--s-2) var(--s-3);
      background: var(--surface);
      border: 1px solid var(--line-strong);
      border-radius: var(--r-control);
      color: var(--text);
      font-family: var(--font);
      font-size: 14px;
      line-height: 20px;
      transition: border-color var(--t-fast) var(--ease);
    }

    .textarea {
      min-height: 72px;
      resize: vertical;
    }

    .input:focus,
    .textarea:focus {
      outline: none;
      border-color: var(--accent);
      box-shadow: 0 0 0 3px var(--accent-soft);
    }

    .inline-actions,
    .modal-actions {
      display: flex;
      align-items: center;
      gap: var(--s-2);
    }

    .modal-actions {
      justify-content: flex-end;
    }

    .issue-link {
      display: inline-flex;
      align-items: center;
      min-height: 36px;
      color: var(--accent);
      font-size: 13px;
      line-height: 20px;
      font-weight: 500;
    }

    .issue-link:hover {
      color: var(--accent-hover);
    }

    .modal {
      width: 480px;
      max-width: calc(100vw - var(--s-8));
      max-height: calc(100dvh - var(--s-8));
      padding: var(--s-5);
      overflow-y: auto;
      background: var(--surface);
      border: 1px solid var(--line-strong);
      border-radius: var(--r-card);
      box-shadow: var(--shadow-float);
      font-family: var(--font);
      color: var(--text);
    }

    .modal-title {
      font-size: 17px;
      line-height: 24px;
      font-weight: 500;
    }

    .modal-context {
      overflow-wrap: anywhere;
      color: var(--text-3);
      font-family: var(--mono);
      font-size: 11px;
      line-height: 16px;
    }

    .modal .textarea {
      min-height: 112px;
      font-size: 15px;
      line-height: 22px;
    }

    .priority {
      margin: 0;
      padding: 0;
      border: 0;
    }

    .priority legend {
      margin-bottom: var(--s-2);
      padding: 0;
    }

    .priority-options {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: var(--s-2);
    }

    .priority-option {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 40px;
      padding: 0 var(--s-2);
      background: var(--surface);
      border: 1px solid var(--line-strong);
      border-radius: var(--r-control);
      color: var(--text-2);
      font-size: 13px;
      line-height: 18px;
      cursor: pointer;
      transition: background-color var(--t-fast) var(--ease), border-color var(--t-fast) var(--ease),
        color var(--t-fast) var(--ease);
    }

    .priority-option input {
      position: absolute;
      opacity: 0;
      pointer-events: none;
    }

    .priority-option:has(input:checked) {
      background: var(--accent-soft);
      border-color: var(--accent);
      color: var(--accent);
    }

    .priority-option:has(input:focus-visible) {
      outline: 2px solid var(--accent);
      outline-offset: 2px;
    }

    .error {
      color: var(--negative);
      font-size: 13px;
      line-height: 20px;
    }

    .toast {
      position: fixed;
      display: flex;
      gap: var(--s-3);
      left: 50%;
      bottom: var(--s-6);
      z-index: 80;
      max-width: calc(100vw - var(--s-8));
      padding: var(--s-2) var(--s-3);
      background: var(--surface);
      border: 1px solid var(--line-strong);
      border-radius: var(--r-control);
      box-shadow: var(--shadow-float);
      color: var(--text);
      font-family: var(--font);
      font-size: 13px;
      line-height: 20px;
      transform: translateX(-50%);
    }

    .pins.is-marking .pin { opacity: 0.45; pointer-events: none; }
    .modal::backdrop { background: rgba(23, 23, 23, 0.36); }
    .modal-form { display: flex; flex-direction: column; gap: var(--s-4); }
    .field { display: flex; flex-direction: column; gap: var(--s-2); }
    .label { font-size: 14px; line-height: 20px; font-weight: 500; }
    .hint { color: var(--text-3); font-size: 12px; line-height: 18px; }
    .bar-hint { color: var(--text-2); font-size: 13px; line-height: 18px; }
    .toast a { flex: none; color: var(--accent); font-weight: 500; }

    @media (max-width: 640px) {
      .fab {
        right: var(--s-3);
        bottom: calc(var(--s-3) + env(safe-area-inset-bottom, 0px));
        min-height: 44px;
        height: auto;
        padding: 0 var(--s-4);
        font-size: 14px;
      }

      .bar {
        right: var(--s-3);
        bottom: calc(var(--s-3) + env(safe-area-inset-bottom, 0px));
        left: var(--s-3);
        width: auto;
        max-width: none;
        padding: var(--s-4);
      }

      .bar .button,
      .card .button,
      .drawer .button {
        min-height: 44px;
        font-size: 14px;
      }

      .minimize,
      .card-close {
        min-height: 44px;
        padding: 0 var(--s-3);
      }

      .check {
        min-height: 44px;
        font-size: 14px;
      }

      .check input {
        width: 20px;
        height: 20px;
      }

      .card {
        top: auto;
        right: var(--s-2);
        bottom: calc(var(--s-2) + env(safe-area-inset-bottom, 0px));
        left: var(--s-2);
        width: auto;
        max-width: none;
        max-height: 74dvh;
        padding: var(--s-4);
        border-radius: var(--r-panel);
      }

      .drawer {
        width: 100vw;
        border-left: 0;
      }

      .list-item {
        padding: var(--s-3) var(--s-4);
      }

      .input,
      .textarea,
      .issue-link {
        min-height: 44px;
      }

      .priority-option {
        min-height: 44px;
      }

      .modal {
        max-height: calc(100dvh - var(--s-4));
        padding: var(--s-4);
      }

      .modal-actions {
        flex-direction: column-reverse;
      }

      .modal-actions .button {
        width: 100%;
        min-height: 44px;
        font-size: 14px;
      }

      .toast {
        bottom: calc(var(--s-4) + env(safe-area-inset-bottom, 0px));
        width: max-content;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .ui *,
      .ui *::before,
      .ui *::after {
        transition-duration: 0ms !important;
        animation-duration: 0ms !important;
        scroll-behavior: auto !important;
      }
    }
  `,
};
