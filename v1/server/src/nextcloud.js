// Minimal Nextcloud WebDAV client: chunked uploads (v2), ranged downloads, deletes.
// Files land in the user's own tree, so the Nextcloud clients sync them right away.
const crypto = require("crypto");
const http = require("http");
const https = require("https");
const path = require("path");

const CHUNK_SIZE = 32 * 1024 * 1024; // Nextcloud v2 chunks: 5 MiB to 5 GiB (last one smaller)

function createNextcloud({ url, user, password, dir, connectHost }) {
  const base = new URL(url);
  const lib = base.protocol === "https:" ? https : http;
  // Two pools: file reads (videos are streamed, often aborted by the browser)
  // must never starve uploads, deletes and moves.
  const agent = new lib.Agent({ keepAlive: true, maxSockets: 8 });
  const downloadAgent = new lib.Agent({ keepAlive: true, maxSockets: 32 });
  const auth = "Basic " + Buffer.from(`${user}:${password}`).toString("base64");

  // Talk to the local nginx directly (keeps TLS + SNI for the real host name).
  const lookup = connectHost
    ? (hostname, opts, cb) => {
        if (typeof opts === "function") {
          cb = opts;
          opts = {};
        }
        const family = connectHost.includes(":") ? 6 : 4;
        if (opts && opts.all) cb(null, [{ address: connectHost, family }]);
        else cb(null, connectHost, family);
      }
    : undefined;

  const enc = (rel) => rel.split("/").map(encodeURIComponent).join("/");
  const filesUrl = (rel) => `${base.origin}/remote.php/dav/files/${encodeURIComponent(user)}/${enc(rel)}`;
  const uploadsUrl = (id, chunk) =>
    `${base.origin}/remote.php/dav/uploads/${encodeURIComponent(user)}/${id}${chunk ? `/${chunk}` : ""}`;

  function request(method, target, { headers = {}, body, via = agent, idleMs = 3600 * 1000 } = {}) {
    return new Promise((resolve, reject) => {
      const u = new URL(target);
      const req = lib.request(
        {
          method,
          protocol: u.protocol,
          hostname: u.hostname,
          port: u.port || undefined,
          path: u.pathname + u.search,
          servername: u.hostname,
          agent: via,
          lookup,
          headers: { Authorization: auth, ...headers },
        },
        resolve
      );
      req.setTimeout(idleMs, () => req.destroy(new Error(`Nextcloud ${method} timeout`)));
      req.on("error", reject);
      req.end(body);
    });
  }

  async function call(method, target, opts) {
    const res = await request(method, target, opts);
    res.resume();
    await new Promise((r) => {
      res.on("end", r);
      res.on("error", r);
    });
    return res.statusCode;
  }

  const knownDirs = new Set();
  async function ensureDir(rel) {
    let cur = "";
    for (const part of rel.split("/")) {
      cur = cur ? `${cur}/${part}` : part;
      if (knownDirs.has(cur)) continue;
      const st = await call("MKCOL", filesUrl(cur));
      if (st !== 201 && st !== 405) throw new Error(`Nextcloud MKCOL ${cur}: ${st}`);
      knownDirs.add(cur);
    }
  }

  async function exists(rel) {
    const st = await call("PROPFIND", filesUrl(rel), { headers: { Depth: "0" } });
    if (st === 207) return true;
    if (st === 404) return false;
    throw new Error(`Nextcloud PROPFIND: ${st}`);
  }

  async function freeName(folder, wanted) {
    const ext = path.extname(wanted);
    const stem = wanted.slice(0, wanted.length - ext.length);
    for (let i = 1; i < 100; i++) {
      const name = i === 1 ? wanted : `${stem} (${i})${ext}`;
      if (!(await exists(`${folder}/${name}`))) return name;
    }
    return `${stem} (${crypto.randomBytes(3).toString("hex")})${ext}`;
  }

  /**
   * Stream an incoming file to <dir>/<sub>/<name> without touching the local disk.
   * Rejects (and cleans up) if the stream was truncated by a size limit.
   */
  async function uploadStream(stream, sub, wantedName) {
    const folder = `${dir}/${sub}`;
    await ensureDir(folder);
    const name = await freeName(folder, wantedName);
    const rel = `${folder}/${name}`;
    const dest = filesUrl(rel);
    const id = `private-clipboard-${Date.now()}-${crypto.randomBytes(6).toString("hex")}`;

    let truncated = false;
    stream.on("limit", () => {
      truncated = true;
    });

    const st = await call("MKCOL", uploadsUrl(id), { headers: { Destination: dest } });
    if (st !== 201) throw new Error(`Nextcloud MKCOL uploads: ${st}`);

    let total = 0;
    let index = 0;
    let parts = [];
    let partLen = 0;
    const flush = async () => {
      index += 1;
      const buf = Buffer.concat(parts, partLen);
      parts = [];
      partLen = 0;
      const s = await call("PUT", uploadsUrl(id, String(index).padStart(5, "0")), {
        headers: { Destination: dest, "Content-Length": String(buf.length) },
        body: buf,
      });
      if (s >= 300) throw new Error(`Nextcloud PUT chunk ${index}: ${s}`);
    };

    try {
      for await (const data of stream) {
        parts.push(data);
        partLen += data.length;
        total += data.length;
        if (partLen >= CHUNK_SIZE) await flush();
      }
      if (truncated) throw Object.assign(new Error("truncated"), { truncated: true });
      if (partLen > 0 || index === 0) await flush();
      const s = await call("MOVE", uploadsUrl(id, ".file"), {
        headers: { Destination: dest, "OC-Total-Length": String(total), Overwrite: "F" },
      });
      if (s >= 300) throw new Error(`Nextcloud MOVE: ${s}`);
    } catch (err) {
      stream.resume();
      await call("DELETE", uploadsUrl(id)).catch(() => {});
      throw err;
    }
    return { remotePath: rel, name, size: total };
  }

  /**
   * Raw GET (Range forwarded). The caller must consume or destroy the response.
   * A read paused for 5 min (nobody consuming it) is dropped, freeing its socket.
   */
  function download(rel, range) {
    return request("GET", filesUrl(rel), {
      headers: range ? { Range: range } : {},
      via: downloadAgent,
      idleMs: 5 * 60 * 1000,
    });
  }

  async function remove(rel) {
    const st = await call("DELETE", filesUrl(rel));
    if (st >= 300 && st !== 404) throw new Error(`Nextcloud DELETE: ${st}`);
  }

  /** Move a file to another sub-folder of <dir>; returns the new relative path. */
  async function moveTo(rel, sub) {
    const folder = `${dir}/${sub}`;
    if (path.posix.dirname(rel) === folder) return rel;
    await ensureDir(folder);
    const name = await freeName(folder, path.posix.basename(rel));
    const target = `${folder}/${name}`;
    const st = await call("MOVE", filesUrl(rel), {
      headers: { Destination: filesUrl(target), Overwrite: "F" },
    });
    if (st >= 300) throw new Error(`Nextcloud MOVE: ${st}`);
    return target;
  }

  function folderWebUrl(rel) {
    return `${base.origin}/apps/files/files?dir=${encodeURIComponent(`/${path.posix.dirname(rel)}`)}`;
  }

  return { uploadStream, download, remove, moveTo, folderWebUrl, rootWebUrl: folderWebUrl(`${dir}/x`) };
}

module.exports = { createNextcloud };
