import type { Scenario } from "./types.js";

export interface StepResult {
  name: string;
  passed: boolean;
  request: { method: string; url: string; headers: Record<string, string>; body?: string };
  response?: {
    status: number;
    statusText: string;
    contentType: string;
    body: string;
    truncated: boolean;
    ms: number;
  };
  problems: string[];
}

export interface ScenarioResult {
  name: string;
  type: string;
  passed: boolean;
  durationMs: number;
  steps: StepResult[];
}

const MAX_BODY = 5000;
const SENSITIVE = ["authorization", "proxy-authorization", "x-api-key", "api-key", "cookie"];

const maskHeaders = (h: Record<string, string>) =>
  Object.fromEntries(
    Object.entries(h).map(([k, v]) => [k, SENSITIVE.includes(k.toLowerCase()) ? "***" : v])
  );

const pretty = (text: string) => {
  try { return JSON.stringify(JSON.parse(text), null, 2); } catch { return text; }
};

const fill = (s: string, vars: Record<string, string>) =>
  s.replace(/\{\{(\w+)\}\}/g, (_, k) => vars[k] ?? `{{${k}}}`);

const getPath = (obj: any, p: string) => p.split(".").reduce((o, k) => o?.[k], obj);

export async function runScenario(
  base: string,
  sc: Scenario,
  auth: Record<string, string>
): Promise<ScenarioResult> {
  const vars: Record<string, string> = {};
  const steps: StepResult[] = [];
  const started = Date.now();

  for (const step of sc.steps) {
    const url = new URL(base + fill(step.path, vars));
    for (const [k, v] of Object.entries(step.query ?? {})) url.searchParams.set(k, fill(v, vars));

    const headers: Record<string, string> = { "content-type": "application/json", ...auth, ...step.headers };
    const bodyText = step.body !== undefined ? fill(JSON.stringify(step.body), vars) : undefined;

    const result: StepResult = {
      name: step.name,
      passed: false,
      request: {
        method: step.method,
        url: url.toString(),
        headers: maskHeaders(headers),
        body: bodyText !== undefined ? pretty(bodyText) : undefined,
      },
      problems: [],
    };
    steps.push(result);

    const t0 = Date.now();
    try {
      const res = await fetch(url, {
        method: step.method,
        headers,
        body: bodyText,
        signal: AbortSignal.timeout(15_000),
      });
      const ms = Date.now() - t0;
      const text = await res.text();
      let json: any;
      try { json = JSON.parse(text); } catch {}

      const shown = pretty(text);
      result.response = {
        status: res.status,
        statusText: res.statusText,
        contentType: res.headers.get("content-type") ?? "",
        body: shown.slice(0, MAX_BODY),
        truncated: shown.length > MAX_BODY,
        ms,
      };

      const problems: string[] = [];
      const expected = ([] as number[]).concat(step.expect.status);
      if (!expected.includes(res.status)) problems.push(`status ${res.status}, beklenen ${expected.join("/")}`);
      for (const [k, v] of Object.entries(step.expect.bodyFields ?? {})) {
        if (JSON.stringify(getPath(json, k)) !== JSON.stringify(v)) problems.push(`${k} beklenen ${JSON.stringify(v)}`);
      }
      if (step.expect.maxMs && ms > step.expect.maxMs) problems.push(`${ms}ms > ${step.expect.maxMs}ms`);
      for (const [name, p] of Object.entries(step.save ?? {})) {
        const val = getPath(json, p);
        if (val !== undefined) vars[name] = String(val);
      }

      result.problems = problems;
      result.passed = problems.length === 0;
      if (!result.passed) break;
    } catch (e: any) {
      result.problems.push(`istek hatası: ${e.message}`);
      break;
    }
  }

  return {
    name: sc.name,
    type: sc.type,
    passed: steps.length > 0 && steps.every((s) => s.passed),
    durationMs: Date.now() - started,
    steps,
  };
}

export function formatResult(r: ScenarioResult): string {
  const lines = r.steps.map((s) =>
    s.passed ? `  ✓ ${s.name} (${s.response?.ms}ms)` : `  ✗ ${s.name}: ${s.problems.join("; ")}`
  );
  return `${r.passed ? "PASS" : "FAIL"} ${r.name}\n${lines.join("\n")}`;
}