import { cookies } from "next/headers";
import { isDataset, type DatasetId } from "./db";
import { clampAsOf, getData } from "./metrics";

export type SP = Promise<Record<string, string | string[] | undefined>>;

export async function pageCtx(searchParams: SP) {
  const sp = await searchParams;
  const ds: DatasetId = isDataset(sp.ds) ? sp.ds : "orig2025";
  const d = await getData(ds);
  const asOf = clampAsOf(d, typeof sp.asOf === "string" ? sp.asOf : undefined);
  return { ds, d, asOf, sp };
}

export async function currentActor() {
  const c = await cookies();
  return decodeURIComponent(c.get("actor")?.value ?? "T03 Meera Iyer");
}
