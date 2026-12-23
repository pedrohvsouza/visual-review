const HOST_PATTERN = /^(\*\.)?[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*(:\d{1,5})?$/;

export function normalizeHost(input) {
  let value = String(input ?? "").trim().toLowerCase();
  if (!value) return null;
  value = value.replace(/^[a-z][a-z0-9+.-]*:\/\//, "").replace(/[/?#].*$/, "");
  const wildcard = value.startsWith("*.");
  if (wildcard) value = value.slice(2);
  const [, name, port = ""] = value.match(/^(.*?)(:\d+)?$/);
  try {
    value = new URL(`http://${name}`).hostname + port;
  } catch {
    return null;
  }
  if (wildcard) value = `*.${value}`;
  return HOST_PATTERN.test(value) ? value : null;
}

export function parseHosts(text) {
  const hosts = [];
  const invalid = [];
  for (const line of String(text ?? "").split(/[\s,]+/).filter(Boolean)) {
    const host = normalizeHost(line);
    if (!host) invalid.push(line);
    else if (!hosts.includes(host)) hosts.push(host);
  }
  return { hosts, invalid };
}

function parsePage(url) {
  try {
    const page = new URL(url);
    if (page.protocol !== "http:" && page.protocol !== "https:") return null;
    return { hostname: page.hostname, port: page.port || (page.protocol === "https:" ? "443" : "80"), host: page.host };
  } catch {
    return null;
  }
}

export function pageHost(url) {
  return parsePage(url)?.host ?? null;
}

function matchScore(pattern, page) {
  const [name, port] = pattern.split(":");
  if (port && port !== page.port) return 0;
  const portScore = port ? 1 : 0;
  if (name.startsWith("*.")) {
    const base = name.slice(2);
    const matches = page.hostname === base || page.hostname.endsWith(`.${base}`);
    return matches ? base.length * 2 + portScore : 0;
  }
  return name === page.hostname ? 10000 + portScore : 0;
}

export function findProject(projects, url) {
  const page = parsePage(url);
  if (!page) return null;
  let best = null;
  let bestScore = 0;
  for (const project of projects) {
    for (const pattern of project.hosts) {
      const score = matchScore(pattern, page);
      if (score > bestScore) {
        best = project;
        bestScore = score;
      }
    }
  }
  return best;
}

export function hostOrigins(host) {
  const name = host.replace(/:\d+$/, "");
  return [`http://${name}/*`, `https://${name}/*`];
}

export function accountOrigins(account) {
  if (account.provider !== "gitlab") return [];
  const { protocol, hostname } = new URL(account.baseUrl);
  return [`${protocol}//${hostname}/*`];
}

export function neededOrigins({ projects, accounts }) {
  return [...new Set([...projects.flatMap((p) => p.hosts.flatMap(hostOrigins)), ...accounts.flatMap(accountOrigins)])];
}
