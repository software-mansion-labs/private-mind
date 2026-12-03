import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { judgeRuns } from './known.mjs';

const METRICS = [
  { id: 'decodeTokPerS', title: 'Decode tok/s', digits: 1, higher: true },
  { id: 'ttftMs', title: 'TTFT ms', digits: 0, higher: false },
  { id: 'loadMs', title: 'Load ms', digits: 0, higher: false },
  { id: 'peakMemoryMB', title: 'Peak memory MB', digits: 0, higher: false },
  { id: 'headroomMB', title: 'Min free memory MB', digits: 0, higher: true },
  { id: 'quality', title: 'Quality v2', digits: 0, higher: true },
  { id: 'standardScore', title: 'Standard score', digits: 0, higher: true },
  { id: 'extendedScore', title: 'Extended score', digits: 0, higher: true },
];
const BYTES_PER_MB = 1024 * 1024;

export class MixedVersionsError extends Error {}

const jsonFilesIn = (target) => {
  const stat = fs.statSync(target);
  if (stat.isFile()) return [target];
  return fs
    .readdirSync(target, { withFileTypes: true })
    .flatMap((entry) =>
      entry.isDirectory()
        ? jsonFilesIn(path.join(target, entry.name))
        : entry.name.endsWith('.json')
          ? [path.join(target, entry.name)]
          : []
    );
};

const isJudged = (value) =>
  value && Array.isArray(value.runs) && value.runs.every((run) => run.models);

const asReports = (value) => {
  if (Array.isArray(value)) return value.filter((item) => item?.models);
  if (value?.models) return [value];
  if (value?.run?.models) return [value.run];
  return [];
};

export const loadJudgedRuns = (paths) => {
  const judged = [];
  const raw = [];
  for (const target of paths) {
    for (const file of jsonFilesIn(target)) {
      let value;
      try {
        value = JSON.parse(fs.readFileSync(file, 'utf8'));
      } catch {
        continue;
      }
      if (isJudged(value)) judged.push(...value.runs);
      else asReports(value).forEach((report) => raw.push({ file, report }));
    }
  }
  if (raw.length) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'release-gate-matrix-'));
    const input = path.join(dir, 'input.json');
    const output = path.join(dir, 'judged.json');
    fs.writeFileSync(
      input,
      JSON.stringify(
        raw.map(({ file, report }, at) => ({
          label: `${path.basename(file)}#${at}`,
          report,
          simulator: report.simulator === true,
        }))
      )
    );
    judgeRuns(input, output);
    judged.push(...JSON.parse(fs.readFileSync(output, 'utf8')).runs);
  }
  return judged;
};

const versionOf = (run) => ({
  scoreVersion: run.scoreVersion ?? run.score?.scoreVersion ?? null,
  scenarioSetVersion: run.scenarioSetVersion ?? 1,
});

const versionKey = (version) =>
  `score v${version.scoreVersion ?? '?'} / scenarios v${version.scenarioSetVersion}`;

export const pickVersions = (
  runs,
  { scoreVersion, scenarioSetVersion } = {}
) => {
  const wanted = runs.filter((run) => {
    const version = versionOf(run);
    return (
      (scoreVersion === undefined || version.scoreVersion === scoreVersion) &&
      (scenarioSetVersion === undefined ||
        version.scenarioSetVersion === scenarioSetVersion)
    );
  });
  const found = [...new Set(wanted.map((run) => versionKey(versionOf(run))))];
  if (found.length > 1) {
    throw new MixedVersionsError(
      `refusing to mix versions (${found.join(', ')}); filter with --score-version and --scenario-set`
    );
  }
  return wanted;
};

const cellOf = (run, model) => {
  const measures = model.measures ?? {};
  const mb = (bytes) =>
    typeof bytes === 'number' ? bytes / BYTES_PER_MB : null;
  return {
    appVersion: `${run.appVersion} (${run.build})`,
    startedAt: run.startedAt ?? '',
    mode: run.mode,
    decodeTokPerS: measures.decodeTokPerS ?? null,
    ttftMs: measures.ttftMs ?? null,
    loadMs: measures.loadMs ?? null,
    peakMemoryMB: mb(measures.peakMemoryBytes),
    headroomMB: mb(measures.minAvailableBytes),
    quality: measures.quality ?? null,
    standardScore: measures.standardScore ?? null,
    extendedScore: measures.extendedScore ?? null,
  };
};

const latestOf = (before, cell) => {
  if (!before) return cell;
  const [older, newer] =
    before.startedAt > cell.startedAt ? [cell, before] : [before, cell];
  return {
    ...newer,
    standardScore: newer.standardScore ?? older.standardScore,
    quality: newer.quality ?? older.quality,
    extendedScore: newer.extendedScore ?? older.extendedScore,
  };
};

const hasNumbers = (cell) => METRICS.some((metric) => cell[metric.id] !== null);

export const buildMatrix = (runs, filters = {}) => {
  const picked = pickVersions(runs, filters);
  const devices = new Map();
  const models = new Map();
  for (const run of picked) {
    const device = run.deviceKey ?? run.device?.name ?? '?';
    for (const model of run.models) {
      if (model.skipped || model.loadError) continue;
      const cell = cellOf(run, model);
      if (!hasNumbers(cell)) continue;
      const catalogId = model.catalogId ?? model.name;
      models.set(catalogId, model.name);
      const row = devices.get(device) ?? {};
      row[catalogId] = latestOf(row[catalogId], cell);
      devices.set(device, row);
    }
  }
  const version = picked.length ? versionOf(picked[0]) : null;
  return {
    version,
    versionLabel: version ? versionKey(version) : 'no runs',
    metrics: METRICS,
    models: [...models]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([id, name]) => ({ id, name })),
    devices: [...devices]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, cells]) => ({ key, cells })),
  };
};

const escapeJson = (value) =>
  JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e');

export const renderHtml = (matrix) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Private Mind device x model matrix</title>
<style>
body{font:14px system-ui,sans-serif;margin:24px;color:#1b1b1f}
h1{font-size:18px;margin:0 0 4px}.sub{color:#666;margin-bottom:12px}
table{border-collapse:collapse}th,td{border:1px solid #d6d6dc;padding:6px 10px;text-align:right;vertical-align:top}
th{background:#f3f3f7;cursor:pointer;user-select:none}th.device,td.device{text-align:left;font-weight:600}
td small{display:block;color:#777}td.empty{color:#bbb;text-align:center}
select{margin-left:8px}
</style></head><body>
<h1>Device x model matrix</h1>
<div class="sub" id="sub"></div>
<label>Metric<select id="metric"></select></label>
<table id="table"></table>
<script>
const MATRIX=${escapeJson(matrix)};
const state={metric:'all',sort:null,desc:true};
const fmt=(v,d)=>v===null||v===undefined?'-':Number(v).toFixed(d);
const sub=document.getElementById('sub');
sub.textContent=MATRIX.versionLabel+' - latest run per device and model';
const select=document.getElementById('metric');
for(const [id,title] of [['all','All'],...MATRIX.metrics.map(m=>[m.id,m.title])]){
  const option=document.createElement('option');option.value=id;option.textContent=title;select.appendChild(option);
}
select.onchange=()=>{state.metric=select.value;draw();};
const metricOf=id=>MATRIX.metrics.find(m=>m.id===id);
const valueOf=(device,model)=>{
  const cell=device.cells[model];
  if(!cell)return null;
  const id=state.metric==='all'?'quality':state.metric;
  return cell[id];
};
function sortedDevices(){
  const rows=[...MATRIX.devices];
  if(state.sort===null)return rows;
  rows.sort((a,b)=>{
    const x=state.sort==='device'?a.key:valueOf(a,state.sort);
    const y=state.sort==='device'?b.key:valueOf(b,state.sort);
    if(x===null&&y===null)return 0;if(x===null)return 1;if(y===null)return -1;
    const order=typeof x==='string'?x.localeCompare(y):x-y;
    return state.desc?-order:order;
  });
  return rows;
}
function cellHtml(cell){
  if(!cell)return '<td class="empty">-</td>';
  if(state.metric!=='all'){
    const metric=metricOf(state.metric);
    return '<td>'+fmt(cell[metric.id],metric.digits)+'<small>'+cell.appVersion+'</small></td>';
  }
  const lines=MATRIX.metrics.map(m=>m.title+': '+fmt(cell[m.id],m.digits));
  return '<td>'+lines.join('<br>')+'<small>'+cell.appVersion+'</small></td>';
}
function draw(){
  const table=document.getElementById('table');
  const head='<tr><th class="device" data-sort="device">Device</th>'+MATRIX.models.map(m=>'<th data-sort="'+m.id+'">'+m.name+'</th>').join('')+'</tr>';
  const body=sortedDevices().map(d=>'<tr><td class="device">'+d.key+'</td>'+MATRIX.models.map(m=>cellHtml(d.cells[m.id])).join('')+'</tr>').join('');
  table.innerHTML=head+body;
  for(const th of table.querySelectorAll('th')){
    th.onclick=()=>{const key=th.dataset.sort;state.desc=state.sort===key?!state.desc:true;state.sort=key;draw();};
  }
}
draw();
</script></body></html>
`;

const parseArgs = (argv) => {
  const flags = {};
  const paths = [];
  for (const arg of argv) {
    if (arg.startsWith('--')) {
      const [key, ...rest] = arg.slice(2).split('=');
      flags[key] = rest.join('=');
    } else paths.push(arg);
  }
  return { flags, paths };
};

const main = () => {
  const { flags, paths } = parseArgs(process.argv.slice(2));
  if (!paths.length) {
    console.error(
      'usage: node matrix.mjs <report.json|dir>... [--out=dir] [--score-version=2] [--scenario-set=2]'
    );
    process.exit(2);
  }
  const number = (value) => (value === undefined ? undefined : Number(value));
  try {
    const matrix = buildMatrix(loadJudgedRuns(paths), {
      scoreVersion: number(flags['score-version']),
      scenarioSetVersion: number(flags['scenario-set']),
    });
    const out = flags.out || 'matrix-out';
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(
      path.join(out, 'matrix.json'),
      JSON.stringify(matrix, null, 1)
    );
    fs.writeFileSync(path.join(out, 'matrix.html'), renderHtml(matrix));
    console.log(
      `${matrix.devices.length} devices x ${matrix.models.length} models (${matrix.versionLabel}) -> ${out}`
    );
  } catch (error) {
    if (error instanceof MixedVersionsError) {
      console.error(error.message);
      process.exit(1);
    }
    throw error;
  }
};

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
