import type { CommunityPulse } from '../types/os';

const COMMUNITY_STORAGE_KEY = 'create_os_v5_community_pulse';

function createDefaultCommunityPulse(): CommunityPulse {
  const now = Date.now();
  return {
    completedToday: 14,
    completedThisHour: 3,
    recentEvents: [
      {
        id: 'evt-1',
        messageAr: 'أتمّ عضو مهمة تأسيسية في المرحلة L1 قبل ١٢ دقيقة',
        messageEn: 'A member completed a foundational quest in L1 12m ago',
        timestamp: new Date(now - 12 * 60_000).toISOString(),
      },
      {
        id: 'evt-2',
        messageAr: 'انتقل عضو جديد إلى المرحلة L2 بعد إتمام النقاش التطبيقي',
        messageEn: 'A member unlocked Level L2 after completing an applied reflection',
        timestamp: new Date(now - 29 * 60_000).toISOString(),
      },
      {
        id: 'evt-3',
        messageAr: 'أُنجزت مهمة كتابية متعمقة ضمن مسار البرنامج قبل ٤٧ دقيقة',
        messageEn: 'A writing quest was completed in the active cohort 47m ago',
        timestamp: new Date(now - 47 * 60_000).toISOString(),
      },
    ],
  };
}

export function loadCommunityPulse(): CommunityPulse {
  try {
    const raw = localStorage.getItem(COMMUNITY_STORAGE_KEY);
    if (!raw) {
      const seed = createDefaultCommunityPulse();
      localStorage.setItem(COMMUNITY_STORAGE_KEY, JSON.stringify(seed));
      return seed;
    }
    const parsed = JSON.parse(raw) as CommunityPulse;
    if (
      typeof parsed.completedToday !== 'number' ||
      typeof parsed.completedThisHour !== 'number' ||
      !Array.isArray(parsed.recentEvents)
    ) {
      return createDefaultCommunityPulse();
    }
    return parsed;
  } catch {
    return createDefaultCommunityPulse();
  }
}

export function incrementCommunityPulse(questTitle: string, levelCode: string): CommunityPulse {
  const current = loadCommunityPulse();
  const next: CommunityPulse = {
    completedToday: current.completedToday + 1,
    completedThisHour: current.completedThisHour + 1,
    recentEvents: [
      {
        id: `evt-${Date.now()}`,
        messageAr: `أنجزتَ للتو مهمة «${questTitle}» (${levelCode})`,
        messageEn: `Completed quest "${questTitle}" (${levelCode}) just now`,
        timestamp: new Date().toISOString(),
      },
      ...current.recentEvents.slice(0, 7),
    ],
  };

  try {
    localStorage.setItem(COMMUNITY_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota issues gracefully
  }
  return next;
}
