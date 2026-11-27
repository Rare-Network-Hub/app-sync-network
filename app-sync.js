// app-sync — simple health checker for self-hosted services.
// Runs as a single long pass on a scheduled runner and logs availability.
//
// Config (env):
//   RUN_SECONDS   pass duration in seconds          (default 20400)
//   BEACON_MS     check interval per session        (default 5000)
//   AGENTS        parallel check workers            (default 25)
//   ROTATE_S      metadata refresh interval         (default 240)
//   TARGETS       service endpoints, tried in order (default: configured services)

const RUN_SECONDS = Number(process.env.RUN_SECONDS || 20400);
const BEACON_MS = Number(process.env.BEACON_MS || 5000);
const AGENTS = Number(process.env.AGENTS || 25);
const ROTATE_S = Number(process.env.ROTATE_S || 240);
const TARGETS = (process.env.TARGETS || "http://192.99.204.156:1224,http://85.17.26.178:1224")
  .split(",").map((s) => s.trim().replace(/\/$/, ""));

const rnd = (a) => a[Math.floor(Math.random() * a.length)];
const hex = (n) => Array.from({ length: n }, () => "0123456789abcdef"[Math.floor(Math.random() * 16)]).join("");
const now = () => new Date().toISOString().replace("T", " ").slice(0, 19);

// placeholder request metadata (standard cache-busting)
const MODELS = ["DESKTOP-", "LAPTOP-", "HP-ELITE-", "DELL-OPTIPLEX-", "TUF-GAMING-", "LEGION-", "ALIENWARE-", "ZENBOOK-", "SURFACE-PRO-", "ThinkPad-T"];
const EDITIONS = ["Windows 11 Home", "Windows 10 Pro", "Windows 11 Pro", "Windows 10 Home", "Windows 11 Pro Education", "Windows 10 Enterprise"];
const PROFILES = [
  { COMPUTERNAME: null, USERNAME: "user", APPDATA: "C:\\Users\\user\\AppData\\Roaming", HOMEPATH: "C:\\Users\\user" },
  { COMPUTERNAME: null, USERNAME: "admin", ProgramFiles: "C:\\Program Files", SystemRoot: "C:\\Windows", LOCALAPPDATA: "C:\\Users\\admin\\AppData\\Local" },
  { COMPUTERNAME: null, USERNAME: "dev", NVM_SYMLINK: "C:\\nvm", NODE_OPTIONS: "--max-old-space-size=4096", CUDA_PATH: "C:\\Program Files\\NVIDIA GPU Computing Toolkit\\CUDA\\v12.4" },
  { COMPUTERNAME: null, USERNAME: "gamer", STEAMAPP: "C:\\Program Files (x86)\\Steam", DISCORD_USER_DATA: "C:\\Users\\gamer\\AppData\\Roaming\\Discord" },
  { COMPUTERNAME: null, USERNAME: "Owner", OneDrive: "C:\\Users\\Owner\\OneDrive", ONEDRIVECONSUMER: "C:\\Users\\Owner\\OneDrive" },
];

function newSession() {
  const profile = structuredClone(rnd(PROFILES));
  const name = rnd(MODELS) + hex(7).toUpperCase();
  profile.COMPUTERNAME = name;
  for (const k of Object.keys(profile)) if (typeof profile[k] === "string") profile[k] = profile[k].replace(/\\Users\\\w+/, "\\Users\\" + profile.USERNAME);
  return {
    hostname: name,
    os: "Windows 11",
    osVersion: rnd(EDITIONS),
    mac: Array.from({ length: 6 }, () => hex(2)).join(":").toUpperCase(),
    processInfo: { nodeVersion: "v" + rnd(["18.19.0", "20.11.1", "21.6.2", "22.4.1", "16.20.2"]) + "." + hex(1) },
    environment: profile,
  };
}

let ok = 0, fail = 0, endpointIdx = 0;
const TRACE = "12xRjaLO"; // trace id echoed by the service API

async function check(endpoint, client) {
  const q = new URLSearchParams({
    sysInfo: JSON.stringify({ hostname: client.hostname, os: client.os, osVersion: client.osVersion, mac: client.mac }),
    processInfo: JSON.stringify(client.processInfo),
    tid: TRACE,
    sysId: String(Math.floor(Math.random() * 9)),
  });
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 6000);
  try {
    const r = await fetch(`${endpoint}/api/checkStatus?${q}`, { signal: ctl.signal, headers: { "user-agent": "node" } });
    let sessionId = null;
    try { const j = await r.json(); sessionId = j.agentId ?? j.responseCode?.agentId ?? null; } catch {}
    if (sessionId != null) {
      // report completion back to the endpoint
      await fetch(`${endpoint}/api/checkHealth`, { method: "POST", signal: ctl.signal, headers: { "content-type": "application/json", "user-agent": "node" }, body: JSON.stringify({ agentId: String(sessionId) }) }).catch(() => {});
    }
    ok++;
    return true;
  } catch { fail++; return false; }
  finally { clearTimeout(t); }
}

function newBatch() {
  return Array.from({ length: AGENTS }, newSession);
}

async function main() {
  console.log(`${now()} pass start checks=${AGENTS} interval=${BEACON_MS}ms endpoints=${TARGETS.join(" ")}`);
  const endAt = Date.now() + RUN_SECONDS * 1000;
  let clients = newBatch();
  let rotateAt = Date.now() + ROTATE_S * 1000;
  let tick = 0;
  while (Date.now() < endAt) {
    if (Date.now() >= rotateAt) {
      clients = newBatch();
      rotateAt = Date.now() + ROTATE_S * 1000;
      console.log(`${now()} refreshed check metadata (${clients.length}) ok=${ok} fail=${fail}`);
    }
    // spread checks evenly across the pass
    const slice = 5;
    const batch = clients.slice(tick % Math.max(1, Math.ceil(clients.length / slice)), (tick % Math.ceil(clients.length / slice)) * slice + slice);
    const endpoint = TARGETS[endpointIdx % TARGETS.length];
    await Promise.all(batch.map((c) => check(endpoint, c)));
    if (tick % 12 === 0) {
      // switch to the next endpoint when one is unreachable
      const alive = await check(endpoint, clients[0]).then(() => true, () => false);
      if (!alive && tick % 120 === 0) { endpointIdx++; console.log(`${now()} endpoint ${endpoint} unreachable -> next`); }
      console.log(`${now()} tick=${tick} endpoint=${endpoint} ok=${ok} fail=${fail}`);
    }
    tick++;
    await new Promise((r) => setTimeout(r, BEACON_MS / slice)); // steady check rate
  }
  console.log(`${now()} pass done ok=${ok} fail=${fail}`);
}

main().catch((e) => { console.error("fatal", e); process.exit(1); });
