import type { Scenario } from "./types.js";

function requiredFields(schema: any, depth = 0): string[] {
  if (!schema || depth > 4) return [];
  const own: string[] = Array.isArray(schema.required) ? schema.required : [];
  const flagged = Object.entries<any>(schema.properties ?? {})
    .filter(([, v]) => v?.required === true)
    .map(([k]) => k);
  const inherited = (schema.allOf ?? []).flatMap((s: any) => requiredFields(s, depth + 1));
  return [...new Set([...own, ...flagged, ...inherited])];
}

function sample(schema: any, depth = 0): any {
  if (!schema || depth > 4) return "test";
  if (schema.example !== undefined) return schema.example;
  if (schema.default !== undefined) return schema.default;
  if (schema.enum) return schema.enum[0];

  if (schema.allOf) {
    const parts = schema.allOf
      .map((s: any) => sample(s, depth + 1))
      .filter((v: any) => v && typeof v === "object");
    return Object.assign({}, ...parts);
  }
  const alt = schema.oneOf?.[0] ?? schema.anyOf?.[0];
  if (alt) return sample(alt, depth + 1);

  const type = schema.type ?? (schema.properties ? "object" : schema.items ? "array" : undefined);

  switch (type) {
    case "integer":
    case "number": return schema.minimum ?? 1;
    case "boolean": return true;
    case "array": return [sample(schema.items, depth + 1)];
    case "object": {
      const o: Record<string, any> = {};
      for (const [k, v] of Object.entries<any>(schema.properties ?? {})) {
        if (v?.readOnly) continue;
        o[k] = sample(v, depth + 1);
      }
      return o;
    }
    default: {
      const formats: Record<string, string> = {
        "date-time": new Date().toISOString(),
        date: new Date().toISOString().slice(0, 10),
        email: "test@example.com",
        uuid: "3fa85f64-5717-4562-b3fc-2c963f66afa6",
      };
      return formats[schema.format] ?? "test";
    }
  }
}

function pickBodySchema(op: any, params: any[]): any {
  const content = op.requestBody?.content;
  if (content) {
    const keys = Object.keys(content);
    const key =
      keys.find((k) => k === "application/json") ??
      keys.find((k) => k.includes("json")) ??
      keys.find((k) => k === "*/*") ??
      keys[0];
    return key ? content[key]?.schema : undefined;
  }
  return params.find((p) => p.in === "body")?.schema;
}

const isStrict = (p: any) => {
  const s = p.schema ?? p;
  return s.type === "integer" || s.type === "number" || s.format === "uuid";
};

const missingValue = (p: any) => {
  const s = p.schema ?? p;
  if (s.type === "integer" || s.type === "number") return "999999999";
  if (s.format === "uuid") return "00000000-0000-0000-0000-000000000000";
  return "olmayan-kayit";
};

export function generateScenarios(spec: any): Scenario[] {
  const out: Scenario[] = [];

  for (const [path, item] of Object.entries<any>(spec.paths)) {
    for (const [method, op] of Object.entries<any>(item)) {
      if (!["get", "post", "put", "patch", "delete"].includes(method)) continue;

      const M = method.toUpperCase() as "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
      const label = `${M} ${path}`;
      const params: any[] = [...(item.parameters ?? []), ...(op.parameters ?? [])];

      const declared = params.filter((p) => p.in === "path");
      const templateNames = [...path.matchAll(/\{([^}]+)\}/g)].map((m) => m[1]);
      const pathParams = templateNames.map(
        (name) => declared.find((p) => p.name === name) ?? { name, in: "path", schema: { type: "string" } }
      );

      const buildUrl = (override: Record<string, string> = {}) => {
        let u = path;
        for (const p of pathParams) {
          const v = p.name in override ? override[p.name] : String(sample(p.schema ?? p));
          u = u.replace(`{${p.name}}`, v);
        }
        return u;
      };
      const url = buildUrl();

      const requiredQuery = params.filter((p) => p.in === "query" && p.required);
      const query: Record<string, string> = {};
      for (const p of requiredQuery) query[p.name] = String(sample(p.schema ?? p));

      const bodySchema = pickBodySchema(op, params);
      const hasBody = !!op.requestBody || params.some((p) => p.in === "body");
      let body = bodySchema ? sample(bodySchema) : undefined;
      if (hasBody && body === undefined) body = {};

      out.push({
        name: `${label} - happy path`,
        type: "happy",
        steps: [{ name: label, method: M, path: url, query, body, expect: { status: [200, 201, 202, 204], maxMs: 3000 } }],
      });

      const isArray = bodySchema?.type === "array";
      const required = requiredFields(isArray ? bodySchema.items : bodySchema);
      const target = isArray ? body?.[0] : body;

      if (hasBody && required.length === 0) {
        console.warn(`⚠ Zorunlu alan bulunamadı: ${label}`);
      }

      for (const field of required.slice(0, 3)) {
        if (!target || typeof target !== "object" || !(field in target)) continue;
        const copy = JSON.parse(JSON.stringify(body));
        delete (isArray ? copy[0] : copy)[field];
        out.push({
          name: `${label} - zorunlu alan eksik (${field})`,
          type: "negative",
          steps: [{ name: label, method: M, path: url, query, body: copy, expect: { status: [400, 422] } }],
        });
      }

      const bodyRequired =
        op.requestBody?.required === true || params.some((p) => p.in === "body" && p.required === true);
      if (bodyRequired) {
        out.push({
          name: `${label} - body eksik`,
          type: "negative",
          steps: [{ name: label, method: M, path: url, query, expect: { status: [400, 415, 422] } }],
        });
      }

      for (const q of Object.keys(query).slice(0, 2)) {
        const { [q]: _omit, ...rest } = query;
        out.push({
          name: `${label} - zorunlu query eksik (${q})`,
          type: "negative",
          steps: [{ name: label, method: M, path: url, query: rest, body, expect: { status: [400, 422] } }],
        });
      }

      for (const p of requiredQuery.filter(isStrict).slice(0, 2)) {
        out.push({
          name: `${label} - geçersiz karakter (query ${p.name})`,
          type: "negative",
          steps: [{ name: label, method: M, path: url, query: { ...query, [p.name]: "abc" }, body, expect: { status: [400, 422] } }],
        });
      }

      for (const p of pathParams) {
        out.push({
          name: `${label} - olmayan kaynak (${p.name})`,
          type: "negative",
          steps: [{ name: label, method: M, path: buildUrl({ [p.name]: missingValue(p) }), query, body, expect: { status: [404, 400] } }],
        });

        if (isStrict(p)) {
          out.push({
            name: `${label} - geçersiz karakter (${p.name})`,
            type: "negative",
            steps: [{ name: label, method: M, path: buildUrl({ [p.name]: "abc" }), query, body, expect: { status: [400, 404] } }],
          });
        }

        out.push({
          name: `${label} - id gönderilmedi (${p.name})`,
          type: "negative",
          steps: [{ name: label, method: M, path: buildUrl({ [p.name]: "" }), query, body, expect: { status: [400, 404, 405] } }],
        });
      }
    }
  }
  return out;
}