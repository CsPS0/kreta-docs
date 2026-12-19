import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { basename, join } from "node:path";
import { inflateRawSync } from "node:zlib";
import { buildRelease, checkVersion, readMe, zip } from "../src/release.ts";

/** Reads a zip's central directory: name, unix mode and the unpacked bytes. */
function unzip(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (view.getUint32(end, true) !== 0x06054b50) end--;
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const out: { name: string; mode: number; data: Uint8Array }[] = [];
  for (let i = 0; i < count; i++) {
    const method = view.getUint16(at + 10, true);
    const size = view.getUint32(at + 20, true);
    const nameLength = view.getUint16(at + 28, true);
    const extra = view.getUint16(at + 30, true);
    const comment = view.getUint16(at + 32, true);
    const mode = view.getUint32(at + 38, true) >>> 16;
    const local = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const raw = bytes.subarray(start, start + size);
    out.push({ name, mode: mode & 0o777, data: method === 8 ? new Uint8Array(inflateRawSync(raw)) : raw });
    at += 46 + nameLength + extra + comment;
  }
  return out;
}

describe("release build", () => {
  for (const bad of ["v0.1.0", "0.1.0-test", "0.1", "", "0.1.0 "])
    test(`version '${bad}' is refused`, () => {
      expect(() => checkVersion(bad)).toThrow("Érvénytelen verzió");
    });

  test("a zip keeps names, contents and the executable mode, on any computer", () => {
    const program = new Uint8Array([1, 2, 3, 4]);
    const text = new TextEncoder().encode("árvíztűrő ".repeat(50));
    const files = unzip(zip([
      { name: "kreta-docs-0.1.0/kreta-docs", data: program, mode: 0o755 },
      { name: "kreta-docs-0.1.0/data/é.yaml", data: text, mode: 0o644 },
    ]));
    expect(files.map((f) => [f.name, f.mode.toString(8)])).toEqual([
      ["kreta-docs-0.1.0/kreta-docs", "755"],
      ["kreta-docs-0.1.0/data/é.yaml", "644"],
    ]);
    expect(files[1]!.data).toEqual(text);
  });

  test("the read-me starts the program from its own folder on every system", () => {
    expect(readMe("0.1.0", "windows-x64")).toContain(".\\kreta-docs.exe gyakorlo");
    for (const target of ["linux-x64", "macos-arm64"]) expect(readMe("0.1.0", target)).toContain("./kreta-docs gyakorlo");
  });

  test("the host's download holds the program, the data, the licence and the read-me", async () => {
    const out = join(import.meta.dir, "..", "..", "..", "dist-test");
    const [file] = await buildRelease("0.0.0", { onlyHost: true, out });
    try {
      const names = unzip(readFileSync(file!)).map((f) => f.name);
      const top = "kreta-docs-0.0.0/";
      expect(names).toContain(`${top}${process.platform === "win32" ? "kreta-docs.exe" : "kreta-docs"}`);
      expect(names).toContain(`${top}LICENSE`);
      expect(names).toContain(`${top}OLVASSEL.txt`);
      const notices = new TextDecoder().decode(unzip(readFileSync(file!)).find((f) => f.name === `${top}HARMADIK-FELEK.txt`)!.data);
      for (const words of ["zod", "yaml", "Bun", "Permission is hereby granted", "Permission to use, copy, modify"]) expect(notices).toContain(words);
      expect(names.some((n) => n.startsWith(`${top}data/endpoints/`))).toBe(true);
      const sum = new Bun.CryptoHasher("sha256").update(readFileSync(file!)).digest("hex");
      expect(readFileSync(join(out, "SHA256SUMS.txt"), "utf8")).toBe(`${sum}  ${basename(file!)}\n`);
      const program = join(out, process.platform === "win32" ? "windows-x64" : process.platform === "darwin" ? "macos-arm64" : "linux-x64", process.platform === "win32" ? "kreta-docs.exe" : "kreta-docs");
      expect(Bun.spawnSync([program, "--verzio"]).stdout.toString().trim()).toBe("kreta-docs 0.0.0");
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
    expect(existsSync(out)).toBe(false);
  }, 120000);
});
