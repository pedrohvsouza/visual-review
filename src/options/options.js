import { accountOrigins, hostOrigins, neededOrigins, parseHosts } from "../lib/hosts.js";
import { PROVIDERS, ProviderError, checkRepo, normalizeBaseUrl } from "../lib/providers.js";
import { loadState, parseLabels, saveState } from "../lib/store.js";
import { DEFAULT_TEMPLATE, VARIABLES, unknownVariables } from "../lib/template.js";

const $ = (id) => document.getElementById(id);
const accountDialog = $("account-dialog");
const projectDialog = $("project-dialog");
const templateForm = $("template-form");

const REPO_PLACEHOLDERS = { github: "dono/repositorio", gitlab: "grupo/projeto ou ID numérico" };
const TOKEN_HINTS = {
  github: "Use um token fine-grained com permissão de leitura e escrita em Issues.",
  gitlab: "Use um token pessoal ou de projeto com o escopo api.",
};

let state = await loadState();
let editing = null;

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function showMessage(form, text, ok = false) {
  const message = form.querySelector(".message");
  message.textContent = text;
  message.hidden = !text;
  message.classList.toggle("ok", ok);
}

function upsert(items, item) {
  return items.some(({ id }) => id === item.id) ? items.map((old) => (old.id === item.id ? item : old)) : [...items, item];
}

async function commit(changes) {
  const before = neededOrigins(state);
  await saveState(changes);
  state = await loadState();
  const after = new Set(neededOrigins(state));
  const unused = before.filter((origin) => !after.has(origin));
  if (unused.length) await chrome.permissions.remove({ origins: unused }).catch(() => {});
  render();
}

function readTemplate(form) {
  const template = { title: form.elements.title.value.trim(), body: form.elements.body.value.trim() };
  if (!template.title || !template.body) throw new Error("Preencha o título e o corpo do template.");
  const unknown = unknownVariables(template);
  if (unknown.length) throw new Error(`Variáveis desconhecidas: ${unknown.map((name) => `{{${name}}}`).join(", ")}`);
  return template;
}

function fillTemplate(form, template) {
  form.elements.title.value = template.title;
  form.elements.body.value = template.body;
}

function listItem(title, detail, onEdit) {
  const edit = el("button", { type: "button", textContent: "Editar", ariaLabel: `Editar ${title}` });
  edit.addEventListener("click", onEdit);
  return el("li", {}, el("div", { className: "info" }, el("strong", { textContent: title }), el("div", { className: "muted", textContent: detail })), edit);
}

function emptyItem(text) {
  return el("li", { className: "muted", textContent: text });
}

function render() {
  $("add-project").disabled = !state.accounts.length;
  $("projects").replaceChildren(
    ...state.projects.map((project) => {
      const paused = project.enabled ? "" : " (desativado)";
      return listItem(project.name + paused, `${project.hosts.join(", ")} → ${project.repo}`, () => openProject(project));
    }),
  );
  if (!state.projects.length) {
    const text = state.accounts.length ? "Nenhum projeto ainda." : "Adicione uma conta para poder criar o primeiro projeto.";
    $("projects").append(emptyItem(text));
  }
  $("accounts").replaceChildren(
    ...state.accounts.map((account) =>
      listItem(account.name, `${PROVIDERS[account.provider].name}, ${new URL(account.baseUrl).host}`, () => openAccount(account)),
    ),
  );
  if (!state.accounts.length) $("accounts").append(emptyItem("Nenhuma conta ainda."));
}

function prepareRemove(form, visible) {
  const button = form.elements.remove;
  button.hidden = !visible;
  button.textContent = "Excluir";
  delete button.dataset.confirming;
}

function confirmRemove(button) {
  if (button.dataset.confirming) return true;
  button.dataset.confirming = "true";
  button.textContent = "Confirmar exclusão";
  return false;
}

const accountForm = accountDialog.querySelector("form");

function syncProviderFields() {
  const { provider, baseUrl } = accountForm.elements;
  $("base-url-field").hidden = provider.value !== "gitlab";
  $("token-hint").textContent = TOKEN_HINTS[provider.value];
  const definition = PROVIDERS[provider.value];
  $("token-link").href = definition.tokenUrl(normalizeBaseUrl(baseUrl.value) ?? definition.defaultBaseUrl);
}

function openAccount(account = null) {
  editing = account;
  const { elements } = accountForm;
  $("account-title").textContent = account ? "Editar conta" : "Nova conta";
  elements.provider.value = account?.provider ?? "github";
  elements.name.value = account?.name ?? "";
  elements.baseUrl.value = account?.provider === "gitlab" ? account.baseUrl : PROVIDERS.gitlab.defaultBaseUrl;
  elements.token.value = "";
  elements.token.placeholder = account ? "Deixe em branco para manter o atual" : "";
  for (const radio of elements.provider) radio.disabled = Boolean(account);
  prepareRemove(accountForm, Boolean(account));
  showMessage(accountForm, "");
  syncProviderFields();
  accountDialog.showModal();
}

function readAccount() {
  const { elements } = accountForm;
  const provider = elements.provider.value;
  const baseUrl = provider === "gitlab" ? normalizeBaseUrl(elements.baseUrl.value) : PROVIDERS.github.defaultBaseUrl;
  if (!baseUrl) throw new Error("Informe uma URL base válida, como https://gitlab.com.");
  const typed = elements.token.value.trim();
  if (editing && !typed && new URL(baseUrl).origin !== new URL(editing.baseUrl).origin) {
    throw new Error("Informe o token de novo ao trocar o endereço da conta.");
  }
  const token = typed || editing?.token;
  if (!token) throw new Error("Informe o token de acesso.");
  if (!/^[\x21-\x7e]+$/.test(token)) throw new Error("O token tem caracteres inválidos.");
  return {
    id: editing?.id ?? crypto.randomUUID(),
    provider,
    baseUrl,
    token,
    name: elements.name.value.trim() || PROVIDERS[provider].name,
  };
}

accountForm.addEventListener("change", syncProviderFields);
accountForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    const account = readAccount();
    const origins = accountOrigins(account);
    if (origins.length && !(await chrome.permissions.request({ origins }))) {
      throw new Error("Sem a permissão de acesso ao GitLab, a extensão não consegue criar issues.");
    }
    await commit({ accounts: upsert(state.accounts, account) });
    accountDialog.close();
    openPendingProject();
  } catch (error) {
    showMessage(accountForm, error.message);
  }
});
accountForm.elements.cancel.addEventListener("click", () => accountDialog.close());
accountForm.elements.remove.addEventListener("click", async (event) => {
  const users = state.projects.filter((project) => project.accountId === editing.id).map((project) => project.name);
  if (users.length) return showMessage(accountForm, `Esta conta é usada em: ${users.join(", ")}. Troque a conta desses projetos antes.`);
  if (!confirmRemove(event.currentTarget)) return;
  await commit({ accounts: state.accounts.filter(({ id }) => id !== editing.id) });
  accountDialog.close();
});

const projectForm = projectDialog.querySelector("form");

function selectedAccount() {
  return state.accounts.find(({ id }) => id === projectForm.elements.accountId.value);
}

function syncProjectFields() {
  $("own-template").hidden = !projectForm.elements.ownTemplate.checked;
  projectForm.elements.repo.placeholder = REPO_PLACEHOLDERS[selectedAccount().provider];
}

function openProject(project = null, host = "") {
  editing = project;
  const { elements } = projectForm;
  $("project-title").textContent = project ? "Editar projeto" : "Novo projeto";
  elements.accountId.replaceChildren(...state.accounts.map(({ id, name }) => new Option(name, id)));
  elements.accountId.value = project?.accountId ?? state.accounts[0].id;
  elements.name.value = project?.name ?? "";
  elements.hosts.value = project?.hosts.join("\n") ?? host;
  elements.repo.value = project?.repo ?? "";
  elements.labels.value = (project?.labels ?? ["revisao-site"]).join(", ");
  elements.urgentLabel.value = project?.urgentLabel ?? "urgente";
  elements.ownTemplate.checked = Boolean(project?.template);
  fillTemplate(projectForm, project?.template ?? state.template);
  prepareRemove(projectForm, Boolean(project));
  showMessage(projectForm, "");
  syncProjectFields();
  projectDialog.showModal();
}

function readRepo() {
  const account = selectedAccount();
  const repo = PROVIDERS[account.provider].normalizeRepo(projectForm.elements.repo.value, account.baseUrl);
  if (!repo) throw new Error(`Informe o repositório no formato ${REPO_PLACEHOLDERS[account.provider]}.`);
  return repo;
}

function readProject() {
  const { elements } = projectForm;
  const { hosts, invalid } = parseHosts(elements.hosts.value);
  if (invalid.length) throw new Error(`Sites inválidos: ${invalid.join(", ")}`);
  if (!hosts.length) throw new Error("Informe pelo menos um site.");
  for (const other of state.projects) {
    const repeated = other.id !== editing?.id && other.hosts.find((host) => hosts.includes(host));
    if (repeated) throw new Error(`${repeated} já está no projeto ${other.name}.`);
  }
  const repo = readRepo();
  return {
    id: editing?.id ?? crypto.randomUUID(),
    enabled: editing?.enabled ?? true,
    name: elements.name.value.trim() || repo,
    hosts,
    repo,
    accountId: elements.accountId.value,
    labels: parseLabels(elements.labels.value),
    urgentLabel: elements.urgentLabel.value.trim(),
    template: elements.ownTemplate.checked ? readTemplate(projectForm) : null,
  };
}

projectForm.addEventListener("change", syncProjectFields);
projectForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    const project = readProject();
    if (!(await chrome.permissions.request({ origins: project.hosts.flatMap(hostOrigins) }))) {
      throw new Error("Sem a permissão de acesso aos sites, o botão de revisão não aparece neles.");
    }
    await commit({ projects: upsert(state.projects, project) });
    projectDialog.close();
  } catch (error) {
    showMessage(projectForm, error.message);
  }
});
projectForm.elements.check.addEventListener("click", async (event) => {
  const button = event.currentTarget;
  button.disabled = true;
  showMessage(projectForm, "");
  try {
    await checkRepo(selectedAccount(), readRepo());
    showMessage(projectForm, "Tudo certo: o token acessa o repositório e pode criar issues.", true);
  } catch (error) {
    if (!(error instanceof ProviderError)) console.error(error);
    showMessage(projectForm, error.message);
  } finally {
    button.disabled = false;
  }
});
projectForm.elements.cancel.addEventListener("click", () => projectDialog.close());
projectForm.elements.remove.addEventListener("click", async (event) => {
  if (!confirmRemove(event.currentTarget)) return;
  await commit({ projects: state.projects.filter(({ id }) => id !== editing.id) });
  projectDialog.close();
});

templateForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    await commit({ template: readTemplate(templateForm) });
    showMessage(templateForm, "Template salvo.", true);
  } catch (error) {
    showMessage(templateForm, error.message);
  }
});
$("reset-template").addEventListener("click", () => {
  fillTemplate(templateForm, DEFAULT_TEMPLATE);
  showMessage(templateForm, "Template original restaurado. Salve para aplicar.", true);
});

$("add-account").addEventListener("click", () => openAccount());
$("add-project").addEventListener("click", () => openProject());
$("variables").append(
  ...Object.entries(VARIABLES).flatMap(([name, text]) => [
    el("dt", {}, el("code", { textContent: `{{${name}}}` })),
    el("dd", { textContent: text }),
  ]),
);

let pendingHost = new URLSearchParams(location.hash.slice(1)).get("new");

function openPendingProject() {
  if (!pendingHost) return;
  const host = pendingHost;
  pendingHost = null;
  history.replaceState(null, "", location.pathname);
  openProject(null, host);
}

render();
fillTemplate(templateForm, state.template);
if (pendingHost) state.accounts.length ? openPendingProject() : openAccount();

chrome.storage.local.onChanged.addListener(async () => {
  state = await loadState();
  render();
});
