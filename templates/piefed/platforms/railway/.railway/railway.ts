import { defineRailway, github, image, project, service, volume } from "railway/iac";

const region = "us-west2";
const secret = { generator: '${{secret(64, "abcdef0123456789")}}', isSealed: true };
const deploy = { multiRegionConfig: { [region]: { numReplicas: 1 } }, restartPolicyType: "ON_FAILURE" as const, restartPolicyMaxRetries: 5 };
const privateOnly = { serviceDomains: {}, customDomains: {}, tcpProxies: {} };

// Pass the already attached custom domain here in a private checkout only.
export default defineRailway(() => configuration());

export function configuration(customDomain?: string) {
  if (customDomain !== undefined && (!customDomain || /(^|\.)railway\.app$/i.test(customDomain))) {
    throw new Error("Only pass an attached custom domain. Omit the argument for generated domains.");
  }
  const data = volume("piefed-data", { region, sizeMB: 5000 });
  const database = volume("postgres-data", { region, sizeMB: 5000 });
  const queue = volume("redis-data", { region, sizeMB: 5000 });

  const db = service("postgres", {
    source: image("postgres:17-alpine@sha256:84962f84a57fd2e6333de040999ad81cb6497e10bbf428579955fec06c5db325"),
    deploy, networking: privateOnly,
    volumeMounts: { "/var/lib/postgresql/data": database },
    env: {
      PGDATA: "/var/lib/postgresql/data/pgdata",
      POSTGRES_DB: "piefed", POSTGRES_USER: "piefed", POSTGRES_PASSWORD: secret,
    },
  });
  const redis = service("redis", {
    source: image("redis:7.2-alpine@sha256:2f66de68111e64c3927859f158f8e666066dae2b97d9f82770a6f37a5aa1c335"),
    deploy, networking: privateOnly,
    volumeMounts: { "/data": queue },
    env: { REDIS_PASSWORD: secret },
    start: `sh -ec 'test -n "$REDIS_PASSWORD"; echo "requirepass $REDIS_PASSWORD" | docker-entrypoint.sh redis-server - --appendonly yes'`,
  });
  const app = service("piefed", {
    source: github("francescoiacono/selfhost-templates", {
      branch: "main", rootDirectory: "/templates/piefed/platforms/railway",
    }),
    build: { builder: "DOCKERFILE", dockerfilePath: "Dockerfile" },
    deploy,
    healthcheck: "/readyz", healthcheckTimeout: 600,
    // The SDK's domains option describes custom domains only.
    ...(customDomain !== undefined && { domains: [{ domain: customDomain, port: 8080 }] }),
    volumeMounts: { "/data": data },
    env: {
      ...(customDomain !== undefined && { SERVER_NAME: customDomain }),
      PORT: "8080", SECRET_KEY: secret,
      PGHOST: db.env.RAILWAY_PRIVATE_DOMAIN, PGPASSWORD: db.env.POSTGRES_PASSWORD,
      REDIS_HOST: redis.env.RAILWAY_PRIVATE_DOMAIN, REDIS_PASSWORD: redis.env.REDIS_PASSWORD,
      GUNICORN_WORKERS: "2", CELERY_CONCURRENCY: "2",
    },
  });
  return project("piefed", {
    variables: { ignore: ["piefed/INITIAL_ADMIN_*", "piefed/MAIL_*", "piefed/PIEFED_PUBLIC_HOST"] },
    resources: [db, redis, app, database, queue, data],
  });
}
