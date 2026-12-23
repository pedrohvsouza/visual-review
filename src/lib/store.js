import { DEFAULT_TEMPLATE } from "./template.js";

const DEFAULTS = { accounts: [], projects: [], template: DEFAULT_TEMPLATE, overlay: { pins: true, resolved: false } };

export function loadState() {
  return chrome.storage.local.get(DEFAULTS);
}

export function saveState(changes) {
  return chrome.storage.local.set(changes);
}

export function parseLabels(text) {
  const labels = String(text ?? "").split(",").map((label) => label.trim()).filter(Boolean);
  return [...new Set(labels)];
}
