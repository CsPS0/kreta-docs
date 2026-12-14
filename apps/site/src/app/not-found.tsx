import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Nincs ilyen oldal" };

export default function NotFound() {
  return (
    <div className="wrap py-section">
      <h1 className="text-h1">Nincs ilyen oldal</h1>
      <p className="mt-4 max-w-[60ch]">Lehet, hogy a cím elgépelt, vagy az oldal már máshol van.</p>
      <p className="mt-3">
        <Link href="/" className="inline-flex min-h-touch items-center font-bold">Vissza a kezdőlapra</Link>
      </p>
    </div>
  );
}
