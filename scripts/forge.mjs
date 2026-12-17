// Runs forge in contracts/, finding it in ~/.foundry/bin when it is not on PATH (common on Windows).
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const win = process.platform === "win32";
const bundled = path.join(os.homedir(), ".foundry", "bin", win ? "forge.exe" : "forge");
const onPath = spawnSync("forge", ["--version"], { shell: win, stdio: "ignore" }).status === 0;
const cmd = onPath ? "forge" : existsSync(bundled) ? bundled : "forge";
const cwd = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "contracts");
const r = spawnSync(cmd, process.argv.slice(2), { cwd, stdio: "inherit", shell: onPath && win });
if (r.error) console.error(`[forge] could not start forge (install Foundry: https://getfoundry.sh): ${r.error.message}`);
process.exit(r.status ?? 1);
