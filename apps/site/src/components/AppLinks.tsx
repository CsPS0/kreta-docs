import type { App } from "@kreta-docs/schema";
import Link from "next/link";
import { Fragment } from "react";

/** The names of apps in running text, each leading to its page. */
export const AppLinks = ({ apps }: { apps: readonly App[] }) =>
  apps.map(({ slug, name }, i) => (
    <Fragment key={slug}>
      {i > 0 && ", "}
      <Link href={`/alkalmazasok/${slug}`} prefetch={false}>{name}</Link>
    </Fragment>
  ));

/** The same as a list of its own, with names that are easy to hit on a phone. */
export const AppLinkList = ({ apps }: { apps: readonly App[] }) => (
  <div className="mt-1 flex max-w-[68ch] flex-wrap gap-x-5">
    {apps.map(({ slug, name }) => (
      <Link key={slug} href={`/alkalmazasok/${slug}`} prefetch={false} className="inline-flex min-h-touch items-center sm:min-h-8">{name}</Link>
    ))}
  </div>
);
