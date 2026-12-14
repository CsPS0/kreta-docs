import { z } from "zod";

const obj = z.strictObject;

export const GroupSchema = z.enum([
  "idp", "mobile", "eadmin", "eadmin-web", "files", "dkt", "dkt-mobil",
  "dkt-web", "teacher", "web", "global", "config", "legacy",
]);
export const MethodSchema = z.enum(["GET", "POST", "PUT", "PATCH", "DELETE", "unknown"]);

export const EvidenceSchema = z.union([
  obj({ file: z.string(), line: z.number().int().positive() }),
  obj({ url: z.string(), readOn: z.string() }),
]);

export const ParamSchema = obj({
  name: z.string(),
  in: z.enum(["path", "query", "header", "body"]),
  required: z.union([z.boolean(), z.literal("unknown")]),
  note: z.string().optional(),
});

export const WhySchema = obj({
  text: z.string(),
  origin: z.enum(["author", "our-reading"]),
  link: z.string().optional(),
});

export const OperationSchema = obj({
  method: MethodSchema,
  effect: z.enum(["read", "write", "unknown"]),
  params: z.array(ParamSchema),
  response: z.string().optional(),
  responseNote: z.string().optional(),
  errors: z.array(z.string()),
});

export const UsageSchema = obj({
  app: z.string(),
  method: MethodSchema,
  state: z.enum(["called", "defined-only", "docs-only", "unchecked"]),
  how: z.string().optional(),
  evidence: z.array(EvidenceSchema),
  why: WhySchema.optional(),
});

export const EndpointSchema = obj({
  id: z.string(),
  group: GroupSchema,
  host: z.string(),
  path: z.string(),
  address: z.enum(["confirmed", "assumed"]),
  addressNote: z.string().optional(),
  title: z.string().optional(),
  summary: z.string().optional(),
  why: WhySchema.optional(),
  quirks: z.array(z.string()),
  reviewed: z.boolean(),
  verified: obj({ date: z.string(), accounts: z.number().int().nonnegative() }).nullable(),
  operations: z.array(OperationSchema),
  usage: z.array(UsageSchema),
  sources: z.array(z.string()),
});

export const AppSchema = obj({
  slug: z.string(),
  repo: z.string(),
  url: z.string(),
  commit: z.string(),
  name: z.string(),
  kind: z.enum(["app", "library", "tool", "docs"]),
  family: z.string(),
  familyReason: z.string(),
  status: z.enum(["working", "retired", "unknown"]),
  statusReason: z.string(),
  license: z.string().nullable(),
  lastActive: z.string(),
  login: z.string().optional(),
  summary: z.string().optional(),
});

export const SourceSchema = obj({
  slug: z.string(),
  name: z.string(),
  url: z.string(),
  license: z.string().nullable(),
  readOn: z.string(),
  family: z.string(),
  covers: z.string(),
  era: z.enum(["v1", "current"]),
});

export const FieldListSchema = obj({
  name: z.string(),
  fields: z.array(obj({ name: z.string(), type: z.string(), note: z.string().optional() })),
  sample: z.unknown(),
});

export const LeftOutSchema = obj({ path: z.string(), reason: z.string() });

export const HistoryEventSchema = obj({
  /** YYYY, YYYY-MM or YYYY-MM-DD */
  date: z.string(),
  kind: z.enum(["kreta", "api", "app"]),
  title: z.string(),
  text: z.string(),
  /** Slugs of apps, or the repository names of documentation projects from sources.yaml. */
  apps: z.array(z.string()).optional(),
  sources: z.array(obj({ title: z.string(), url: z.string(), readOn: z.string() })).min(1),
  /** Shown to readers. */
  note: z.string().optional(),
});

export type Group = z.infer<typeof GroupSchema>;
export type Method = z.infer<typeof MethodSchema>;
export type Evidence = z.infer<typeof EvidenceSchema>;
export type Param = z.infer<typeof ParamSchema>;
export type Why = z.infer<typeof WhySchema>;
export type Operation = z.infer<typeof OperationSchema>;
export type Usage = z.infer<typeof UsageSchema>;
export type Endpoint = z.infer<typeof EndpointSchema>;
export type App = z.infer<typeof AppSchema>;
export type Source = z.infer<typeof SourceSchema>;
export type FieldList = z.infer<typeof FieldListSchema>;
export type LeftOut = z.infer<typeof LeftOutSchema>;
export type HistoryEvent = z.infer<typeof HistoryEventSchema>;
export type Dataset = {
  endpoints: Endpoint[];
  apps: App[];
  sources: Source[];
  fields: FieldList[];
  /** field list name -> the file it was read from, e.g. "fields/web.yaml" */
  fieldFiles?: Record<string, string>;
  leftOut: LeftOut[];
  /** oldest first; loadDataset always sets it */
  history?: HistoryEvent[];
};
