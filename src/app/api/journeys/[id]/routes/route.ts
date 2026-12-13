import { journeyAccount, journeyFailure, journeyResponse, readJourneyJson } from "@/lib/journey-http";
import { tripRoute } from "@/lib/route-service";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };
async function handle(request: Request, context: Context, apply: boolean) {
  try {
    const account = await journeyAccount(request, true);
    const { id } = await context.params;
    return journeyResponse(
      await tripRoute(account.id, id, await readJourneyJson(request, 16000), request.signal, apply),
    );
  } catch (error) {
    return journeyFailure(error);
  }
}
export function POST(request: Request, context: Context) {
  return handle(request, context, false);
}
export function PATCH(request: Request, context: Context) {
  return handle(request, context, true);
}
