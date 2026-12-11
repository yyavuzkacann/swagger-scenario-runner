import { mkdir, writeFile, rm } from "node:fs/promises";
import { loadSpec, baseUrl } from "./swagger.js";
import { generateScenarios } from "./generator.js";
import { runScenario, formatResult, type ScenarioResult } from "./runner.js";
import { writeReports } from "./report.js";

const url = process.argv[2];
if (!url) {
  console.error("Kullanım: npm run demo -- <swagger-url>");
  process.exit(1);
}

const auth: Record<string, string> = process.env.API_TOKEN
  ? { Authorization: `Bearer ${process.env.API_TOKEN}` }
  : {};

const spec = await loadSpec(url);
const base = baseUrl();
const scenarios = generateScenarios(spec);

await rm("scenarios", { recursive: true, force: true });
await mkdir("scenarios", { recursive: true });

const counts: Record<string, number> = {};
for (const sc of scenarios) {
  const kind = sc.name.split(" - ")[1]?.replace(/ \(.*\)$/, "") ?? sc.type;
  counts[kind] = (counts[kind] ?? 0) + 1;
}
console.log(`Base URL: ${base}`);
console.log(`${scenarios.length} senaryo üretildi`, counts, "\n");

const startedAt = new Date();
const results: ScenarioResult[] = [];

for (const [i, sc] of scenarios.entries()) {
  const s = sc.steps[0];
  if (["POST", "PUT", "PATCH"].includes(s.method) && s.body === undefined && !sc.name.includes("body eksik")) {
    console.warn(`⚠ Body üretilemedi: ${sc.name}`);
  }

  await writeFile(`scenarios/${String(i + 1).padStart(3, "0")}.json`, JSON.stringify(sc, null, 2));

  const result = await runScenario(base, sc, auth);
  results.push(result);
  console.log(formatResult(result) + "\n");
}

const finishedAt = new Date();
const passed = results.filter((r) => r.passed).length;
const failed = results.length - passed;

console.log(`SONUÇ: ${results.length} senaryo, ${passed} PASS, ${failed} FAIL`);

const reportPath = await writeReports(results, { specUrl: url, baseUrl: base, startedAt, finishedAt });
console.log(`\nRapor oluşturuldu: ${reportPath}`);