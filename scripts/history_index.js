// Hosted history only. Read the Simple JSON representation, never the file URLs.
// Version selection is independent of the order of either list in the index.
function historyIndex(catalog) {
  "use strict";
  const preview = wheelPreview(catalog);
  function require(ok, reason = "format") {
    if (!ok) throw new Error(reason);
  }
  const decimal = (s) => (s || "0").replace(/^0+(?=\d)/, "");
  function version(text) {
    if (typeof text !== "string" || text.length > 100) return null;
    const m = text
      .toLowerCase()
      .match(
        /^v?(?:(\d+)!)?(\d+(?:\.\d+)*)(?:[-_.]?(a|b|rc|alpha|beta|c|preview|pre)[-_.]?(\d*))?(?:-(\d+)|[-_.]?(post|rev|r)[-_.]?(\d*))?(?:[-_.]?(dev)[-_.]?(\d*))?(?:\+([a-z0-9]+(?:[._-][a-z0-9]+)*))?$/
      );
    if (!m) return null;
    const epoch = decimal(m[1]),
      parts = m[2].split(".").map(decimal);
    const post = m[5] || m[6] ? decimal(m[5] || m[7]) : null;
    const kind = { alpha: "a", beta: "b", c: "rc", pre: "rc", preview: "rc" }[m[3]] || m[3];
    const local = m[10]
      ?.split(/[._-]/)
      .map((x) => (/^\d+$/.test(x) ? decimal(x) : x))
      .join(".");
    const suffix =
      (kind ? kind + decimal(m[4]) : "") +
      (post === null ? "" : ".post" + post) +
      (m[8] ? ".dev" + decimal(m[9]) : "") +
      (local ? "+" + local : "");
    const prefix = epoch === "0" ? "" : epoch + "!";
    const value = prefix + parts.join(".") + suffix;
    while (parts.length > 1 && parts.at(-1) === "0") parts.pop();
    return {
      epoch,
      parts,
      post,
      pre: kind ? [kind, decimal(m[4])] : null,
      dev: m[8] ? decimal(m[9]) : null,
      local,
      key: prefix + parts.join(".") + suffix,
      value,
      stable: !kind && !m[8] && !local,
    };
  }
  // Compare normalized PEP 440 components as decimal strings. A user can
  // explicitly select pre/dev/local versions as well as stable releases.
  function versionOrder(a, b) {
    function cmp(x, y) {
      return x.length - y.length || (x > y ? 1 : x < y ? -1 : 0);
    }
    function stage(v) {
      if (v.pre) return { a: 0, b: 1, rc: 2 }[v.pre[0]];
      return v.dev !== null && v.post === null ? -1 : 3;
    }
    let d = cmp(a.epoch, b.epoch);
    for (let i = 0; !d && i < Math.max(a.parts.length, b.parts.length); i++) {
      d = cmp(a.parts[i] || "0", b.parts[i] || "0");
    }
    d ||= stage(a) - stage(b) || cmp(a.pre?.[1] ?? "", b.pre?.[1] ?? "");
    d ||= cmp(a.post ?? "", b.post ?? "");
    if (d) return d;
    if (a.dev !== b.dev) {
      if (a.dev === null || b.dev === null) return a.dev === null ? 1 : -1;
      return cmp(a.dev, b.dev);
    }
    const x = a.local?.split(".") ?? [], y = b.local?.split(".") ?? [];
    for (let i = 0; i < Math.min(x.length, y.length); i++) {
      if (x[i] === y[i]) continue;
      const numX = /^\d+$/.test(x[i]), numY = /^\d+$/.test(y[i]);
      if (numX !== numY) return numX ? 1 : -1;
      return numX ? cmp(x[i], y[i]) : x[i] > y[i] ? 1 : -1;
    }
    return x.length - y.length;
  }
  function selection(text, last) {
    if (last) {
      require([3, 6, 12].includes(last), "versions");
      return { last };
    }
    const tokens = text
      .trim()
      .split(/[\s,]+/)
      .map(version);
    require(tokens.length <= 12 &&
      tokens.every(Boolean) &&
      new Set(tokens.map((v) => v.key)).size === tokens.length, "versions");
    return { versions: tokens };
  }
  function targets(text, project) {
    const labels = [];
    for (const line of text.split(/\r?\n/)) {
      const binding = line.trim().match(/^# wheelwindow-project:\s*(.*)$/);
      if (binding) require(preview.normalize(binding[1]) === project, "binding");
      const target = line.split("#")[0].trim();
      if (!target) continue;
      const [py, os, extra] = target.split("@");
      require(extra === undefined &&
        Object.hasOwn(catalog.pythons, py) &&
        Object.hasOwn(catalog.platforms, os), "target");
      labels.push(target);
    }
    require(labels.length >= 1 && labels.length <= 48 && new Set(labels).size === labels.length, "targets");
    return labels;
  }
  // History can count unsupported old files as skipped. In a release inventory
  // a malformed wheel is a hard error, even in a multi-package repository.
  function identify(filename, project, strict = false) {
    const wheel = typeof filename === "string" && filename.endsWith(".whl");
    function invalid() {
      require(!strict || !wheel);
      return null;
    }
    if (typeof filename !== "string" || !/^[a-z0-9][a-z0-9_.!+-]{0,510}$/i.test(filename))
      return invalid();
    let name, text;
    if (wheel) {
      const sections = filename.slice(0, -4).split("-");
      if (![5, 6].includes(sections.length) || (sections.length === 6 && !/^\d/.test(sections[2])))
        return invalid();
      [name, text] = sections;
      if (strict) {
        require(/^[\w.]+$/.test(name) && !name.includes("__"));
        const [py, abi, os] = sections.slice(-3).map((axis) => axis.split("."));
        require(
          py.length * abi.length * os.length <= 512 &&
          py.every((tag) => /^[a-z_]\w*$/i.test(tag)) &&
          abi.every((tag) => /^\w+$/.test(tag)) &&
          os.every((tag) => /^\w+$/.test(tag))
        );
      }
    } else if (/\.(tar\.gz|zip)$/.test(filename)) {
      const stem = filename.replace(/\.(tar\.gz|zip)$/, "");
      const separator = stem.lastIndexOf("-");
      if (separator < 1) return null;
      name = stem.slice(0, separator);
      text = stem.slice(separator + 1);
    } else return null;
    const v = version(text);
    if (!v) return invalid();
    let canonical;
    try {
      canonical = preview.normalize(name);
    } catch (error) {
      if (strict) return invalid();
      throw error;
    }
    require(project === null || canonical === project);
    return strict || project === null ? { ...v, project: canonical } : v;
  }
  // Keep this exception inside history grouping. The index can corroborate an
  // old archive name, but never turn it into evidence for a guessed release.
  function ambiguousSource(filename, project, listed) {
    if (
      typeof filename !== "string" ||
      filename.length > 511 ||
      !(filename.endsWith(".zip") || filename.endsWith(".tar.gz"))
    ) return null;
    const old = filename.match(
      /^([a-z0-9_.-]+)-((\d+(?:\.\d+)+)(\.post|-dev)?-\d+|\d{4}-\d\d-\d\d)\.(?:tar\.gz|zip)$/i
    );
    if (!old || preview.normalize(old[1]) !== project) return null;
    const [, , raw, base, kind] = old;
    if (listed.has(raw)) return raw;
    require(listed.has(base) && kind?.toLowerCase() !== "-dev");
    return base;
  }
  function group(index, project) {
    require(index && preview.normalize(index.name) === project && Array.isArray(index.files));
    const versions = index.versions === undefined ? [] : index.versions;
    require(Array.isArray(versions) && versions.every((v) => typeof v === "string"));
    const listed = new Set(versions);
    const groups = new Map();
    let skipped = 0;
    for (const file of index.files) {
      const old = ambiguousSource(file?.filename, project, listed);
      const v = old ? version(old) : identify(file?.filename, project);
      if (!v || old) skipped++;
      if (!v) continue;
      if (!groups.has(v.key)) groups.set(v.key, { v, files: [] });
      const release = groups.get(v.key);
      if (old) release.ambiguous = true;
      else release.files.push(file);
    }
    return { groups, skipped, project };
  }
  function measure(index, selected, labels, sdist) {
    const { groups, skipped, project } = index;
    const versions =
      selected.versions ||
      Array.from(groups.values(), (g) => g.v)
        .filter((v) => v.stable)
        .sort(versionOrder)
        .slice(-selected.last);
    require(versions.length, "empty");
    const probe = preview.probes(labels);
    const releases = {};
    let tags = 0;
    for (const v of versions) {
      require(groups.has(v.key), "absent");
      require(!groups.get(v.key).ambiguous, "legacy");
      const raw = groups.get(v.key).files;
      require(raw.length <= 4096);
      const urls = raw.map((f) => {
        require(typeof f.yanked === "boolean" || typeof f.yanked === "string");
        require(f["requires-python"] === null || typeof f["requires-python"] === "string");
        const wheel = f.filename.endsWith(".whl");
        if (wheel) {
          const axes = f.filename.slice(0, -4).split("-").slice(-3);
          tags += axes.reduce((total, s) => total * s.split(".").length, 1);
          require(tags * labels.length <= 2000000, "large");
        }
        return {
          filename: f.filename,
          digests: f.hashes,
          yanked: f.yanked !== false,
          packagetype: wheel ? "bdist_wheel" : "sdist",
          upload_time_iso_8601: f["upload-time"],
          requires_python: f["requires-python"],
        };
      });
      const snapshot = preview.unpack({ info: { name: project, version: v.value }, urls }, project);
      const files = snapshot.files;
      const matches = probe(snapshot);
      const cells = matches.map((m) => (m.status === "ready" ? [m.filename, m.uploaded] : [null, m.status]));
      if (sdist) {
        const source = files.find((f) => !f.yanked && !f.filename.endsWith(".whl"));
        const withdrawn = files.some((f) => !f.yanked) && files.some((f) => !f.filename.endsWith(".whl"));
        cells.push(source ? [source.filename, source.uploaded] : [null, withdrawn ? "yanked" : "missing-sdist"]);
      }
      releases[v.value] = {
        first: files[0].uploaded,
        files: files.length,
        yanked: files.filter((f) => f.yanked).length,
        cells,
        matches,
        snapshot,
      };
    }
    return {
      project,
      label: project,
      skipped,
      sdist,
      versions: versions.map((v) => v.value),
      version_order: versions.slice().sort(versionOrder).map((v) => v.value),
      targets: sdist ? labels.concat("sdist") : labels,
      releases,
      focus: versions.at(-1).value,
    };
  }
  // Snapshot comparison ignores support probes. A new file matters to a lock
  // even if a universal wheel already matched every requested target.
  function compareSnapshots(obj, snapshot) {
    require(obj?.schema === "wheelwindow.snapshot/v1" &&
      obj.origin === "pypi" &&
      Array.isArray(obj.files) &&
      obj.files.length &&
      obj.files.length <= 4096, "snapshot");
    const project = snapshot.project,
      key = version(snapshot.version).key;
    require(preview.normalize(obj.project) === project && version(obj.version)?.key === key, "identity");
    const urls = obj.files.map((f) => {
      require(identify(f?.filename, project)?.key === key && typeof f.yanked === "boolean");
      require(
        f.requires_python === null ||
          (typeof f.requires_python === "string" && /^[\x20-\x7e]{0,512}$/.test(f.requires_python))
      );
      return {
        filename: f.filename,
        digests: { sha256: f.sha256 },
        yanked: f.yanked,
        packagetype: f.filename.endsWith(".whl") ? "bdist_wheel" : "sdist",
        upload_time_iso_8601: f.uploaded,
        requires_python: f.requires_python,
      };
    });
    const before = preview.unpack({ info: { name: project, version: obj.version }, urls }, project);
    const byName = (release) => new Map(release.files.map((f) => [f.filename, f]));
    const old = byName(before),
      current = byName(snapshot);
    const result = {
      project,
      version: snapshot.version,
      before_files: old.size,
      after_files: current.size,
      added: 0,
      removed: 0,
      changed: 0,
      rows: [],
    };
    const names = new Set([...old.keys(), ...current.keys()]);
    for (const filename of [...names].sort()) {
      const a = old.get(filename),
        b = current.get(filename);
      const fields =
        a && b ? ["sha256", "requires_python", "uploaded", "yanked"].filter((k) => a[k] !== b[k]) : [];
      if (a && b && !fields.length) continue;
      const kind = !a ? "added" : !b ? "removed" : "changed";
      result[kind]++;
      result.rows.push({ filename, kind, fields, before: a, after: b });
    }
    return result;
  }
  return {
    normalize: preview.normalize, version, identify, selection, targets, group, measure, compareSnapshots,
  };
}
