import type { Metadata } from "next";
import { AppPage } from "@/components/AppPage";
import { getData } from "@/lib/data";

type Props = PageProps<"/alkalmazasok/[slug]">;

export const dynamicParams = false;

export const generateStaticParams = () => getData().apps.map(({ slug }) => ({ slug }));

const appOf = async ({ params }: Props) => {
  const { slug } = await params;
  return getData().apps.find((app) => app.slug === slug)!;
};

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { name, summary } = await appOf(props);
  return { title: name, description: summary };
}

export default async function Page(props: Props) {
  return <AppPage ds={getData()} app={await appOf(props)} />;
}
