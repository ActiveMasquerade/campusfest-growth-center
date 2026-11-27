"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useState } from "react";

export function useDataset() {
  const sp = useSearchParams();
  const ds = sp.get("ds") === "plan2026" ? "plan2026" : "orig2025";
  return { ds, asOf: sp.get("asOf") ?? "" } as const;
}

export async function callMutate(dataset: string, op: string, args: unknown) {
  const r = await fetch("/api/mutate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ dataset, op, args }) });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error ?? "Request failed");
  return j.result;
}

/** Mutate then refresh server components so every analytic recomputes from the DB. */
export function useMutate() {
  const router = useRouter();
  const { ds } = useDataset();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = useCallback(async (op: string, args: unknown) => {
    setBusy(true); setError(null);
    try {
      const r = await callMutate(ds, op, args);
      router.refresh();
      window.dispatchEvent(new Event("gc:data-changed"));
      return r;
    } catch (e) {
      setError((e as Error).message);
      throw e;
    } finally { setBusy(false); }
  }, [ds, router]);
  return { run, busy, error, setError, ds };
}
