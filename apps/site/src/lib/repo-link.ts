import type { App, Evidence } from "@kreta-docs/schema";

/** How the pages of a commit are addressed on each code host. */
const AT_COMMIT: Record<string, { folder: string; file: string }> = {
  "github.com": { folder: "tree", file: "blob" },
  "codeberg.org": { folder: "src/commit", file: "src/commit" },
};

/** The repository at the version we read, or one file or line in it. */
export function repoLink(app: App, file?: string, line?: number): string {
  const { protocol, hostname } = new URL(app.url);
  if (protocol !== "https:") throw new Error(`${app.slug}: ${app.url} is not an https address`);
  const at = AT_COMMIT[hostname];
  if (!at) throw new Error(`${app.slug}: no address form is known for files on ${hostname}`);
  if (file === undefined) return `${app.url}/${at.folder}/${app.commit}`;
  const path = file.split("/").map(encodeURIComponent).join("/");
  if (line === undefined) return `${app.url}/${at.file}/${app.commit}/${path}`;
  // GitHub shows Markdown as a drawn page, which has no lines to go to.
  const plain = hostname === "github.com" && /\.md$/i.test(file) ? "?plain=1" : "";
  return `${app.url}/${at.file}/${app.commit}/${path}${plain}#L${line}`;
}

export const evidenceUrl = (app: App, e: Evidence): string => ("url" in e ? e.url : repoLink(app, e.file, e.line));
