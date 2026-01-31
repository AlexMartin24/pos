import { execSync } from "child_process";
import path from "path";
import fs from "fs";
import dotenv from "dotenv";

const rootEnv = path.resolve(__dirname, "..", "..", ".env");
if (fs.existsSync(rootEnv)) {
  dotenv.config({ path: rootEnv });
} else {
  dotenv.config(); // fallback to default
}

function getEnv(name: string, required = true): string {
  const v = process.env[name];
  if (!v && required) {
    console.error(`❌ Falta la variable ${name} en .env o entorno`);
    process.exit(1);
  }
  return String(v || "");
}

function run(cmd: string) {
  console.log(`\n$ ${cmd}`);
  execSync(cmd, { stdio: "inherit" });
}

const ACCESS_TOKEN = getEnv("MP_ACCESS_TOKEN");
const WEBHOOK_SECRET = getEnv("MP_WEBHOOK_SECRET");
const COLLECTOR_ID = getEnv("MP_COLLECTOR_ID");
const BASE_URL = process.env.PUBLIC_BASE_URL || "";

const args = process.argv.slice(2);
const configureOnly = args.includes("--configure-only");

const setCmd =
  `npx firebase functions:config:set ` +
  `mp.access_token="${ACCESS_TOKEN}" ` +
  `mp.webhook_secret="${WEBHOOK_SECRET}" ` +
  `mp.collector_id="${COLLECTOR_ID}" ` +
  (BASE_URL ? `app.base_url="${BASE_URL}" ` : ``);

try {
  run(setCmd.trim());
  if (!configureOnly) {
    run(`npx firebase deploy --only functions`);
  } else {
    console.log("\n✅ Configuración aplicada. Ejecute 'npm run deploy' para desplegar.");
  }
} catch (err: any) {
  console.error("❌ Error ejecutando despliegue:", err.message || err);
  process.exit(1);
}

