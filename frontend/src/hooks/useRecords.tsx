import { RecordsPanel } from "../components/vpc2/RecordsPanel";
import type { Records } from "../lib/vpc2/records";
import { useVpc2 } from "./useVpc2";

export function useRecords() {
  const { openPanel } = useVpc2();
  return (records: Records) => openPanel({
    title: records.title, width: 1240, body: <RecordsPanel {...records} />,
  });
}
