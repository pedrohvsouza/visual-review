import { findProject, hostOrigins, pageHost } from "../lib/hosts.js";
import { PROVIDERS } from "../lib/providers.js";
import { loadState, saveState } from "../lib/store.js";

const $ = (id) => document.getElementById(id);

const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

function openOptions(hash = "") {
  chrome.tabs.create({ url: chrome.runtime.getURL(`src/options/options.html${hash}`) });
  window.close();
}

function setAction(label, handler) {
  $("action").hidden = !label;
  $("action").textContent = label;
  $("action").onclick = handler;
}

async function startMarking() {
  if (await chrome.runtime.sendMessage({ type: "start-in-tab", tabId: tab.id })) {
    window.close();
    return;
  }
  $("error").textContent = "Não foi possível abrir a revisão. Recarregue a página e tente de novo.";
  $("error").hidden = false;
}

async function render() {
  const host = pageHost(tab?.url ?? "");
  $("enabled-row").hidden = true;
  setAction("");
  if (!host) {
    $("heading").textContent = "Página não suportada";
    $("detail").textContent = "A revisão funciona em páginas http e https.";
    return;
  }

  const { projects, accounts } = await loadState();
  const project = findProject(projects, tab.url);
  if (!project) {
    $("heading").textContent = host;
    $("detail").textContent = "Nenhum projeto associado a este site.";
    setAction("Configurar este site", () => openOptions(`#new=${encodeURIComponent(host)}`));
    return;
  }

  const account = accounts.find((item) => item.id === project.accountId);
  $("heading").textContent = project.name;
  $("detail").textContent = `${PROVIDERS[account.provider].name}: ${project.repo}`;
  $("enabled-row").hidden = false;
  $("enabled").checked = project.enabled;
  $("enabled").onchange = async () => {
    const enabled = $("enabled").checked;
    await saveState({ projects: projects.map((item) => (item.id === project.id ? { ...item, enabled } : item)) });
    await render();
  };
  if (!project.enabled) return;

  const origins = project.hosts.flatMap(hostOrigins);
  if (await chrome.permissions.contains({ origins })) setAction("Marcar ponto", startMarking);
  else setAction("Permitir acesso ao site", async () => (await chrome.permissions.request({ origins })) && render());
}

$("settings").addEventListener("click", () => openOptions());
await render();
