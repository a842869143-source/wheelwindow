// All timestamps come from normalized UTC snapshots. Subtract whole seconds
// before adding the fractional part so a boundary never loses a microsecond.
function uploadDelay(first, utc) {
  const fraction = (t) => Number(t.slice(19, -1).slice(1).padEnd(6, "0"));
  return (
    (Date.parse(utc.slice(0, 19) + "Z") - Date.parse(first.slice(0, 19) + "Z")) * 1000 +
    fraction(utc) -
    fraction(first)
  );
}

// Keep the matrix, version finder and exported evidence on the same cutoff.
function releaseMatch(project, v, i, cutoff) {
  const release = project.releases[v];
  const [file, value] = release.cells[i];
  const elapsed = file && uploadDelay(release.first, value);
  const state = file
    ? cutoff === "all" || elapsed <= Number(cutoff) * 1e6
      ? "ok"
      : "late"
    : value === "yanked" || release.files === release.yanked
      ? "yanked"
      : "gap";
  return { v, release, file, value, elapsed, state };
}

// Mirror history.version_choice. The input retains the user's column order.
// Only the summary follows the PEP 440 order supplied by Python or historyIndex.
function versionChoice(project, cutoff) {
  const versions = project.version_order;
  const common = { latest: null, latest_all_uploads: null };
  const targets = Object.fromEntries(project.targets.map((key) => [key, {
    latest: null, latest_all_uploads: null, last_gap: null, late: [], yanked: [],
  }]));
  for (const [j, v] of versions.entries()) {
    let ready = true, complete = true;
    project.targets.forEach((key, i) => {
      const item = targets[key];
      const { state, file } = releaseMatch(project, v, i, cutoff);
      if (state !== "ok") ready = false;
      if (!file) complete = false;
      if (state === "yanked") {
        item.yanked.push(v);
      } else if (state === "gap") {
        if (!item.last_gap || item.last_gap.last !== versions[j - 1]) {
          item.last_gap = {
            first: v, count: 0, previous_match: item.latest_all_uploads, recovered_at: null,
          };
        }
        item.last_gap.last = v;
        item.last_gap.count++;
      } else {
        if (item.last_gap) item.last_gap.recovered_at ??= v;
        item.latest_all_uploads = v;
        if (state === "late") item.late.push(v);
        else item.latest = v;
      }
    });
    if (ready) common.latest = v;
    if (complete) common.latest_all_uploads = v;
  }
  return { versions, common, targets };
}

// Aggregate by release, not by file. A slow upload in a release with a gap
// does not mean that waiting can complete that release.
function releaseReadiness(project, cutoff) {
  const counts = { ready: 0, late: 0, gap: 0, yanked: 0 };
  const times = new Map(),
    gaps = new Map();
  for (const v of project.versions) {
    const data = project.releases[v];
    if (data.files === data.yanked) {
      counts.yanked++;
      continue;
    }
    let delay = 0,
      missing = false;
    data.cells.forEach(([file, value], i) => {
      if (file) {
        delay = Math.max(delay, uploadDelay(data.first, value));
      } else {
        missing = true;
        if (value === "yanked") return;
        const key = project.targets[i];
        if (!gaps.has(key)) gaps.set(key, []);
        gaps.get(key).push(v);
      }
    });
    if (missing) {
      counts.gap++;
      continue;
    }
    const after = Math.ceil(delay / 1e6);
    if (cutoff === "all" || after <= Number(cutoff)) counts.ready++;
    else counts.late++;
    if (!times.has(after)) times.set(after, []);
    times.get(after).push(v);
  }
  let complete = 0;
  const milestones = [...times.keys()]
    .sort((a, b) => a - b)
    .map((after) => {
      const versions = times.get(after);
      complete += versions.length;
      return { after, versions, complete };
    });
  const recurring_gaps = Object.fromEntries([...gaps].filter(([, vs]) => vs.length >= 2));
  return { ...counts, milestones, recurring_gaps };
}
