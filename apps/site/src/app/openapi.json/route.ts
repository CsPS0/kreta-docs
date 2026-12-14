import { toOpenApi } from "@kreta-docs/schema";
import { getData } from "@/lib/data";

export const dynamic = "force-static";

export const GET = () => Response.json(toOpenApi(getData()));
