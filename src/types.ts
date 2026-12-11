import { z } from "zod";

export const StepSchema = z.object({
  name: z.string(),
  method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]),
  path: z.string(),
  query: z.record(z.string(), z.string()).optional(),
  headers: z.record(z.string(), z.string()).optional(),
  body: z.any().optional(),
  expect: z.object({
    status: z.union([z.number(), z.array(z.number())]),
    bodyFields: z.record(z.string(), z.any()).optional(),
    maxMs: z.number().optional(),
  }),
  save: z.record(z.string(), z.string()).optional(),
});

export const ScenarioSchema = z.object({
  name: z.string(),
  type: z.enum(["happy", "negative", "boundary", "auth", "flow"]),
  steps: z.array(StepSchema).min(1),
});

export type Scenario = z.infer<typeof ScenarioSchema>;