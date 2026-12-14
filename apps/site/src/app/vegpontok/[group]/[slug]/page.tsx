import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EndpointPage } from "@/components/EndpointPage";
import { getData } from "@/lib/data";
import { endpointMetadata } from "@/lib/endpoint-metadata";

type Props = PageProps<"/vegpontok/[group]/[slug]">;

export const dynamicParams = false;

export function generateStaticParams() {
  return getData().endpoints.map(({ id }) => {
    const [group, slug] = id.split("/");
    return { group, slug };
  });
}

async function endpointOf({ params }: Props) {
  const { group, slug } = await params;
  return getData().endpoints.find(({ id }) => id === `${group}/${slug}`) ?? notFound();
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  return endpointMetadata(await endpointOf(props));
}

export default async function Page(props: Props) {
  return <EndpointPage endpoint={await endpointOf(props)} data={getData()} />;
}
