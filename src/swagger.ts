import SwaggerParser from "@apidevtools/swagger-parser";

let spec: any;
let specUrl: string;

export async function loadSpec(url: string) {
  specUrl = url;
  spec = await SwaggerParser.dereference(url);
  return spec;
}

export function baseUrl(): string {
  let b: string;
  if (spec.servers?.[0]?.url) {
    b = spec.servers[0].url;
  } else {
    b = `${spec.schemes?.[0] ?? "https"}://${spec.host ?? new URL(specUrl).host}${spec.basePath ?? ""}`;
  }
  return new URL(b, specUrl).toString().replace(/\/$/, "");
}