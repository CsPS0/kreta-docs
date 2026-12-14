import { Fragment } from "react";
import type { CodeRef } from "@/lib/code-refs";
import { getData } from "@/lib/data";
import { repoLink } from "@/lib/repo-link";

/** Where a statement comes from, right below it. The links go to the version the data was read from. */
export function CodeSource({ refs }: { refs: readonly CodeRef[] }) {
  const { apps } = getData();
  return (
    <p className="text-small text-soft">
      Forrás:{" "}
      {refs.map(([slug, file, line], i) => {
        const app = apps.find((a) => a.slug === slug);
        if (!app) throw new Error(`a source names the app "${slug}", which is not in the data`);
        return (
          <Fragment key={`${slug}/${file}/${line}`}>
            {i > 0 && "; "}
            <a href={repoLink(app, file, line)} rel="noreferrer" title={file} className="max-sm:inline-flex max-sm:min-h-touch max-sm:items-center">
              {app.name}, {file.split("/").at(-1)} {line}. sor
            </a>
          </Fragment>
        );
      })}
    </p>
  );
}
