// Local-only reader for a File supplied by the user. No extraction, requests or imports.
globalThis.WheelReader = (() => {
  "use strict";
  const index = historyIndex({});
  const MiB = 2 ** 20;
  const messages = {
    size: "Use whole bytes or a size such as 10MiB. The archive limit must be positive.",
    base: "Choose a baseline wheel to use a growth budget.",
    project: "Compare wheels from the same project.",
    tags: "Compare wheels with identical Python, ABI and platform tags.",
    bounds: "Wheel too large for the browser. Try the local CLI.",
    zip64: "Unsupported ZIP64 wheel. Use ZIP32 headers, descriptors and directory.",
    unsupported: "Unsupported browser or ZIP feature. Try the local CLI.",
    invalid: "Invalid or unreadable wheel. Check the filename, metadata and archive.",
  };
  class WheelError extends Error {
    constructor(code) {
      super(messages[code]);
      this.code = code;
    }
  }
  function check(condition, code = "invalid") {
    if (!condition) throw new WheelError(code);
  }
  function parseSize(text) {
    if (text == null || text === "") return null;
    if (typeof text === "number") {
      check(Number.isSafeInteger(text) && text >= 0, "size");
      return text;
    }
    check(typeof text === "string", "size");
    const match = text.trim().match(/^(\d{1,16})(B|KiB|MiB|GiB|KB|MB|GB)?$/);
    check(match, "size");
    const unit = { B: 1, KiB: 1024, MiB, GiB: 2 ** 30, KB: 1e3, MB: 1e6, GB: 1e9 };
    return parseSize(Number(match[1]) * unit[match[2] || "B"]);
  }
  function budgets(base, options) {
    const limit = parseSize(options.limit), max_growth = parseSize(options.max_growth);
    check(limit !== 0, "size");
    check(max_growth === null || base, "base");
    return { limit, max_growth };
  }
  function applyBudgets(report, options = {}) {
    const { limit, max_growth } = budgets(report.base, options);
    const failures = [];
    if (limit !== null && report.candidate.size > limit) failures.push("limit");
    if (max_growth !== null && report.summary.growth > max_growth) failures.push("max-growth");
    const summary = { ...report.summary, limit, max_growth, passed: !failures.length, failures };
    return { ...report, summary };
  }

  const crcTable = Uint32Array.from({ length: 256 }, (_, i) => {
    let value = i;
    for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
    return value;
  });
  function crc32(bytes) {
    let value = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) value = (value >>> 8) ^ crcTable[(value ^ bytes[i]) & 255];
    return (value ^ 0xffffffff) >>> 0;
  }
  async function sha256(bytes) {
    const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, "0")).join("");
  }
  async function inflate(packed, size) {
    let stream;
    try {
      stream = new DecompressionStream("deflate-raw");
    } catch {
      throw new WheelError("unsupported");
    }
    const reader = new Blob([packed]).stream().pipeThrough(stream).getReader();
    const bytes = new Uint8Array(size);
    let position = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (position + value.length > size) {
        await reader.cancel();
        throw new WheelError("invalid");
      }
      bytes.set(value, position);
      position += value.length;
    }
    check(position === size);
    return bytes;
  }
  // Parse only a single, bounded ZIP directory. Match local headers to their
  // records and bound every output buffer before asking the browser to inflate.
  function directory(bytes) {
    const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
    const u16 = i => data.getUint16(i, true), u32 = i => data.getUint32(i, true);
    function extraFields(pos, end) {
      while (pos < end) {
        check(pos + 4 <= end);
        check(u16(pos) !== 1, "zip64");
        pos += 4 + u16(pos + 2);
      }
      check(pos === end);
    }
    const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
    let end = bytes.length - 22;
    const start = Math.max(0, end - 65535);
    while (end >= start && u32(end) !== 0x06054b50) end--;
    check(end >= start && end + 22 + u16(end + 20) === bytes.length);
    const count = u16(end + 10), length = u32(end + 12), offset = u32(end + 16);
    check(![u16(end + 4), u16(end + 6), u16(end + 8), count].includes(0xffff) &&
      ![length, offset].includes(0xffffffff) && (end < 20 || u32(end - 20) !== 0x07064b50), "zip64");
    check(u32(end + 4) === 0 && u16(end + 8) === count && offset + length === end, "unsupported");
    check(count > 0 && count <= 16384 && length <= 8 * MiB, "bounds");
    const entries = [], paths = new Set(), roots = new Set();
    let pos = offset, unpacked = 0;
    for (let i = 0; i < count; i++) {
      check(pos + 46 <= end && u32(pos) === 0x02014b50);
      const flags = u16(pos + 8), method = u16(pos + 10), crc = u32(pos + 16);
      const packed = u32(pos + 20), size = u32(pos + 24), nameLength = u16(pos + 28);
      const mode = u32(pos + 38) >>> 28, local = u32(pos + 42);
      const next = pos + 46 + nameLength + u16(pos + 30) + u16(pos + 32);
      check(![packed, size, local].includes(0xffffffff) && u16(pos + 34) !== 0xffff, "zip64");
      check(next <= end && u16(pos + 34) === 0);
      extraFields(pos + 46 + nameLength, next - u16(pos + 32));
      check(nameLength > 0 && nameLength <= 512, "bounds");
      check(!(flags & 0x2061) && (method === 0 || method === 8), "unsupported");
      check(method !== 0 || size === packed);
      unpacked += size;
      check(size <= 128 * MiB && unpacked <= 512 * MiB, "bounds");

      const name = bytes.subarray(pos + 46, pos + 46 + nameLength);
      check((flags & 0x800) || name.every(n => n < 128), "unsupported");
      const path = decoder.decode(name);
      const dir = path.endsWith("/");
      const parts = (dir ? path.slice(0, -1) : path).split("/");
      check(parts.every(p => p && p !== "." && p !== ".."));
      check(!/[\\:\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(path) && !paths.has(path));
      check((!mode || mode === (dir ? 4 : 8)) && !(dir && size));
      paths.add(path);
      if (path.includes("/") && parts[0].endsWith(".dist-info")) roots.add(parts[0]);

      check(local + 30 <= offset && u32(local) === 0x04034b50);
      check(u32(local + 18) !== 0xffffffff && u32(local + 22) !== 0xffffffff, "zip64");
      check(flags === u16(local + 6) && method === u16(local + 8) && nameLength === u16(local + 26));
      check(name.every((n, j) => bytes[local + 30 + j] === n));
      if (!(flags & 8)) {
        check(crc === u32(local + 14) && packed === u32(local + 18) && size === u32(local + 22));
      }
      const from = local + 30 + nameLength + u16(local + 28);
      check(from + packed <= offset);
      extraFields(local + 30 + nameLength, from);
      entries.push({ path, dir, size, packed, method, crc, local, from, flags });
      pos = next;
    }
    check(pos === end && roots.size === 1);
    for (const path of paths) {
      for (let i = path.indexOf("/"); i >= 0; i = path.indexOf("/", i + 1)) {
        check(!paths.has(path.slice(0, i)));
      }
    }
    const [root] = roots;
    check(["WHEEL", "METADATA", "RECORD"].every(key => paths.has(root + "/" + key)));
    entries.sort((a, b) => a.local - b.local);
    let previousEnd = 0;
    for (const entry of entries) {
      check(entry.local >= previousEnd);
      previousEnd = entry.from + entry.packed;
      if (entry.flags & 8) {
        const wide = i => i + 20 <= offset && u32(i) === entry.crc &&
          u32(i + 4) === entry.packed && u32(i + 8) === 0 &&
          u32(i + 12) === entry.size && u32(i + 16) === 0;
        check(!wide(previousEnd) && !(u32(previousEnd) === 0x08074b50 && wide(previousEnd + 4)), "zip64");
        const fields = i => i + 12 <= offset && u32(i) === entry.crc &&
          u32(i + 4) === entry.packed && u32(i + 8) === entry.size;
        if (!fields(previousEnd)) {
          check(u32(previousEnd) === 0x08074b50 && fields(previousEnd + 4));
          previousEnd += 4;
        }
        previousEnd += 12;
      }
    }
    return { entries, root, unpacked };
  }

  function tags(text) {
    check(text.length <= 503 && /^[\w.]+-[\w.]+-[\w.]+$/.test(text));
    const [py, abi, os] = text.toLowerCase().split("-").map(axis => axis.split("."));
    check(py.length * abi.length * os.length <= 512 && [...py, ...abi, ...os].every(Boolean));
    return new Set(py.flatMap(p => abi.flatMap(a => os.map(o => [p, a, o].join("-")))));
  }
  function headers(bytes) {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/\r\n?/g, "\n");
    const fields = new Map();
    let current;
    for (const match of text.matchAll(/^([^\n\r]*)/gm)) {
      const line = match[1];
      if (!line) break;
      if (/^[ \t]/.test(line)) {
        check(current && !fields.has(current));
        continue;
      }
      const colon = line.indexOf(":");
      check(colon > 0);
      current = line.slice(0, colon).toLowerCase();
      if (!["name", "version", "wheel-version", "tag"].includes(current)) continue;
      if (!fields.has(current)) fields.set(current, []);
      const values = fields.get(current);
      check(values.length < (current === "tag" ? 512 : 1));
      values.push(line.slice(colon + 1).trim());
    }
    return fields;
  }
  function validateHeaders(metadata, wheel, identity, expected) {
    check(index.normalize(metadata.get("name")?.[0]) === identity.project);
    check(index.version(metadata.get("version")?.[0])?.key === identity.key);
    check(/^1\.\d+$/.test(wheel.get("wheel-version")?.[0]));
    const actual = new Set();
    for (const tag of wheel.get("tag") || []) {
      for (const value of tags(tag)) {
        check(expected.has(value));
        actual.add(value);
      }
    }
    check(actual.size === expected.size);
  }

  async function inspect(file) {
    check(file && typeof file.name === "string" && file.name.endsWith(".whl"));
    check(Number.isSafeInteger(file.size) && file.size > 0 && file.size <= 128 * MiB, "bounds");
    const identity = index.identify(file.name, null, true);
    const expected = tags(file.name.slice(0, -4).split("-").slice(-3).join("-"));
    const bytes = new Uint8Array(await file.arrayBuffer());
    check(bytes.length === file.size);
    const { entries, root, unpacked } = directory(bytes);
    const stem = root.slice(0, -".dist-info".length), sep = stem.indexOf("-");
    check(sep > 0 && index.normalize(stem.slice(0, sep)) === identity.project);
    check(index.version(stem.slice(sep + 1))?.key === identity.key);
    const files = new Map();
    let metadata, wheel;
    for (const entry of entries) {
      const { path, size, packed, from, method } = entry;
      const isMeta = path === root + "/METADATA", isWheel = path === root + "/WHEEL";
      if (isMeta || isWheel) check(size <= 4 * MiB, "bounds");
      const payload = bytes.subarray(from, from + packed);
      const content = method === 0 ? payload : await inflate(payload, size);
      check(crc32(content) === entry.crc);
      if (entry.dir) continue;
      if (isMeta) metadata = headers(content);
      if (isWheel) wheel = headers(content);
      let key = path;
      if (path.startsWith(root + "/") || path.startsWith(stem + ".data/")) {
        key = "/" + path.slice(stem.length);
      }
      files.set(key, { path, size, packed, sha256: await sha256(content) });
    }
    validateHeaders(metadata, wheel, identity, expected);
    const info = {
      filename: file.name, version: identity.value, sha256: await sha256(bytes),
      size: file.size, unpacked, files: files.size,
    };
    return { project: identity.project, tags: Array.from(expected).sort().join(" "), info, files };
  }

  function kind(key) {
    if (key.startsWith("/.dist-info/")) return "metadata";
    if (/\.(?:so(?:\.\d+)*|pyd|dll|dylib|lib|a|exe|wasm|node)$/i.test(key)) return "native";
    if (/\.(?:py|pyi|pyc|pyw)$/i.test(key)) return "python";
    return "data";
  }
  // Python orders Unicode code points. JS's default sort compares UTF-16
  // units, which can reorder filenames that use supplementary characters.
  function compare(a, b) {
    for (let i = 0; i < a.length && i < b.length; i++) {
      const order = a.codePointAt(i) - b.codePointAt(i);
      if (order) return order;
    }
    return a.length - b.length;
  }
  const extra = d => d.size * (d.paths.length - 1);
  const impact = (a, b) => Math.abs(b.delta) - Math.abs(a.delta) || b.delta - a.delta ||
    (b.size || b.base_size || 0) - (a.size || a.base_size || 0);
  function repeated(files) {
    const copies = new Map();
    for (const { sha256, size, path } of files.values()) {
      if (!size) continue;
      if (!copies.has(sha256)) copies.set(sha256, { sha256, size, paths: [] });
      copies.get(sha256).paths.push(path);
    }
    const groups = Array.from(copies.values()).filter(d => d.paths.length > 1);
    for (const group of groups) group.paths.sort(compare);
    return groups.sort((a, b) => extra(b) - extra(a) || compare(a.sha256, b.sha256));
  }
  function report(current, previous) {
    if (previous) {
      check(current.project === previous.project, "project");
      check(current.tags === previous.tags, "tags");
    }
    const candidate = current.info, base = previous?.info ?? null;
    const duplicates = repeated(current.files);
    const summary = {
      growth: base ? candidate.size - base.size : null,
      unpacked_growth: base ? candidate.unpacked - base.unpacked : null,
      added: 0, removed: 0, changed: 0, unchanged: 0,
      duplicate_bytes: duplicates.reduce((total, group) => total + extra(group), 0),
    };
    const old = previous?.files || new Map(), rows = [], totals = new Map();
    for (const key of new Set([...current.files.keys(), ...old.keys()])) {
      const after = current.files.get(key), before = old.get(key);
      const change = !base ? "present" : !before ? "added" : !after ? "removed" :
        before.sha256 === after.sha256 ? "unchanged" : "changed";
      if (base) summary[change]++;
      const delta = (after?.size ?? 0) - (before?.size ?? 0);
      rows.push({
        path: (after || before).path, kind: kind(key), change,
        size: after?.size ?? null, packed: after?.packed ?? null, sha256: after?.sha256 ?? null,
        base_path: before?.path ?? null, base_size: before?.size ?? null,
        base_packed: before?.packed ?? null, base_sha256: before?.sha256 ?? null,
        delta: base ? delta : null,
      });
      const name = key.includes("/") ? key.replace(/^\//, "").split("/", 1)[0] : "/";
      if (!totals.has(name)) totals.set(name, {
        name, size: null, base_size: null, files: 0, base_files: base ? 0 : null, delta: base ? 0 : null,
      });
      const item = totals.get(name);
      if (after) {
        item.size = (item.size ?? 0) + after.size;
        item.files++;
      }
      if (before) {
        item.base_size = (item.base_size ?? 0) + before.size;
        item.base_files++;
      }
      if (base) item.delta += delta;
    }
    rows.sort((a, b) => (a.change === "unchanged") - (b.change === "unchanged") ||
      impact(a, b) || compare(a.path, b.path));
    const groups = Array.from(totals.values()).sort((a, b) => impact(a, b) || compare(a.name, b.name));
    return {
      schema: "wheelwindow.footprint/v1", project: current.project, candidate, base,
      summary, rows, groups, duplicates,
    };
  }
  async function analyze(candidate, base = null, options = {}) {
    try {
      const limits = budgets(base, options);
      check(globalThis.crypto?.subtle && typeof TextDecoder !== "undefined", "unsupported");
      const current = await inspect(candidate);
      const previous = base ? await inspect(base) : null;
      return applyBudgets(report(current, previous), limits);
    } catch (error) {
      if (error instanceof WheelError) throw error;
      throw new WheelError("invalid");
    }
  }
  return Object.freeze({ analyze, parseSize, applyBudgets });
})();
