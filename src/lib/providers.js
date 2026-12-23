export class ProviderError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.status = status;
  }
}

const TIMEOUT_MS = 20000;
const PAGE_SIZE = 100;
const MAX_PAGES = 10;

export const PROVIDERS = {
  github: {
    name: "GitHub",
    defaultBaseUrl: "https://github.com",
    normalizeRepo(value) {
      const repo = value.trim().replace(/^https?:\/\/(www\.)?github\.com\//i, "").replace(/\/+$/, "").replace(/\.git$/, "");
      return /^[\w.-]+\/[\w.-]+$/.test(repo) ? repo : null;
    },
    tokenUrl: () => "https://github.com/settings/personal-access-tokens/new",
    headers: (token) => ({
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
    }),
    repoUrl: (_account, repo) => `https://api.github.com/repos/${repo}`,
    issuePayload: ({ title, body, labels }) => ({ title, body, labels }),
    parseIssue: (data) => ({
      number: data?.number,
      url: data?.html_url,
      body: data?.body,
      closed: data?.state === "closed",
      author: data?.user?.login,
      createdAt: data?.created_at,
      closedAt: data?.closed_at,
    }),
    listQuery: (closed) => ({ state: closed ? "closed" : "open", sort: "created", direction: "desc" }),
    stateRequest: (closed) => ({ method: "PATCH", payload: { state: closed ? "closed" : "open" } }),
    commentsPath: "comments",
    issuesDisabled: (data) => data?.has_issues === false,
  },
  gitlab: {
    name: "GitLab",
    defaultBaseUrl: "https://gitlab.com",
    normalizeRepo(value, baseUrl) {
      let repo = value.trim();
      if (baseUrl && repo.toLowerCase().startsWith(`${baseUrl.toLowerCase()}/`)) repo = repo.slice(baseUrl.length + 1);
      repo = repo.replace(/\/-\/.*$/, "").replace(/\/+$/, "").replace(/\.git$/, "");
      return /^\d+$/.test(repo) || /^[\w.-]+(\/[\w.-]+)+$/.test(repo) ? repo : null;
    },
    tokenUrl: (baseUrl) => `${baseUrl}/-/user_settings/personal_access_tokens?name=Revis%C3%A3o+Visual&scopes=api`,
    headers: (token) => ({ Accept: "application/json", "PRIVATE-TOKEN": token }),
    repoUrl: (account, repo) => `${account.baseUrl}/api/v4/projects/${encodeURIComponent(repo)}`,
    issuePayload: ({ title, body, labels }) => ({ title, description: body, labels: labels.join(",") }),
    parseIssue: (data) => ({
      number: data?.iid,
      url: data?.web_url,
      body: data?.description,
      closed: data?.state === "closed",
      author: data?.author?.name,
      createdAt: data?.created_at,
      closedAt: data?.closed_at,
    }),
    listQuery: (closed) => ({ state: closed ? "closed" : "opened", order_by: "created_at", sort: "desc" }),
    stateRequest: (closed) => ({ method: "PUT", payload: { state_event: closed ? "close" : "reopen" } }),
    commentsPath: "notes",
    issuesDisabled: (data) => data?.issues_enabled === false,
  },
};

export function normalizeBaseUrl(value) {
  try {
    const url = new URL(String(value ?? "").trim());
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return (url.origin + url.pathname).replace(/\/+$/, "");
  } catch {
    return null;
  }
}

function errorDetail(data) {
  if (!data || typeof data !== "object") return "";
  const parts = [];
  const message = data.message ?? data.error_description ?? data.error;
  if (message) parts.push(typeof message === "string" ? message : JSON.stringify(message));
  for (const item of Array.isArray(data.errors) ? data.errors : []) {
    const text = typeof item === "string" ? item : (item.message ?? [item.field, item.code].filter(Boolean).join(" "));
    if (text) parts.push(text);
  }
  return parts.join("; ").slice(0, 300);
}

function describeFailure(response, data, provider) {
  const detail = errorDetail(data);
  const suffix = detail ? ` (${detail})` : "";
  const limited = response.status === 429 || (response.status === 403 && /rate limit/i.test(detail));
  if (limited) return `O ${provider.name} limitou as requisições. Aguarde alguns minutos e tente de novo${suffix}.`;
  switch (response.status) {
    case 401:
      return `O ${provider.name} recusou o token. Confira se ele está correto e dentro da validade${suffix}.`;
    case 403: {
      const required = response.headers.get("x-accepted-github-permissions");
      const hint = required ? ` Permissão exigida: ${required}.` : "";
      return `O token não tem permissão para esta ação no repositório${suffix}.${hint}`;
    }
    case 404:
      return `Repositório não encontrado, ou o token não tem acesso a ele${suffix}.`;
    case 410:
      return `As issues estão desativadas neste repositório${suffix}.`;
    default:
      return `O ${provider.name} respondeu com erro ${response.status}${suffix}.`;
  }
}

async function request(account, url, options, fetchImpl) {
  const provider = PROVIDERS[account.provider];
  let response;
  try {
    response = await fetchImpl(url, {
      ...options,
      headers: { ...provider.headers(account.token), ...options.headers },
      credentials: "omit",
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    if (error.name === "TimeoutError") {
      const hint = options.method === "POST" ? " Confira no repositório se a issue foi criada antes de reenviar." : "";
      throw new ProviderError(`O ${provider.name} demorou demais para responder.${hint}`);
    }
    throw new ProviderError(`Não foi possível conectar ao ${provider.name}. Confira a rede e a URL base da conta.`);
  }
  if (response.type === "opaqueredirect" || (response.status >= 300 && response.status < 400)) {
    throw new ProviderError("O endereço redireciona para outro lugar. Confira a URL base e se o repositório mudou de nome.");
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new ProviderError(describeFailure(response, data, provider), response.status);
  return data;
}

function send(account, repo, method, path, payload, fetchImpl) {
  return request(
    account,
    `${PROVIDERS[account.provider].repoUrl(account, repo)}/issues${path}`,
    { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) },
    fetchImpl,
  );
}

export async function createIssue(account, repo, issue, fetchImpl = fetch) {
  const provider = PROVIDERS[account.provider];
  const data = await send(account, repo, "POST", "", provider.issuePayload(issue), fetchImpl);
  const created = provider.parseIssue(data);
  if (!created.number || !/^https?:\/\//.test(created.url ?? "")) {
    throw new ProviderError(`Resposta inesperada do ${provider.name}. Confira no repositório se a issue foi criada.`);
  }
  return created;
}

export async function listIssues(account, repo, closed, fetchImpl = fetch) {
  const provider = PROVIDERS[account.provider];
  const issues = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const query = new URLSearchParams({ ...provider.listQuery(closed), per_page: PAGE_SIZE, page });
    const data = await request(account, `${provider.repoUrl(account, repo)}/issues?${query}`, { method: "GET" }, fetchImpl);
    if (!Array.isArray(data)) throw new ProviderError(`Resposta inesperada do ${provider.name}.`);
    issues.push(...data.map(provider.parseIssue));
    if (data.length < PAGE_SIZE) break;
  }
  return issues;
}

export async function setIssueClosed(account, repo, number, closed, fetchImpl = fetch) {
  const provider = PROVIDERS[account.provider];
  const { method, payload } = provider.stateRequest(closed);
  return provider.parseIssue(await send(account, repo, method, `/${number}`, payload, fetchImpl));
}

export async function commentIssue(account, repo, number, body, fetchImpl = fetch) {
  await send(account, repo, "POST", `/${number}/${PROVIDERS[account.provider].commentsPath}`, { body }, fetchImpl);
}

export async function checkRepo(account, repo, fetchImpl = fetch) {
  const provider = PROVIDERS[account.provider];
  const data = await request(account, provider.repoUrl(account, repo), { method: "GET" }, fetchImpl);
  if (provider.issuesDisabled(data)) throw new ProviderError("As issues estão desativadas neste repositório.");
  // O título é obrigatório: sem ele, um token com escrita recebe erro de validação (400 ou 422) e nada é criado.
  try {
    await send(account, repo, "POST", "", {}, fetchImpl);
  } catch (error) {
    if (error.status === 400 || error.status === 422) return;
    throw error;
  }
  throw new ProviderError(`Resposta inesperada do ${provider.name} ao testar a escrita.`);
}
