import type { App } from "@kreta-docs/schema";
import Link from "next/link";
import { Fragment } from "react";

/** The names of apps after each other, each leading to its page. */
export const AppLinks = ({ apps }: { apps: readonly App[] }) =>
  apps.map(({ slug, name }, i) => (
    <Fragment key={slug}>
      {i > 0 && ", "}
      <Link href={`/alkalmazasok/${slug}`} prefetch={false}>{name}</Link>
    </Fragment>
  ));
