import { checkVersion } from "./release.ts";

/** What the repository looks like when a release is tagged. */
export type TagState = { version: string; branch: string; dirty: boolean; tags: string[] };

const parts = (v: string) => v.split(".").map(Number);
const newer = (a: string, b: string) => {
  const [x, y] = [parts(a), parts(b)];
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i]! > y[i]!;
  return false;
};

/** Why the version cannot be tagged now; empty when it can. */
export function tagProblems({ version, branch, dirty, tags }: TagState): string[] {
  const problems: string[] = [];
  try {
    checkVersion(version);
  } catch (err) {
    return [(err as Error).message];
  }
  if (branch !== "main") problems.push(`A kiadás a main ágról készül, most ez az ág van kint: ${branch}.`);
  if (dirty) problems.push("Van nem commitolt módosítás.");
  if (tags.includes(`v${version}`)) problems.push(`A v${version} címke már létezik.`);
  const last = tags.map((t) => t.slice(1)).filter((t) => /^\d+\.\d+\.\d+$/.test(t)).sort((a, b) => (newer(a, b) ? 1 : newer(b, a) ? -1 : 0)).at(-1);
  if (last && !newer(version, last) && !tags.includes(`v${version}`)) problems.push(`A verziónak nagyobbnak kell lennie az utolsónál (${last}).`);
  return problems;
}

function git(...args: string[]): string {
  const res = Bun.spawnSync(["git", ...args], { stdout: "pipe", stderr: "pipe" });
  if (res.exitCode !== 0) throw new Error(`git ${args[0]} hiba: ${res.stderr.toString().trim()}`);
  return res.stdout.toString().trim();
}

if (import.meta.main) {
  const version = process.argv[2] ?? "";
  try {
    const problems = tagProblems({
      version,
      branch: git("rev-parse", "--abbrev-ref", "HEAD"),
      dirty: git("status", "--porcelain") !== "",
      tags: git("tag", "--list", "v*").split("\n").filter(Boolean),
    });
    if (problems.length > 0) {
      console.error(problems.join("\n"));
      process.exit(1);
    }
    // only the local tag: pushing it starts the release workflow, so that stays a separate, deliberate step
    git("tag", "-a", `v${version}`, "-m", `kreta-docs v${version}`);
    console.log(`Elkészült a v${version} címke ezen a gépen. A kiadás a feltöltésével indul:\n  git push origin v${version}`);
  } catch (err) {
    console.error((err as Error).message);
    process.exit(1);
  }
}
