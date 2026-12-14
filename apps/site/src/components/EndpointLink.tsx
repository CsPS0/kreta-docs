import Link from "next/link";

/** An address in running text that leads to its page. `id` is the id of the endpoint in the data. */
export const EndpointLink = ({ id, path }: { id: string; path: string }) => (
  <Link href={`/vegpontok/${id}`} prefetch={false} className="font-mono">{path}</Link>
);
