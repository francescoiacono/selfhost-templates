import { readFileSync } from "node:fs";
// Exercise the real SDK definition without contacting Railway.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { createRailwayContext, project } from "railway/iac";
import define, { configuration } from "../.railway/railway.ts";

assert.doesNotMatch(readFileSync(new URL("../Dockerfile", import.meta.url), "utf8"), /--mount=type=secret/);
const defaults = await define(createRailwayContext(), project);
const customHost = "forum.localtest.me";
const custom = configuration(customHost);
assert.throws(() => configuration("smoke-42.up.railway.app"), /custom domain/);
const app = config => config.resources.find(r => r.name === "piefed");
assert.equal(app(defaults).networking, undefined);
assert.equal(app(defaults).variables.SERVER_NAME, undefined);
assert.equal(app(defaults).variables.RAILWAY_PUBLIC_DOMAIN, undefined);
assert(defaults.variables.ignore.includes("piefed/PIEFED_PUBLIC_HOST"));
assert.equal(app(defaults).variables.PIEFED_PUBLIC_HOST, undefined);
assert.deepEqual(app(custom).networking.customDomains, { [customHost]: { port: 8080 } });
assert.equal(app(custom).variables.SERVER_NAME.value, customHost);
assert.equal(app(custom).networking.serviceDomains, undefined);

export const customMode = process.argv.includes("--custom");
const { resources } = customMode ? custom : defaults;
const services = resources.filter(r => r.type === "service");
const volumes = resources.filter(r => r.type === "volume");
assert.equal(services.length, 3);
assert.equal(volumes.length, 3);
const mounts = new Set();
export const stack = { services: {}, volumes: {}, networks: { private: { internal: true }, edge: {} } };
export const secret = () => randomBytes(32).toString("hex");

for (const svc of services) {
  const [mount] = Object.values(svc.volumeAttachments);
  assert.equal(Object.keys(svc.volumeAttachments).length, 1);
  const volume = volumes.find(v => v.address === mount.volume).name;
  assert.deepEqual(svc.deploy.multiRegionConfig, { [mount.volumeConfig.region]: { numReplicas: 1 } });
  assert.equal(mount.volumeConfig.sizeMB, 5000);
  assert(!mounts.has(volume));
  mounts.add(volume);
  stack.volumes[volume] = {};
  const env = {};
  for (const [key, value] of Object.entries(svc.variables)) {
    if (value.type === "literal") env[key] = value.value;
    else if (value.type === "reference") {
      const target = services.find(s => s.address === value.resource).name;
      env[key] = value.output === "RAILWAY_PRIVATE_DOMAIN" ? target :
        stack.services[target].environment[value.output];
      assert(env[key]);
    } else {
      assert.equal(value.value.isSealed, true);
      assert.equal(value.value.generator, '${{secret(64, "abcdef0123456789")}}');
      env[key] = secret();
    }
  }
  const local = stack.services[svc.name] = {
    image: svc.source.image, environment: env, networks: ["private"],
    volumes: [volume + ":" + mount.mountPath],
  };
  if (svc.name === "piefed") {
    assert.equal(mount.mountPath, "/data");
    assert.equal(env.PORT, "8080");
    assert.equal(svc.deploy.healthcheckPath, "/readyz");
    assert.equal(svc.deploy.preDeployCommand, undefined);
    local.image = "piefed-railway:local";
    local.networks.push("edge");
    local.ports = ["127.0.0.1::" + env.PORT];
    env.RAILWAY_PUBLIC_DOMAIN = customMode ? customHost : "smoke-42.up.railway.app";
    env.GUNICORN_WORKERS = env.CELERY_CONCURRENCY = "1";
  } else {
    assert.match(local.image, /@sha256:[a-f0-9]{64}$/);
    for (const routes of Object.values(svc.networking)) assert.deepEqual(routes, {});
    if (svc.deploy.startCommand) {
      local.entrypoint = ["/bin/sh", "-c", svc.deploy.startCommand.replaceAll("$", () => "$$")];
    }
  }
}
