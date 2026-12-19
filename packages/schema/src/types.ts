import { z } from "zod";
import { DaySchema, HttpsUrlSchema, SlugSchema } from "./values.ts";

const obj = z.strictObject;

export const GroupSchema = z.enum([
  "idp", "mobile", "eadmin", "eadmin-web", "files", "dkt", "dkt-mobil",
  "dkt-web", "teacher", "web", "global", "config", "legacy",
]);
export const MethodSchema = z.enum(["GET", "POST", "PUT", "PATCH", "DELETE", "unknown"]);

/** A file path as the repositories write it: forward slashes, relative, no empty, "." or ".." part. */
export const isCanonicalFile = (f: string): boolean => !f.includes("\\") && f.split("/").every((s) => s !== "" && s !== "." && s !== "..");
export const FilePathSchema = z.string().refine(isCanonicalFile, "not a canonical file path (forward slashes, relative, no ./ // ..)");
/** The key that compares an app's file with the excluded list: upper and lower case do not matter. */
export const excludedKey = (app: string, file: string): string => `${app}\0${file.toLowerCase()}`;

export const EvidenceSchema = z.union([
  obj({ file: FilePathSchema, line: z.number().int().positive() }),
  obj({ url: HttpsUrlSchema, readOn: DaySchema }),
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
  link: HttpsUrlSchema.optional(),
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
  verified: obj({ date: DaySchema, accounts: z.number().int().nonnegative() }).nullable(),
  operations: z.array(OperationSchema),
  usage: z.array(UsageSchema),
  sources: z.array(z.string()),
});

/**
 * How an app signs in: on Kréta's own page ("page"), with a password it asks for and fills into that page ("form"),
 * with a password sent for a token without the page ("password"), on the web portal with cookies ("web"), or none of these.
 */
export const LoginWaySchema = z.enum(["page", "form", "password", "web", "other"]);

export const AppSchema = obj({
  slug: z.string(),
  repo: z.string(),
  url: HttpsUrlSchema,
  /** The project's own page or package page, as its repository names it; left out when that page is gone. */
  website: HttpsUrlSchema.optional(),
  commit: z.string(),
  name: z.string(),
  kind: z.enum(["app", "library", "tool", "docs"]),
  family: z.string(),
  familyReason: z.string(),
  status: z.enum(["working", "retired", "unknown"]),
  statusReason: z.string(),
  license: z.string().nullable(),
  lastActive: DaySchema,
  /** The day the project's repository was created, as its host's API gives it; history copied from an older project can be earlier. */
  started: DaySchema.optional(),
  login: z.string().optional(),
  /** Every way the login text names. */
  loginWays: z.array(LoginWaySchema).optional(),
  summary: z.string().optional(),
});

export const SourceSchema = obj({
  slug: z.string(),
  name: z.string(),
  url: HttpsUrlSchema,
  license: z.string().nullable(),
  readOn: DaySchema,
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
  sources: z.array(obj({ title: z.string(), url: HttpsUrlSchema, readOn: DaySchema })).min(1),
  /** Shown to readers. */
  note: z.string().optional(),
});

/** A file of an app that is never read, linked or used as evidence. */
export const ExcludedSourceSchema = obj({
  app: SlugSchema,
  file: FilePathSchema.refine((f) => !/[*?[\]{}]/.test(f), "no wildcard: name one file"),
  reason: z.string().trim().min(1),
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
export type LoginWay = z.infer<typeof LoginWaySchema>;
export type Source = z.infer<typeof SourceSchema>;
export type FieldList = z.infer<typeof FieldListSchema>;
export type LeftOut = z.infer<typeof LeftOutSchema>;
export type HistoryEvent = z.infer<typeof HistoryEventSchema>;
export type ExcludedSource = z.infer<typeof ExcludedSourceSchema>;
/** A file that an entry of data/manual.yaml names; `where` is the entry, e.g. "add[3]". */
export type ManualFile = { app: string; file: string; where: string };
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
  excluded: ExcludedSource[];
  manualFiles: ManualFile[];
};
