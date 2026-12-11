import { mkdir, writeFile } from "node:fs/promises";
import type { ScenarioResult, StepResult } from "./runner.js";

export interface RunInfo {
  specUrl: string;
  baseUrl: string;
  startedAt: Date;
  finishedAt: Date;
}

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" } as Record<string, string>)[c]
  );

const kindOf = (name: string) => name.split(" - ")[1]?.replace(/ \(.*\)$/, "") ?? "diğer";

function stepHtml(s: StepResult): string {
  const reqHeaders = Object.entries(s.request.headers).map(([k, v]) => `${k}: ${v}`).join("\n");
  const reqText =
    `${s.request.method} ${s.request.url}\n${reqHeaders}` +
    (s.request.body !== undefined ? `\n\n${s.request.body}` : "");

  const res = s.response;
  const resTitle = res ? `Response: ${res.status} ${res.statusText} · ${res.ms}ms` : "Response: yok";
  const resText = res
    ? (res.body || "(boş gövde)") + (res.truncated ? "\n… (kısaltıldı)" : "")
    : "Yanıt alınamadı";

  const problems = s.problems.length
    ? `<ul class="prob">${s.problems.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>`
    : "";

  return `
  <div class="step">
    <div class="stepname">${s.passed ? "✓" : "✗"} ${esc(s.name)}</div>
    ${problems}
    <div class="cols">
      <div><h4>Request</h4><pre>${esc(reqText)}</pre></div>
      <div><h4>${esc(resTitle)}</h4><pre>${esc(resText)}</pre></div>
    </div>
  </div>`;
}

function buildHtml(results: ScenarioResult[], info: RunInfo): string {
  const total = results.length;
  const passed = results.filter((r) => r.passed).length;
  const failed = total - passed;
  const rate = total ? Math.round((passed / total) * 1000) / 10 : 0;
  const duration = ((info.finishedAt.getTime() - info.startedAt.getTime()) / 1000).toFixed(1);

  // Senaryo türüne göre dağılım
  const kinds = new Map<string, { total: number; pass: number }>();
  for (const r of results) {
    const k = kindOf(r.name);
    const e = kinds.get(k) ?? { total: 0, pass: 0 };
    e.total++;
    if (r.passed) e.pass++;
    kinds.set(k, e);
  }
  const kindRows = [...kinds]
    .map(([k, v]) => `<tr><td>${esc(k)}</td><td>${v.total}</td><td class="ok">${v.pass}</td><td class="bad">${v.total - v.pass}</td></tr>`)
    .join("");

  const sorted = [...results].sort((a, b) => Number(a.passed) - Number(b.passed));
  const scenarios = sorted
    .map((r) => {
      const status = r.passed ? "PASS" : "FAIL";
      return `
  <details class="sc" data-status="${status}" data-text="${esc(r.name.toLowerCase())}"${r.passed ? "" : " open"}>
    <summary>
      <span class="badge ${r.passed ? "b-pass" : "b-fail"}">${status}</span>
      <span class="name">${esc(r.name)}</span>
      <span class="meta">${esc(r.type)} · ${r.durationMs}ms</span>
    </summary>
    ${r.steps.map(stepHtml).join("")}
  </details>`;
    })
    .join("");

  return `<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>API Test Raporu</title>
<style>
  body { font-family: -apple-system, Segoe UI, Roboto, sans-serif; margin: 0; background: #f5f6f8; color: #1f2430; }
  .wrap { max-width: 1200px; margin: 0 auto; padding: 24px; }
  h1 { margin: 0 0 4px; font-size: 24px; }
  .sub { color: #5b6475; font-size: 13px; line-height: 1.6; margin-bottom: 20px; word-break: break-all; }
  .cards { display: flex; gap: 12px; flex-wrap: wrap; margin-bottom: 20px; }
  .card { background: #fff; border-radius: 10px; padding: 14px 20px; min-width: 130px; box-shadow: 0 1px 3px rgba(0,0,0,.08); }
  .card .n { font-size: 28px; font-weight: 700; }
  .card .l { font-size: 12px; color: #5b6475; text-transform: uppercase; letter-spacing: .04em; }
  .ok { color: #1a7f37; } .bad { color: #cf222e; }
  table { border-collapse: collapse; background: #fff; border-radius: 10px; overflow: hidden; margin-bottom: 20px; box-shadow: 0 1px 3px rgba(0,0,0,.08); }
  th, td { padding: 8px 16px; text-align: left; font-size: 13px; border-bottom: 1px solid #eef0f3; }
  th { background: #fafbfc; }
  .bar { display: flex; gap: 8px; align-items: center; margin-bottom: 12px; flex-wrap: wrap; }
  .flt { border: 1px solid #d0d5dd; background: #fff; padding: 6px 14px; border-radius: 6px; cursor: pointer; font-size: 13px; }
  .flt.on { background: #1f2430; color: #fff; border-color: #1f2430; }
  #q { flex: 1; min-width: 200px; padding: 7px 12px; border: 1px solid #d0d5dd; border-radius: 6px; font-size: 13px; }
  details.sc { background: #fff; border-radius: 8px; margin-bottom: 8px; box-shadow: 0 1px 2px rgba(0,0,0,.06); }
  summary { cursor: pointer; padding: 10px 14px; display: flex; gap: 10px; align-items: center; font-size: 14px; }
  .badge { font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 4px; }
  .b-pass { background: #dafbe1; color: #1a7f37; } .b-fail { background: #ffebe9; color: #cf222e; }
  .name { flex: 1; font-weight: 500; word-break: break-all; } .meta { color: #6b7385; font-size: 12px; white-space: nowrap; }
  .step { padding: 8px 14px 14px; border-top: 1px solid #eef0f3; }
  .stepname { font-weight: 600; font-size: 13px; margin-bottom: 6px; }
  .prob { margin: 0 0 8px; padding: 8px 8px 8px 26px; background: #ffebe9; color: #a40e26; border-radius: 6px; font-size: 13px; }
  .cols { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  @media (max-width: 800px) { .cols { grid-template-columns: 1fr; } }
  h4 { margin: 0 0 4px; font-size: 12px; color: #5b6475; text-transform: uppercase; letter-spacing: .04em; }
  pre { margin: 0; background: #0f172a; color: #e2e8f0; padding: 10px 12px; border-radius: 6px; font-size: 12px; line-height: 1.5; overflow: auto; max-height: 360px; white-space: pre-wrap; word-break: break-all; }
</style>
</head>
<body>
<div class="wrap">
  <h1>API Test Raporu</h1>
  <div class="sub">
    Başlangıç: ${esc(info.startedAt.toLocaleString("tr-TR"))} · Süre: ${duration} sn<br>
    Swagger: ${esc(info.specUrl)}<br>
    Base URL: ${esc(info.baseUrl)}
  </div>

  <div class="cards">
    <div class="card"><div class="n">${total}</div><div class="l">Toplam senaryo</div></div>
    <div class="card"><div class="n ok">${passed}</div><div class="l">Pass</div></div>
    <div class="card"><div class="n bad">${failed}</div><div class="l">Fail</div></div>
    <div class="card"><div class="n">%${rate}</div><div class="l">Başarı oranı</div></div>
  </div>

  <table>
    <tr><th>Senaryo türü</th><th>Toplam</th><th>Pass</th><th>Fail</th></tr>
    ${kindRows}
  </table>

  <div class="bar">
    <button class="flt on" data-s="ALL">Tümü (${total})</button>
    <button class="flt" data-s="PASS">Pass (${passed})</button>
    <button class="flt" data-s="FAIL">Fail (${failed})</button>
    <input id="q" placeholder="Senaryo ara (örn. /pet, id gönderilmedi)">
  </div>

  ${scenarios}
</div>
<script>
  var status = 'ALL';
  var q = document.getElementById('q');
  function apply() {
    var t = q.value.toLowerCase();
    document.querySelectorAll('.sc').forEach(function (el) {
      var okS = status === 'ALL' || el.dataset.status === status;
      var okT = !t || el.dataset.text.indexOf(t) > -1;
      el.style.display = okS && okT ? '' : 'none';
    });
  }
  document.querySelectorAll('.flt').forEach(function (b) {
    b.onclick = function () {
      status = b.dataset.s;
      document.querySelectorAll('.flt').forEach(function (x) { x.classList.remove('on'); });
      b.classList.add('on');
      apply();
    };
  });
  q.oninput = apply;
</script>
</body>
</html>`;
}

export async function writeReports(results: ScenarioResult[], info: RunInfo): Promise<string> {
  await mkdir("reports", { recursive: true });
  const stamp = info.finishedAt.toISOString().replace(/[:.]/g, "-");
  const html = buildHtml(results, info);

  const htmlPath = `reports/report-${stamp}.html`;
  await writeFile(htmlPath, html);
  await writeFile("reports/latest.html", html);

  const passed = results.filter((r) => r.passed).length;
  await writeFile(
    `reports/report-${stamp}.json`,
    JSON.stringify(
      { ...info, summary: { total: results.length, passed, failed: results.length - passed }, results },
      null,
      2
    )
  );
  return htmlPath;
}