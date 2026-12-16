import { useMemo } from "react";
import { filePath, useVersionData } from "./VersionReview";
import { archivedAssetSource, assetInheritance } from "./assetInheritance";

export function useAssetInheritance(client, file, caseQuery = "") {
  const copied = file?.kind === "Plan" && file.copied_from && file.copied_version;
  const parent = copied && client.plans.find(p =>
    p.id === file.copied_from && p.version === file.copied_version);
  const saved = copied && !parent && client.plans.find(p =>
    p.id === file.id && p.version === file.version && p.copied_from === file.copied_from &&
    p.copied_version === file.copied_version);
  const url = saved ? filePath(client, saved) + "/lineage" + caseQuery : "";
  const {data, error} = useVersionData(url, file?.version);
  return useMemo(() => {
    const source = parent || (saved && archivedAssetSource(saved, data));
    return assetInheritance(file, source, Boolean(url && !data && !error));
  }, [file, parent, saved, data, error, url]);
}
