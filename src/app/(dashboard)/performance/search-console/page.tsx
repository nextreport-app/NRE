import { resolvePerformanceClient } from "@/lib/performance-client-route";
import { SearchConsoleDashboard } from "@/components/search-console-dashboard";
export default async function SearchConsolePage({
  searchParams,
}: {
  searchParams: Promise<Record<string,string|undefined>>;
}) {
  const client=await resolvePerformanceClient("/performance/search-console",await searchParams);
  return (
    <SearchConsoleDashboard
      key={client ?? "all"}
      initialClientId={client ?? ""}
    />
  );
}
