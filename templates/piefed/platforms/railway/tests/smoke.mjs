import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { request } from "node:http";
import { setTimeout as sleep } from "node:timers/promises";
import { stack, secret, customMode } from "./stack.mjs";

const name = "pf-rail-" + secret().slice(0, 12);
const env = stack.services.piefed.environment;
const host = env.RAILWAY_PUBLIC_DOMAIN;
const password = secret();
const [originalMount] = stack.services.piefed.volumes;
let port;

function compose(...args) {
  return execFileSync("docker", ["compose", "--env-file", "/dev/null", "-p", name, "-f", "-", ...args],
    { input: JSON.stringify(stack), encoding: "utf8", timeout: 180000 }).trim();
}
const exec = (...args) => compose("exec", "-T", ...args);
const sql = query => exec("postgres", "psql", "-U", "piefed", "-Atc", query);

async function until(check, seconds = 150) {
  const end = Date.now() + seconds * 1000;
  do {
    if (await check()) return;
    await sleep(2000);
  } while (Date.now() < end);
  throw Error("Timeout waiting for " + check);
}

function http(path, body, token, host = env.RAILWAY_PUBLIC_DOMAIN) {
  return new Promise((resolve, reject) => {
    const headers = { Host: host, "Content-Type": "application/json", "X-Real-IP": "127.0.0.1" };
    if (token) headers.Authorization = "Bearer " + token;
    const req = request({ host: "127.0.0.1", port, path, headers, method: body ? "POST" : "GET" },
      res => {
        let raw = "";
        res.on("data", chunk => raw += chunk);
        res.on("end", () => resolve({ status: res.statusCode, raw }));
      });
    req.on("error", reject);
    req.setTimeout(10000, () => req.destroy(Error("HTTP timeout")));
    req.end(body && JSON.stringify(body));
  });
}

async function api(path, body, token) {
  const response = await http("/api/alpha/" + path, body, token);
  assert.equal(response.status, 200, path);
  return JSON.parse(response.raw);
}

async function ready() {
  port = compose("port", "piefed", env.PORT).split(":").pop();
  await until(async () => {
    if (!compose("ps", "-q", "piefed")) throw Error("App exited during bootstrap");
    return http("/readyz", null, null, "healthcheck.railway.app")
      .then(r => r.status === 200).catch(() => false);
  }, 300);
}

async function expectRefusal(reason) {
  compose("up", "-d");
  await until(() => !compose("ps", "-q", "piefed"));
  const logs = compose("logs", "piefed");
  assert(logs.includes(reason), reason);
  assert.doesNotMatch(logs, /Starting gunicorn|Uvicorn running/);
  compose("rm", "-f", "piefed");
}

const redis = (...args) => exec("redis", "sh", "-c",
  'export REDISCLI_AUTH="$REDIS_PASSWORD"; exec redis-cli "$@"', "redis-cli", ...args);
const login = async () => (await api("user/login", { username: "operator", password })).jwt;
try {
  console.log(customMode ? "Custom domain" : "Generated domain");
  if (!customMode) {
    delete env.RAILWAY_PUBLIC_DOMAIN;
    await expectRefusal("Missing or invalid RAILWAY_PUBLIC_DOMAIN");
    env.RAILWAY_PUBLIC_DOMAIN = host;
  } else {
    env.RAILWAY_PUBLIC_DOMAIN = "different.localtest.me";
    await expectRefusal("Hostname does not match");
    env.RAILWAY_PUBLIC_DOMAIN = host;
  }
  env.PIEFED_PUBLIC_HOST = host;
  await expectRefusal("Bootstrap requires closed ingress");
  delete env.PIEFED_PUBLIC_HOST;
  await expectRefusal("Set valid INITIAL_ADMIN");
  assert.equal(sql("SELECT count(*) FROM pg_tables WHERE schemaname='public'"), "0");
  Object.assign(env, { INITIAL_ADMIN_NAME: "operator", INITIAL_ADMIN_EMAIL: "operator@example.org",
    INITIAL_ADMIN_PASSWORD: password });
  compose("up", "-d");
  await ready();
  assert(!compose("logs").includes(password));
  assert.equal(sql("SELECT domain FROM instance WHERE id=1"), host);
  assert.equal((await http("/readyz")).status, 200);
  assert.equal((await http("/")).status, 503);
  assert.equal((await http("/api/alpha/user/login", {})).status, 503);
  assert.equal((await http("/", null, null, "healthcheck.railway.app")).status, 404);
  assert.equal((await http("/readyz", null, null, "other.test")).status, 404);
  assert.equal((await http("/notifications/stream?user_id=1")).status, 403);
  assert.equal(sql("SELECT name FROM role JOIN user_role ON role.id=role_id WHERE user_id=1"), "Admin");
  compose("stop", "piefed");
  compose("rm", "-f", "piefed");
  for (const key of Object.keys(env)) if (key.startsWith("INITIAL_ADMIN_")) delete env[key];
  env.PIEFED_PUBLIC_HOST = host;
  compose("up", "-d");
  await ready();
  for (const service of ["postgres", "redis"]) {
    assert(!execFileSync("docker", ["port", compose("ps", "-q", service)]).length);
  }
  assert.match(exec("redis", "redis-cli", "ping"), /NOAUTH/);
  assert.equal(exec("piefed", "curl", "-fsS", "http://127.0.0.1:5000/health"), "Ok");
  assert.equal((await http("/", null, null, "other.test")).status, 404);
  assert.equal((await http("/notifications/stream?user_id=1")).status, 403);
  assert.equal(sql("SELECT name FROM role JOIN user_role ON role.id=role_id WHERE user_id=1"), "Admin");
  const wrong = await http("/api/alpha/user/login", { username: "operator", password: secret() });
  assert([400, 401, 403].includes(wrong.status));
  const token = await login();
  const community = (await api("community", { name: "localtest", title: "Local test", local_only: true },
    token)).community_view.community.id;
  const post = (await api("post", { title: "Persistent post", body: "Test message", community_id: community },
    token)).post_view.post;
  exec("piefed", "setpriv", "--reuid=python", "--regid=python", "--clear-groups",
    "touch", "app/static/media/marker");
  assert.equal(redis("SET", "smoke", "alive"), "OK");
  const cron = "SELECT last_run FROM cron_job_log WHERE name='send_queue'";
  const first = sql(cron);
  sql("INSERT INTO send_queue(actor,created,send_after) VALUES ('fixture',now()-interval '10 days',now()+interval '1 year')");
  const probe = readFileSync(new URL("./probe.py", import.meta.url), "utf8");
  compose("exec", "-T", "-u", "python", "piefed", "python", "-c", probe, "check");
  await until(() => sql("SELECT count(*) FROM send_queue WHERE actor='fixture'") === "0" && sql(cron) !== first);
  console.log("Setup, login, community, post, Celery and cron passed");
  for (const action of ["restart", "down"]) {
    compose(action);
    if (action === "down") {
      compose("up", "-d");
    }
    await ready();
    assert.equal((await api("post?id=" + post.id, null, await login())).post_view.post.title, post.title);
    exec("piefed", "test", "-f", "/data/media/marker");
    assert.equal(redis("GET", "smoke"), "alive");
    console.log(action, "persistence passed");
  }
  exec("piefed", "python", "-c", probe, "stop");
  await until(() => !compose("ps", "-q", "piefed"));
  assert(compose("logs", "piefed").includes("A required process exited"));
  compose("rm", "-f", "piefed");
  env.RAILWAY_PUBLIC_DOMAIN = env.PIEFED_PUBLIC_HOST = customMode ?
    "different.localtest.me" : "changed-42.up.railway.app";
  if (customMode) env.SERVER_NAME = env.RAILWAY_PUBLIC_DOMAIN;
  await expectRefusal("Refusing a change of site domain");
  assert.equal(sql("SELECT count(*) FROM post"), "1");
  env.RAILWAY_PUBLIC_DOMAIN = env.PIEFED_PUBLIC_HOST = host;
  if (customMode) env.SERVER_NAME = host;
  stack.volumes.empty = {};
  stack.services.piefed.volumes = ["empty:/data"];
  await expectRefusal("Incomplete setup or mismatched volume");
  assert.equal(sql("SELECT count(*) FROM post"), "1");
  console.log("Child failure, domain and volume guards passed");
} finally {
  // Compose drops unreferenced volumes from its model, even during down -v.
  if (stack.volumes.empty) {
    stack.services.piefed.volumes.push(originalMount.split(":")[0] + ":/unused:ro");
  }
  compose("down", "-v", "--remove-orphans");
  assert.equal(execFileSync("docker", ["volume", "ls", "-q", "--filter",
    "label=com.docker.compose.project=" + name]).length, 0, "Test volumes left behind");
}
