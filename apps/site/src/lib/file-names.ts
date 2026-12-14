/** The shortest name that tells each file apart from the others: "api.ts", or "a/api.ts" where there is also a "b/api.ts". */
export function shortNames(files: readonly string[]): Map<string, string> {
  const all = [...new Set(files)];
  const endOf = (file: string, parts: number) => file.split("/").slice(-parts).join("/");
  return new Map(all.map((file) => {
    let parts = 1;
    while (all.some((other) => other !== file && endOf(other, parts) === endOf(file, parts))) parts++;
    return [file, endOf(file, parts)];
  }));
}
