// Exercise the real SDK definition without contacting Railway.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { createRailwayContext, project } from "railway/iac";
import define from "../.railway/railway.ts";

const { resources } = await define(createRailwayContext(), project);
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
    assert.equal(svc.networking.customDomains[env.SERVER_NAME].port, Number(env.PORT));
    assert.equal(svc.deploy.healthcheckPath, "/readyz");
    assert.equal(svc.deploy.preDeployCommand, undefined);
    local.image = "piefed-railway:local";
    local.networks.push("edge");
    local.ports = ["127.0.0.1::" + env.PORT];
    env.SERVER_NAME = "piefed.test";
    env.GUNICORN_WORKERS = env.CELERY_CONCURRENCY = "1";
  } else {
    assert.match(local.image, /@sha256:[a-f0-9]{64}$/);
    for (const routes of Object.values(svc.networking)) assert.deepEqual(routes, {});
    if (svc.deploy.startCommand) {
      local.entrypoint = ["/bin/sh", "-c", svc.deploy.startCommand.replaceAll("$", () => "$$")];
    }
  }
}
