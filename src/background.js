import { findProject, hostOrigins } from "./lib/hosts.js";
import { parseNote } from "./lib/notes.js";
import { ProviderError, PROVIDERS, commentIssue, createIssue, listIssues, setIssueClosed } from "./lib/providers.js";
import { loadState, saveState } from "./lib/store.js";
import { PRIORITIES, renderIssue } from "./lib/template.js";

const SCRIPT_ID = "overlay";
const CONTENT_FILES = ["src/content/capture.js", "src/content/styles.js", "src/content/overlay.js"];
const FONTS = [
  { family: "Visual Review Sans", weight: "400", file: "ibm-plex-sans-latin-400-normal.woff2" },
  { family: "Visual Review Sans", weight: "500", file: "ibm-plex-sans-latin-500-normal.woff2" },
  { family: "Visual Review Mono", weight: "400", file: "ibm-plex-mono-latin-400-normal.woff2" },
  { family: "Visual Review Mono", weight: "500", file: "ibm-plex-mono-latin-500-normal.woff2" },
];
const MAX_COMMENT = 5000;
const NOTES_TTL_MS = 15000;
const NO_PROJECT = { ok: false, error: "Este site não está mais associado a um projeto ativo." };

chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });

let syncing = Promise.resolve();

function scheduleSync() {
  syncing = syncing.then(syncContentScripts).catch((error) => console.error("Falha ao sincronizar os sites", error));
  return syncing;
}

async function syncContentScripts() {
  const { projects } = await loadState();
  const origins = [...new Set(projects.filter((p) => p.enabled).flatMap((p) => p.hosts.flatMap(hostOrigins)))];
  const matches = [];
  for (const origin of origins) {
    if (await chrome.permissions.contains({ origins: [origin] })) matches.push(origin);
  }

  const registered = await chrome.scripting.getRegisteredContentScripts({ ids: [SCRIPT_ID] });
  if (registered.length) await chrome.scripting.unregisterContentScripts({ ids: [SCRIPT_ID] });
  if (matches.length) {
    await chrome.scripting.registerContentScripts([
      { id: SCRIPT_ID, matches, js: CONTENT_FILES, runAt: "document_idle" },
    ]);
  }

  const tabs = await chrome.tabs.query({});
  await Promise.all(tabs.map((tab) => refreshTab(tab, projects)));
}

async function refreshTab(tab, projects) {
  if (await sendToTab(tab.id, { type: "refresh" })) return;
  if (tab.url && findProject(projects, tab.url)?.enabled) await inject(tab.id);
}

async function sendToTab(tabId, message) {
  try {
    return await chrome.tabs.sendMessage(tabId, message, { frameId: 0 });
  } catch {
    return null;
  }
}

async function inject(tabId) {
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: CONTENT_FILES });
    return true;
  } catch {
    return false;
  }
}

async function projectForUrl(url) {
  const { projects, accounts, template, overlay } = await loadState();
  const project = findProject(projects, url);
  if (!project?.enabled) return null;
  const account = accounts.find((item) => item.id === project.accountId);
  return account ? { project, account, template: project.template ?? template, overlay } : null;
}

async function pageContext(sender) {
  const found = await projectForUrl(sender.url);
  if (!found) return null;
  const { project, account, overlay } = found;
  return { provider: PROVIDERS[account.provider].name, repo: project.repo, labels: project.labels, overlay };
}

const pendingLists = new Map();

function listKey({ project, account }, closed) {
  return `notes:${account.id}:${project.repo}:${closed ? "closed" : "open"}`;
}

async function listNotes(found, closed) {
  const key = listKey(found, closed);
  const { [key]: cached } = await chrome.storage.session.get(key);
  if (cached && Date.now() - cached.at < NOTES_TTL_MS) return cached.notes;
  if (!pendingLists.has(key)) {
    const loading = listIssues(found.account, found.project.repo, closed)
      .then(async (issues) => {
        const notes = issues.map(parseNote).filter(Boolean);
        await chrome.storage.session.set({ [key]: { at: Date.now(), notes } });
        return notes;
      })
      .finally(() => pendingLists.delete(key));
    pendingLists.set(key, loading);
  }
  return pendingLists.get(key);
}

async function cacheNote(found, note) {
  for (const closed of [false, true]) {
    const key = listKey(found, closed);
    await pendingLists.get(key)?.catch(() => {});
    const { [key]: cached } = await chrome.storage.session.get(key);
    if (!cached) continue;
    const notes = cached.notes.filter((item) => item.number !== note.number);
    if (closed === (note.status === "resolved")) notes.push(note);
    await chrome.storage.session.set({ [key]: { ...cached, notes } });
  }
}

async function pageNotes(message, sender) {
  const found = await projectForUrl(sender.url);
  if (!found) return NO_PROJECT;
  const lists = await Promise.all((message.includeResolved ? [false, true] : [false]).map((closed) => listNotes(found, closed)));
  const notes = lists.flat().filter((note) => note.page_path === message.path);
  return { ok: true, notes: notes.sort((a, b) => a.number - b.number) };
}

async function updateNote(message, sender) {
  const found = await projectForUrl(sender.url);
  if (!found) return NO_PROJECT;
  const { account, project } = found;
  if (!Number.isInteger(message.number)) return { ok: false, error: "Anotação inválida." };
  const note = parseNote(await setIssueClosed(account, project.repo, message.number, Boolean(message.resolved)));
  if (note) await cacheNote(found, note);
  const comment = String(message.comment ?? "").trim().slice(0, MAX_COMMENT);
  if (!comment) return { ok: true, note };
  try {
    await commentIssue(account, project.repo, message.number, comment);
    return { ok: true, note };
  } catch (error) {
    if (!(error instanceof ProviderError)) throw error;
    return { ok: true, note, warning: `A nota de resolução não foi publicada. ${error.message}` };
  }
}

async function savePreferences({ pins, resolved }) {
  await saveState({ overlay: { pins: Boolean(pins), resolved: Boolean(resolved) } });
  return true;
}

function loadFonts() {
  return Promise.all(
    FONTS.map(async ({ family, weight, file }) => {
      const response = await fetch(chrome.runtime.getURL(`fonts/${file}`));
      const bytes = new Uint8Array(await response.arrayBuffer());
      return { family, weight, data: btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join("")) };
    }),
  );
}

async function submitIssue(message, sender) {
  const found = await projectForUrl(sender.url);
  if (!found) return NO_PROJECT;
  const comment = String(message.comment ?? "").trim();
  if (!comment || comment.length > MAX_COMMENT) return { ok: false, error: "Escreva um comentário de até 5000 caracteres." };

  const { project, account, template } = found;
  const priority = Object.hasOwn(PRIORITIES, message.priority) ? message.priority : "normal";
  const labels = new Set((message.labels ?? []).map(String));
  if (priority === "high" && project.urgentLabel) labels.add(project.urgentLabel);
  const issue = renderIssue(template, { capture: message.capture, comment, priority });
  const created = await createIssue(account, project.repo, { ...issue, labels: [...labels] });
  const note = parseNote(created);
  if (note) await cacheNote(found, note);
  return { ok: true, number: created.number, url: created.url, note };
}

async function startMarking(tabId) {
  const message = { type: "start-marking" };
  if (await sendToTab(tabId, message)) return true;
  return (await inject(tabId)) && Boolean(await sendToTab(tabId, message));
}

function handleMessage(message, sender) {
  if (sender.id !== chrome.runtime.id) return null;
  if (message.type === "context") return pageContext(sender);
  if (message.type === "fonts") return loadFonts();
  if (message.type === "list-notes") return pageNotes(message, sender);
  if (message.type === "update-note") return updateNote(message, sender);
  if (message.type === "save-preferences") return savePreferences(message);
  if (message.type === "create-issue") return submitIssue(message, sender);
  const fromExtensionPage = sender.url?.startsWith(chrome.runtime.getURL(""));
  if (message.type === "start-in-tab" && fromExtensionPage) return startMarking(message.tabId);
  return null;
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const result = handleMessage(message, sender);
  if (!result) return false;
  result.then(sendResponse, (error) => {
    const expected = error instanceof ProviderError;
    if (!expected) console.error(error);
    sendResponse({ ok: false, error: expected ? error.message : "Erro inesperado na extensão." });
  });
  return true;
});

chrome.runtime.onInstalled.addListener(({ reason }) => {
  scheduleSync();
  if (reason === "install") chrome.runtime.openOptionsPage();
});
chrome.runtime.onStartup.addListener(scheduleSync);
chrome.storage.local.onChanged.addListener((changes) => {
  if (changes.projects || changes.accounts) scheduleSync();
});
chrome.permissions.onAdded.addListener(scheduleSync);
chrome.permissions.onRemoved.addListener(scheduleSync);
