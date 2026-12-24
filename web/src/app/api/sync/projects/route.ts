import {handleSyncRequest} from "@/lib/portfolio-sync/sync-route";

export async function POST(request: Request) {
  return handleSyncRequest(request, "projects");
}
