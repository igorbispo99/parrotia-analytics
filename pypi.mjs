const endpoint = "https://pypistats.org/api/packages/parrotia/overall";
const day = 86_400_000;

// PyPI Stats updates daily. The Worker cache covers cold isolates and the
// caller applies its source cache when running the same collector locally.
export async function loadPyPI() {
  const response = await fetch(endpoint, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(12_000),
    cf: { cacheEverything: true, cacheTtlByStatus: { "200-299": 86_400, "400-599": 0 } },
  });
  if (!response.ok) throw new Error(`PyPI Stats returned HTTP ${response.status}.`);
  const payload = await response.json();
  if (payload.package !== "parrotia" || !Array.isArray(payload.data)) {
    throw new Error("Unexpected PyPI Stats response.");
  }

  const days = new Map();
  for (const { date, category, downloads } of payload.data) {
    if (category !== "with_mirrors" && category !== "without_mirrors") continue;
    const time = Date.parse(`${date}T00:00:00Z`);
    if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== date ||
        !Number.isSafeInteger(downloads) || downloads < 0) {
      throw new Error("Invalid PyPI Stats daily observation.");
    }
    const counts = days.get(date) || {};
    if (category in counts) throw new Error("Repeated PyPI Stats daily observation.");
    counts[category] = downloads;
    days.set(date, counts);
  }
  if (!days.size) throw new Error("PyPI Stats has no published observations for ParrotIA.");

  const series = [...days.keys()].sort().map(date => {
    const { with_mirrors: all, without_mirrors: other } = days.get(date);
    if (all < other) throw new Error("PyPI Stats returned inconsistent mirror counts.");
    return {
      date, other: other ?? null,
      mirrors: all !== undefined && other !== undefined ? all - other : null,
    };
  });

  const end = series.at(-1).date;
  const start = new Date(Date.parse(end) - 29 * day).toISOString().slice(0, 10);
  const recent = series.filter(row => row.date >= start);
  function metric(key, kind, label) {
    const reported = recent.filter(row => row[key] !== null);
    return {
      kind, label,
      value: reported.length ? reported.reduce((sum, row) => sum + row[key], 0) : null,
      period: `${start} to ${end} · ${reported.length} reported days`,
    };
  }
  return {
    metrics: [
      metric("other", "unattributed", "Downloads excluding known mirrors"),
      metric("mirrors", "mirror", "Known mirror downloads"),
    ],
    note: "PyPI Stats updates daily. The mirror count is the difference between its two daily series. Other downloads can include CI, scripts, repeat installs and people. Missing observations are excluded.",
    series,
  };
}
