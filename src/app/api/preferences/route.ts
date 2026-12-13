import { getDatabase } from "@/lib/database";
import { SENSES, STYLE_KEYS, type PlanningStyle } from "@/lib/companion";
import { onboardingDefaults } from "@/lib/onboarding";
import { listMemoryItems, memorySettings } from "@/lib/agent/memory";
import {
  clearLearnedPreferences,
  forgetLearnedPreference,
  listLearnedPreferences,
  preferenceDefaults,
} from "@/lib/preferences";
import { journeyAccount, journeyFailure, journeyResponse, readJourneyJson } from "@/lib/journey-http";
import { isRecord, JourneyError } from "@/lib/journeys";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const account = await journeyAccount(request);
    const preferences = await listLearnedPreferences(account.id);
    const [memories,settings] = await Promise.all([listMemoryItems(account.id),memorySettings(account.id)]);
    const learned=preferenceDefaults(preferences), initial=onboardingDefaults(memories);
    const profile=settings.useMemory?await getDatabase().prepare("SELECT home_city,food_preferences,travel_style,sensory_preferences FROM profiles WHERE account_id=?").bind(account.id).first<{home_city:string;food_preferences:string;travel_style:PlanningStyle;sensory_preferences:string}>():null;
    const senses=profile?JSON.parse(profile.sensory_preferences):null;
    // First-run choices seed defaults; later, repeated or explicitly updated
    // preferences can replace them without making onboarding permanent.
    const defaults = {
      ...learned,
      paceLevel: learned.paceLevel ?? initial.paceLevel,
      planningStyle:profile&&STYLE_KEYS.includes(profile.travel_style)?profile.travel_style:learned.planningStyle??initial.planningStyle,
      ambientPreferences:Array.isArray(senses)?senses.filter(s=>SENSES.includes(s)):[...new Set([...initial.ambientPreferences,...(learned.ambientPreferences??[])])],
      homeCities: profile?.home_city?[profile.home_city]:learned.homeCities.length ? learned.homeCities : initial.homeCities ?? [],
      foodPreferences: profile?.food_preferences || (learned.foodPreferences ?? initial.foodPreferences),
      established: Boolean(profile) || learned.established || initial.established,
    };
    return journeyResponse({ preferences, defaults: settings.useMemory ? defaults : preferenceDefaults([]) });
  } catch (error) { return journeyFailure(error); }
}

export async function DELETE(request: Request) {
  try {
    const account = await journeyAccount(request, true);
    const value = await readJourneyJson(request, 1_000);
    if (!isRecord(value)) throw new JourneyError(400, "INVALID_PREFERENCE", "记忆记录无效。");
    if (value.all === true) {
      await clearLearnedPreferences(account.id);
      return journeyResponse({ cleared: true, preferences: [], defaults: preferenceDefaults([]) });
    }
    if (typeof value.id !== "string" || value.id.length > 64) {
      throw new JourneyError(400, "INVALID_PREFERENCE", "记忆记录无效。");
    }
    await forgetLearnedPreference(account.id, value.id);
    const preferences = await listLearnedPreferences(account.id);
    return journeyResponse({ forgotten: true, preferences, defaults: preferenceDefaults(preferences) });
  } catch (error) { return journeyFailure(error); }
}
