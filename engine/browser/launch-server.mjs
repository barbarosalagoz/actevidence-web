// Sandboxed Chromium for the ActEvidence Engine, served over the Playwright protocol.
//
// The launch options live here, not in the engine: Chromium's own sandbox is on, and every request
// goes through the egress proxy (loopback included: "<-loopback>" removes Chromium's implicit bypass).
// The container's network reaches nothing but the proxy anyway. Before accepting connections, the
// script opens a page and checks, from /proc, that the renderer really runs in its own PID and user
// namespaces; if not, it exits and the container never becomes healthy.

import { readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";

const log = (event, fields = {}) => console.log(JSON.stringify({ event, ...fields }));

function required(name) {
  const value = process.env[name];
  if (!value) {
    log("browser.config_missing", { name });
    process.exit(2);
  }
  return value;
}

const proxy = required("BROWSER_EGRESS_PROXY");
const wsPath = readFileSync(required("BROWSER_WS_PATH_FILE"), "utf8").trim();
if (!/^[A-Za-z0-9_-]{24,}$/.test(wsPath)) {
  log("browser.bad_ws_path");
  process.exit(2);
}

const server = await chromium.launchServer({
  headless: true,
  chromiumSandbox: true,
  host: "0.0.0.0",
  port: Number(process.env.BROWSER_PORT || 3000),
  wsPath: `/${wsPath}`,
  proxy: { server: proxy, bypass: "<-loopback>" },
  args: [
    "--disable-dev-shm-usage", // /dev/shm is tiny in containers; /tmp is a tmpfs
    "--disable-background-networking",
    "--disable-component-update",
    "--disable-domain-reliability",
    "--disable-sync",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-quic",
    "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
    "--disable-features=DnsOverHttps,Translate,OptimizationHints,MediaRouter",
  ],
});

function readProc(pid, file) {
  try {
    return readFileSync(`/proc/${pid}/${file}`, "utf8");
  } catch {
    return null;
  }
}

function descendants(root) {
  const parent = new Map();
  for (const entry of readdirSync("/proc")) {
    if (!/^\d+$/.test(entry)) continue;
    const ppid = /^PPid:\s+(\d+)/m.exec(readProc(entry, "status") || "")?.[1];
    if (ppid) parent.set(Number(entry), Number(ppid));
  }
  const out = [];
  for (const pid of parent.keys()) {
    for (let p = pid; p; p = parent.get(p)) {
      if (p === root && pid !== root) {
        out.push(pid);
        break;
      }
    }
  }
  return out;
}

/** The renderer must be in a nested PID namespace (NSpid lists more than one PID) and in its own user
 * namespace (a uid_map that differs from the browser process's). */
function sandboxReport(browserPid) {
  const browserCmd = readProc(browserPid, "cmdline") || "";
  const browserUidMap = (readProc(browserPid, "uid_map") || "").trim();
  const renderers = descendants(browserPid).filter((pid) => (readProc(pid, "cmdline") || "").includes("--type=renderer"));
  const checked = renderers.map((pid) => {
    const status = readProc(pid, "status") || "";
    const nspid = (/^NSpid:\s+(.+)$/m.exec(status)?.[1] || "").trim().split(/\s+/);
    const uidMap = (readProc(pid, "uid_map") || "").trim();
    return {
      pidNamespace: nspid.length > 1,
      userNamespace: uidMap !== "" && uidMap !== browserUidMap,
      seccomp: /^Seccomp:\s+(\d)/m.exec(status)?.[1] === "2",
      noNewPrivs: /^NoNewPrivs:\s+1/m.test(status),
    };
  });
  const ok =
    !browserCmd.includes("--no-sandbox") &&
    checked.length > 0 &&
    checked.every((r) => r.pidNamespace && r.userNamespace && r.seccomp);
  return { ok, renderers: checked.length, detail: checked[0] || null, noSandboxFlag: browserCmd.includes("--no-sandbox") };
}

const client = await chromium.connect(server.wsEndpoint());
const page = await (await client.newContext()).newPage();
await page.setContent("<p>sandbox check</p>");
const report = sandboxReport(server.process().pid);
await client.close();

if (!report.ok) {
  log("browser.sandbox_inactive", report);
  await server.close();
  process.exit(1);
}
log("browser.ready", { sandbox: report, proxy: proxy.replace(/\/\/.*@/, "//") });
// The healthcheck's marker (Dockerfile HEALTHCHECK). /tmp is this container's own tmpfs and only uid 1001
// runs here. A leftover entry (a restart without a fresh tmpfs) is removed first, a symlink as a link, never
// its target; "wx" then refuses to write through anything that appears in between.
rmSync("/tmp/ready", { force: true });
writeFileSync("/tmp/ready", "ok\n", { flag: "wx", mode: 0o644 });

for (const signal of ["SIGTERM", "SIGINT"]) {
  process.on(signal, async () => {
    await server.close();
    process.exit(0);
  });
}
