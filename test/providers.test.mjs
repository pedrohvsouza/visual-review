import test from "node:test";
import assert from "node:assert/strict";
import { PROVIDERS, checkRepo, commentIssue, createIssue, listIssues, normalizeBaseUrl, setIssueClosed } from "../src/lib/providers.js";

const github = { provider: "github", baseUrl: "https://github.com", token: "gh-token" };
const gitlab = { provider: "gitlab", baseUrl: "https://git.empresa.com/gitlab", token: "gl-token" };
const issue = { title: "T", body: "B", labels: ["revisao-site", "urgente"] };

function fakeFetch(status, data) {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options, body: options.body && JSON.parse(options.body) });
    return new Response(JSON.stringify(data), { status });
  };
  return { calls, fetchImpl };
}

test("cria issue no GitHub", async () => {
  const { calls, fetchImpl } = fakeFetch(201, { number: 12, html_url: "https://github.com/o/r/issues/12" });
  const created = await createIssue(github, "o/r", issue, fetchImpl);
  assert.deepEqual([created.number, created.url], [12, "https://github.com/o/r/issues/12"]);
  const [{ url, options, body }] = calls;
  assert.equal(url, "https://api.github.com/repos/o/r/issues");
  assert.equal(options.method, "POST");
  assert.equal(options.headers.Authorization, "Bearer gh-token");
  assert.equal(options.credentials, "omit");
  assert.deepEqual(body, { title: "T", body: "B", labels: ["revisao-site", "urgente"] });
});

test("cria issue no GitLab self-hosted", async () => {
  const { calls, fetchImpl } = fakeFetch(201, { id: 999, iid: 7, web_url: "https://git.empresa.com/gitlab/g/p/-/issues/7" });
  assert.equal((await createIssue(gitlab, "g/sub/p", issue, fetchImpl)).number, 7);
  const [{ url, options, body }] = calls;
  assert.equal(url, "https://git.empresa.com/gitlab/api/v4/projects/g%2Fsub%2Fp/issues");
  assert.equal(options.headers["PRIVATE-TOKEN"], "gl-token");
  assert.deepEqual(body, { title: "T", description: "B", labels: "revisao-site,urgente" });
});

test("erros da API viram mensagens úteis, sem o token", async () => {
  const cases = [[401, /recusou o token/], [403, /não tem permissão/], [404, /não encontrado/], [410, /desativadas/], [422, /erro 422/], [429, /limitou/], [500, /erro 500/]];
  for (const [status, pattern] of cases) {
    await assert.rejects(createIssue(github, "o/r", issue, fakeFetch(status, { message: "detalhe" }).fetchImpl), (error) => {
      assert.match(error.message, pattern);
      assert.match(error.message, /detalhe/);
      assert.doesNotMatch(error.message, /gh-token/);
      return true;
    });
  }
});

test("redirecionamento, rede e timeout falham com aviso", async () => {
  await assert.rejects(createIssue(github, "o/r", issue, async () => ({ type: "opaqueredirect", status: 0 })), /redireciona/);
  await assert.rejects(createIssue(github, "o/r", issue, async () => { throw new TypeError("Failed to fetch"); }), /conectar/);
  await assert.rejects(createIssue(github, "o/r", issue, async () => { throw new DOMException("x", "TimeoutError"); }), /antes de reenviar/);
  await assert.rejects(createIssue(github, "o/r", issue, fakeFetch(200, []).fetchImpl), /inesperada/);
});

function routedFetch(repoData, postStatus, postData = {}, headers = {}) {
  const posts = [];
  const fetchImpl = async (_url, { method, body }) => {
    if (method === "GET") return new Response(JSON.stringify(repoData), { status: 200 });
    posts.push(JSON.parse(body));
    return new Response(JSON.stringify(postData), { status: postStatus, headers });
  };
  return { posts, fetchImpl };
}

test("checkRepo avisa quando as issues estão desativadas", async () => {
  await assert.rejects(checkRepo(github, "o/r", routedFetch({ has_issues: false }, 422).fetchImpl), /desativadas/);
  await assert.rejects(checkRepo(gitlab, "1", routedFetch({ issues_enabled: false }, 400).fetchImpl), /desativadas/);
});

test("checkRepo confirma a escrita com um pedido sem título", async () => {
  const allowed = routedFetch({ has_issues: true }, 422);
  await checkRepo(github, "o/r", allowed.fetchImpl);
  assert.deepEqual(allowed.posts, [{}]);
  await checkRepo(gitlab, "1", routedFetch({ issues_enabled: true }, 400).fetchImpl);
  const denied = routedFetch({ has_issues: true }, 403, { message: "Resource not accessible by personal access token" }, { "X-Accepted-GitHub-Permissions": "issues=write" });
  await assert.rejects(checkRepo(github, "o/r", denied.fetchImpl), /não tem permissão.*Permissão exigida: issues=write/);
});

test("listIssues percorre as páginas até a última", async () => {
  const urls = [];
  const fetchImpl = async (url) => {
    urls.push(new URL(url));
    const size = urls.length === 1 ? 100 : 3;
    return new Response(JSON.stringify(Array.from({ length: size }, (_, i) => ({ number: i, state: "closed", user: { login: "ana" }, body: "b" }))));
  };
  const issues = await listIssues(github, "o/r", true, fetchImpl);
  assert.equal(issues.length, 103);
  assert.deepEqual(urls.map((url) => url.searchParams.get("page")), ["1", "2"]);
  assert.equal(urls[0].searchParams.get("state"), "closed");
  assert.deepEqual([issues[0].closed, issues[0].author, issues[0].body], [true, "ana", "b"]);
  await assert.rejects(listIssues(github, "o/r", false, fakeFetch(200, { a: 1 }).fetchImpl), /inesperada/);
});

test("fecha, reabre e comenta nos dois provedores", async () => {
  const gh = fakeFetch(200, { number: 3, state: "closed" });
  assert.equal((await setIssueClosed(github, "o/r", 3, true, gh.fetchImpl)).closed, true);
  await commentIssue(github, "o/r", 3, "feito", gh.fetchImpl);
  assert.deepEqual(gh.calls.map(({ url, options, body }) => [options.method, new URL(url).pathname, body]), [
    ["PATCH", "/repos/o/r/issues/3", { state: "closed" }],
    ["POST", "/repos/o/r/issues/3/comments", { body: "feito" }],
  ]);
  const gl = fakeFetch(200, { iid: 3, state: "opened" });
  assert.equal((await setIssueClosed(gitlab, "42", 3, false, gl.fetchImpl)).closed, false);
  await commentIssue(gitlab, "42", 3, "feito", gl.fetchImpl);
  assert.deepEqual(gl.calls.map(({ url, options, body }) => [options.method, new URL(url).pathname, body]), [
    ["PUT", "/gitlab/api/v4/projects/42/issues/3", { state_event: "reopen" }],
    ["POST", "/gitlab/api/v4/projects/42/issues/3/notes", { body: "feito" }],
  ]);
});

test("normaliza repositório e URL base", () => {
  assert.equal(PROVIDERS.github.normalizeRepo(" https://github.com/dono/repo.git "), "dono/repo");
  assert.equal(PROVIDERS.github.normalizeRepo("dono"), null);
  assert.equal(PROVIDERS.github.normalizeRepo("a/b/c"), null);
  assert.equal(PROVIDERS.gitlab.normalizeRepo("https://git.empresa.com/gitlab/g/sub/p/-/issues", gitlab.baseUrl), "g/sub/p");
  assert.equal(PROVIDERS.gitlab.normalizeRepo("42"), "42");
  assert.equal(normalizeBaseUrl("https://git.empresa.com/gitlab/"), "https://git.empresa.com/gitlab");
  assert.equal(normalizeBaseUrl("git.empresa.com"), null);
});
