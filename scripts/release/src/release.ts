import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { deflateRawSync } from "node:zlib";

const root = join(import.meta.dir, "..", "..", "..");
const entry = join(root, "packages", "real", "src", "bin.ts");

type Target = { target: string; name: string; exe: string; host: boolean };
/** Notices of the code bundled into the program, which their licences ask to ship with every copy. */
function notices(): string {
  const licence = (name: string) => readFileSync(join(dirname(Bun.resolveSync(`${name}/package.json`, join(root, "packages", "schema"))), "LICENSE"), "utf8");
  return [
    "A program a kreta-docs saját kódja mellett az alábbi programokat tartalmazza.",
    "",
    "Bun (a futtatókörnyezet), MIT licenc; a beépített JavaScriptCore az LGPL-2 alá esik.",
    "A teljes licenc és a forrás: https://github.com/oven-sh/bun/blob/main/LICENSE.md",
    "",
    "--- zod ---",
    licence("zod"),
    "--- yaml ---",
    licence("yaml"),
  ].join("\n");
}

const TARGETS: Target[] = [
  { target: "bun-windows-x64", name: "windows-x64", exe: "kreta-docs.exe", host: process.platform === "win32" },
  { target: "bun-linux-x64", name: "linux-x64", exe: "kreta-docs", host: process.platform === "linux" },
  { target: "bun-darwin-arm64", name: "macos-arm64", exe: "kreta-docs", host: process.platform === "darwin" },
];

/** The version of a release, without the leading v: three numbers only, so a test tag never becomes a release. */
export function checkVersion(version: string): string {
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`Érvénytelen verzió: "${version}" (helyes példa: 0.1.0).`);
  return version;
}

export type ZipEntry = { name: string; data: Uint8Array; mode: number };

/** A zip with unix modes, so the program is executable after unpacking on Linux and macOS, wherever the zip was made. */
export function zip(entries: ZipEntry[]): Uint8Array {
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const { name, data, mode } of entries) {
    const nameBytes = new TextEncoder().encode(name);
    const packed = deflateRawSync(data);
    const crc = Bun.hash.crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // names are UTF-8
    local.writeUInt16LE(8, 8); // deflate
    local.writeUInt16LE(0x21, 12); // 1980-01-01, so the same input gives the same zip
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    const head = Buffer.alloc(46);
    head.writeUInt32LE(0x02014b50, 0);
    head.writeUInt16LE((3 << 8) | 20, 4); // made on unix, so the mode below counts
    head.writeUInt16LE(20, 6);
    head.writeUInt16LE(0x0800, 8);
    head.writeUInt16LE(8, 10);
    head.writeUInt16LE(0x21, 14);
    head.writeUInt32LE(crc, 16);
    head.writeUInt32LE(packed.length, 20);
    head.writeUInt32LE(data.length, 24);
    head.writeUInt16LE(nameBytes.length, 28);
    head.writeUInt32LE(((0o100000 | mode) << 16) >>> 0, 38);
    head.writeUInt32LE(offset, 42);
    parts.push(local, nameBytes, packed);
    central.push(head, nameBytes);
    offset += 30 + nameBytes.length + packed.length;
  }
  const size = central.reduce((n, b) => n + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(size, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, ...central, end]);
}

/** The read-me of a download; the program is started with its folder in front, as a terminal needs it. */
export function readMe(version: string, target: string): string {
  const exe = target === "windows-x64" ? ".\\kreta-docs.exe" : "./kreta-docs";
  return `kreta-docs ${version}

Nyiss egy parancssort ebben a mappában (dupla kattintással nem indul), és indítsd így:

  ${exe} gyakorlo      helyi gyakorlószerver kitalált adatokkal (http://127.0.0.1:4010)
  ${exe} valodi        a saját Kréta-fiókod, csak ezen a gépen
  ${exe} ellenorzes    a valódi válaszok összevetése a leírással

A data mappának a program mellett kell maradnia.
A program nincs aláírva fejlesztői tanúsítvánnyal, ezért az első indításnál a rendszer figyelmeztethet.
Leírás és forráskód: https://github.com/CsPS0/kreta-docs
`;
}

function run(command: string[]): void {
  const res = Bun.spawnSync(command, { stdout: "pipe", stderr: "pipe" });
  if (res.exitCode !== 0) throw new Error(`${command[0]} hiba (${res.exitCode}): ${res.stderr.toString().trim()}`);
}

/** Builds one zip per platform into `out` and returns their paths. The macOS program is built only on macOS, where it can be signed. */
export async function buildRelease(version: string, { onlyHost = false, out = join(root, "dist") } = {}): Promise<string[]> {
  checkVersion(version);
  const top = `kreta-docs-${version}`;
  const data = readdirSync(join(root, "data"), { recursive: true, encoding: "utf8" })
    .map((p) => p.replaceAll("\\", "/"))
    .filter((p) => statSync(join(root, "data", p)).isFile())
    .sort()
    .map((p) => ({ name: `${top}/data/${p}`, data: readFileSync(join(root, "data", p)), mode: 0o644 }));
  const made: string[] = [];
  for (const t of TARGETS) {
    if (onlyHost && !t.host) continue;
    if (t.name === "macos-arm64" && process.platform !== "darwin") {
      console.log("Kihagyva: macos-arm64 (csak macOS-en írható alá).");
      continue;
    }
    const work = join(out, t.name);
    mkdirSync(work, { recursive: true });
    const program = join(work, t.exe);
    run([process.execPath, "build", "--compile", `--target=${t.target}`, `--define=process.env.KRETA_DOCS_VERSION:${JSON.stringify(version)}`, entry, "--outfile", program]);
    // a macOS program built elsewhere carries a signature the Mac rejects; sign it here, then check it
    if (t.name === "macos-arm64") {
      run(["codesign", "--force", "--sign", "-", program]);
      run(["codesign", "--verify", "--strict", program]);
    }
    const file = join(out, `${top}-${t.name}.zip`);
    writeFileSync(
      file,
      zip([
        { name: `${top}/${t.exe}`, data: readFileSync(program), mode: 0o755 },
        { name: `${top}/LICENSE`, data: readFileSync(join(root, "LICENSE")), mode: 0o644 },
        { name: `${top}/OLVASSEL.txt`, data: new TextEncoder().encode(readMe(version, t.name)), mode: 0o644 },
        { name: `${top}/HARMADIK-FELEK.txt`, data: new TextEncoder().encode(notices()), mode: 0o644 },
        ...data,
      ]),
    );
    made.push(file);
  }
  // in the format sha256sum -c reads, so a download can be checked against the release page
  const sums = made.map((f) => `${new Bun.CryptoHasher("sha256").update(readFileSync(f)).digest("hex")}  ${basename(f)}\n`).join("");
  writeFileSync(join(out, "SHA256SUMS.txt"), sums);
  return made;
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  try {
    for (const file of await buildRelease(args.find((a) => !a.startsWith("--")) ?? "", { onlyHost: args.includes("--only-host") })) console.log(file);
  } catch (err) {
    console.error((err as Error).message);
    process.exit(1);
  }
}
