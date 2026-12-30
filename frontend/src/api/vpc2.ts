import type { Payload } from "../lib/vpc2/types";
import { api } from "./client";

export interface DataResponse {
  etag: string;
  payload: Payload | { loaded: false };
}

export async function getVpc2Data(
  signal?: AbortSignal,
): Promise<DataResponse> {
  const { data, headers } = await api.get<DataResponse["payload"]>(
    "/vpc2/data", { signal, timeout: 2 * 60 * 1000 },
  );
  return { etag: String(headers.etag ?? ""), payload: data };
}

export async function logExport(name: string, rows: number): Promise<void> {
  await api.post("/vpc2/exports", { name, rows });
}
