const repo = 'igorbispo99/ParrotIA';
const github = 'https://api.github.com/repos/';
export const coprURL = 'https://copr.fedorainfracloud.org/coprs/igorbispopessoal/parrotia/';
const m = (label, value, period, kind) => ({ label, value, period, kind });

function quantity(value) {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error('Unexpected provider count.');
  return value;
}

async function get(url, options = {}) {
  // Browsers send their own User-Agent; setting one there would force a CORS preflight.
  const agent = typeof document === 'undefined' ? { 'User-Agent': 'ParrotIA-analytics/1.0' } : {};
  const response = await fetch(url, {
    ...options, headers: { ...agent, ...options.headers },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error('Provider returned HTTP ' + response.status + '.');
  return response;
}

function gh(path, owner = repo) {
  const headers = { Accept: 'application/vnd.github+json' };
  return get(github + owner + path, { headers, redirect: 'error' });
}

export async function releases() {
  const groups = new Map();
  const assets = [];
  let total = 0;
  let page = 1;
  for (;;) {
    const response = await gh('/releases?per_page=100&page=' + page);
    const items = await response.json();
    if (!Array.isArray(items)) throw new Error('Unexpected GitHub release list.');
    for (const release of items.filter(item => !item.draft)) {
      for (const asset of release.assets) {
        const n = quantity(asset.download_count);
        const name = asset.name;
        const platform = /\.dmg$/i.test(name) ? 'macOS' : /\.(exe|msix|msixbundle|msi)$/i.test(name) ? 'Windows'
          : /\.(deb|rpm|snap|appimage|pkg\.tar\.zst)$/i.test(name) ? 'Linux' : 'Other assets';
        groups.set(platform, (groups.get(platform) || 0) + n);
        assets.push({ label: release.tag_name + ' · ' + name, value: n });
        total += n;
      }
    }
    if (!response.headers.get('link')?.includes('rel="next"')) break;
    page++;
  }
  return { metrics: [m('Release asset downloads', total, 'All published releases · lifetime', 'unattributed')],
    breakdown: [...groups].map(([label, value]) => ({ label, value })).sort((a,b) => b.value-a.value),
    details: assets.sort((a,b) => b.value-a.value),
    note: 'Counts every file transfer recorded on published releases, including repeats and automated downloads. WinGet and the Homebrew tap can fetch these same files. GitHub-generated source archives are outside this counter.' };
}

export async function actions() {
  const since = new Date(Date.now() - 30 * 86400000).toISOString().split('.')[0] + 'Z';
  const query = '?per_page=1&created=' + encodeURIComponent('>=' + since);
  const [report, qa] = await Promise.all(['/actions/runs' + query,
    '/actions/workflows/snap-store-qa.yml/runs' + query + '&status=success'].map(async path => (await gh(path)).json()));
  return { metrics: [m('Workflow runs', quantity(report.total_count), 'Past 30 days', 'automation'),
    m('Successful Snap delivery QA runs', quantity(qa.total_count),'Past 30 days · subset of workflow runs','automation')],
    note: 'The Snap delivery QA workflow installs an exact Store revision and exercises it on a GitHub runner. Successful QA runs are a measured example of automated use. They are included in the workflow total and cannot be subtracted from device or download counts.' };
}

export async function community() {
  const item = await (await gh('')).json();
  return { metrics: [m('Stars',quantity(item.stargazers_count),'Current','context'),m('Forks',quantity(item.forks_count),'Current','context')], note: 'Repository engagement provides public evidence of interest. A star or fork does not record a launch.' };
}

export async function winget() {
  const pr = await (await gh('/pulls/486056','microsoft/winget-pkgs')).json();
  if (pr.number !== 486056 || !['open','closed'].includes(pr.state)) throw new Error('Unexpected WinGet response.');
  return { metrics: [], status: 'listing', summary: pr.merged_at ? 'Manifest merged' : pr.state === 'open' ? 'Manifest in review' : 'Submission closed',
    note: 'Tracks the ParrotIA 1.5.3 manifest submission. Its installer points to GitHub Releases, which includes those transfers in the asset total.' };
}

export async function homebrew() {
  const x = await (await get('https://formulae.brew.sh/api/analytics/cask-install/30d.json')).json();
  if (!Array.isArray(x.items) || !x.start_date || !x.end_date) throw new Error('Unexpected Homebrew report.');
  const row = x.items.find(i => i.cask === 'igorbispo99/parrotia/parrotia');
  if (!row) return { status:'unreported', metrics:[], note:'The public 30-day cask report has no row for igorbispo99/parrotia/parrotia for ' + x.start_date + ' through ' + x.end_date + '. The tap downloads the GitHub release DMG.' };
  return { metrics:[m('Cask install events',quantity(Number(String(row.count).replaceAll(',',''))),x.start_date + ' to ' + x.end_date,'unattributed')],note:'Homebrew reports opted-in install, reinstall and upgrade operations for this exact tap. CI and repeat operations can contribute.' };
}

export async function copr() {
  const html = await (await get(coprURL)).text();
  const rows = [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(x=>x[1]).filter(x=>x.includes('/igorbispopessoal/parrotia/repo/'));
  if (!rows.length || !html.includes('Total number of downloaded packages')) throw new Error('COPR download table unavailable.');
  let packages = 0, configs = 0;
  const details = [];
  for (const row of rows) {
    const packageCounts = [...row.matchAll(/\(([\d,]+)\)\s*\*\s*<\/small>/g)];
    const config = row.match(/\(([\d,]+) downloads?\)/i);
    const channel = row.match(/\/parrotia\/repo\/([^/"]+)\//);
    if (!packageCounts.length || !config || !channel) throw new Error('COPR download table changed.');
    const subtotal = packageCounts.reduce((sum, match) => sum + quantity(Number(match[1].replaceAll(',',''))),0);
    packages += subtotal;
    configs += quantity(Number(config[1].replaceAll(',','')));
    details.push({label:channel[1] + ' · packages',value:subtotal});
  }
  return { metrics:[m('Project package downloads',packages,'Active Fedora releases · cumulative','unattributed'),m('Repository file downloads',configs,'Active Fedora releases · cumulative','unattributed')],details,
    note:'COPR counts downloads across the project, including its dependency RPMs, and publishes a separate repository configuration counter. Either can include automated requests.' };
}

export async function snapMap() {
  const html = await (await get('https://snapcraft.io/parrotia')).text();
  const match = html.match(/storeDetails\.map\(['"]#js-snap-map['"],\s*(\{[^\n]+?\})\s*\)/);
  if (!match) throw new Error('Public Snap Store map unavailable.');
  const countries = Object.values(JSON.parse(match[1]));
  if (!countries.length || countries.some(x => typeof x.name !== 'string' || !Number.isFinite(x.percentage_of_users) || x.percentage_of_users < 0 || x.percentage_of_users > 1)) throw new Error('Public Snap Store map changed.');
  const details = countries.filter(x=>x.percentage_of_users>0).sort((a,b)=>b.percentage_of_users-a.percentage_of_users)
    .map(x=>({ label:x.name,value:(x.percentage_of_users*100).toLocaleString('en-US',{maximumFractionDigits:2})+'%' }));
  return {metrics:[m('Represented countries',details.length,'Current public installed-base map','context')],details,
    note:'The public Snap map shows geographic shares of the reporting installed base. Percentages alone cannot determine how many devices have the app.'};
}

export async function piwheels() {
  // The provider publishes one index for all packages. Stop reading as soon as
  // the requested tuple arrives, keeping only a short overlap between chunks.
  const response = await get('https://www.piwheels.org/packages.json');
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let tail = '';
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      const chunk = tail + value;
      const match = chunk.match(/\[\s*"parrotia"\s*,\s*(\d+)\s*,\s*(\d+)\s*[,\]]/);
      if (match) return { metrics: [m('Wheel downloads',quantity(Number(match[1])),'Past 30 days','unattributed'),
        m('Lifetime wheel downloads',quantity(Number(match[2])),'Lifetime','unattributed')],note:'Transfers served by the piwheels Raspberry Pi package index. Its automated wheel builds and downstream downloads are different events.' };
      tail = chunk.slice(-256);
    }
    throw new Error('No piwheels download row for ParrotIA.');
  } finally { await reader.cancel(); }
}
