import { Fragment } from "react";
import { getData } from "@/lib/data";
import { repoLink } from "@/lib/repo-link";

/** An app of the data, a file in it, and the line. The link goes to the version the data was read from. */
export type CodeRef = readonly [app: string, file: string, line: number];

/** Where a statement comes from, right below it. */
export function CodeSource({ refs }: { refs: readonly CodeRef[] }) {
  const { apps } = getData();
  return (
    <p className="text-small text-soft">
      Forrás:{" "}
      {refs.map(([slug, file, line], i) => {
        const app = apps.find((a) => a.slug === slug);
        const place = `${app?.name ?? slug}, ${file.split("/").at(-1)} ${line}. sor`;
        return (
          <Fragment key={`${slug}/${file}/${line}`}>
            {i > 0 && "; "}
            {app
              ? <a href={repoLink(app, file, line)} rel="noreferrer" title={file} className="max-sm:inline-flex max-sm:min-h-touch max-sm:items-center">{place}</a>
              : place}
          </Fragment>
        );
      })}
    </p>
  );
}
