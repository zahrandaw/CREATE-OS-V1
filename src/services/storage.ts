import type {
  CreateOsSnapshot,
  Level,
  MemberState,
  Program,
  ProgramBranding,
  VibePreset,
} from '../types/os';
import { getDefaultSystemPrompts } from './prompts';

const SNAPSHOT_STORAGE_KEY = 'create_os_v5_snapshot';

export const VIBE_PRESET_STYLES: Record<
  Exclude<VibePreset, 'custom'>,
  Omit<
    ProgramBranding,
    'toneOfVoice' | 'levelMetaphor' | 'logoDataUrl' | 'tagline' | 'taglineEn'
  >
> = {
  create_8bit: {
    vibePreset: 'create_8bit',
    backgroundColor: '#000000',
    surfaceColor: '#0A0A0A',
    textColor: '#FFFFFF',
    mutedTextColor: '#888888',
    borderColor: '#1E1E1E',
    primaryAccent: '#FFFFFF',
    usePixelAccents: true,
    cornerRadius: '0px',
  },
  executive_editorial: {
    vibePreset: 'executive_editorial',
    backgroundColor: '#0C0E12',
    surfaceColor: '#131720',
    textColor: '#F3F1EC',
    mutedTextColor: '#8E96A4',
    borderColor: '#232A36',
    primaryAccent: '#C9A86A',
    usePixelAccents: false,
    cornerRadius: '2px',
  },
  warm_studio: {
    vibePreset: 'warm_studio',
    backgroundColor: '#12100E',
    surfaceColor: '#1A1714',
    textColor: '#F5F1EB',
    mutedTextColor: '#A39A8E',
    borderColor: '#2A2520',
    primaryAccent: '#D97745',
    usePixelAccents: false,
    cornerRadius: '2px',
  },
  playful_youth: {
    vibePreset: 'playful_youth',
    backgroundColor: '#0B1020',
    surfaceColor: '#131B33',
    textColor: '#FFFFFF',
    mutedTextColor: '#98A8CE',
    borderColor: '#243258',
    primaryAccent: '#38BDF8',
    usePixelAccents: false,
    cornerRadius: '4px',
  },
};

export function createSeedLevels(): Level[] {
  return [
    {
      id: 'lvl-l1',
      code: 'L1',
      titleAr: 'الأساسيات',
      titleEn: 'Foundations',
      order: 1,
      tokensRequired: 0,
      accentColor: '#3BAFD6',
      unlockPerkAr: 'دخول مجتمع المرحلة الأولى وبداية رحلة أنتج',
      unlockPerkEn: 'Enter the Level 1 cohort and ignite the CREATE journey',
    },
    {
      id: 'lvl-l2',
      code: 'L2',
      titleAr: 'المنظور',
      titleEn: 'Perspective',
      order: 2,
      tokensRequired: 1000,
      accentColor: '#2AC167',
      unlockPerkAr: 'فتح نقاشات دراسات الحالة وشارة المرحلة الثانية',
      unlockPerkEn: 'Unlock case-study discussions and the Level 2 badge',
    },
    {
      id: 'lvl-l3',
      code: 'L3',
      titleAr: 'الأدوات',
      titleEn: 'Toolkit',
      order: 3,
      tokensRequired: 2000,
      accentColor: '#E2832A',
      unlockPerkAr: 'فتح أدوات البحث والتحليل والعمل ضمن فرق',
      unlockPerkEn: 'Unlock research, analysis, and team-building tools',
    },
    {
      id: 'lvl-l4',
      code: 'L4',
      titleAr: 'المحاكاة',
      titleEn: 'Simulation',
      order: 4,
      tokensRequired: 3000,
      accentColor: '#9E9B95',
      unlockPerkAr: 'محاكاة قيادة وتوسيع شركة ناشئة حقيقية',
      unlockPerkEn: 'Simulate leading and scaling a real startup venture',
    },
    {
      id: 'lvl-l5',
      code: 'L5',
      titleAr: 'الإطلاق',
      titleEn: 'Launch',
      order: 5,
      tokensRequired: 4000,
      accentColor: '#E8B04A',
      unlockPerkAr: 'يوم الأفكار وعروض الشركات الناشئة أمام المختصين',
      unlockPerkEn: 'Idea Day and startup showcases before domain specialists',
    },
    {
      id: 'lvl-lc',
      code: 'LC',
      titleAr: 'المُنتِجون',
      titleEn: 'CREATORS',
      order: 6,
      tokensRequired: 5000,
      accentColor: '#FFFFFF',
      unlockPerkAr: 'التخرّج والانضمام الدائم إلى شبكة المُنتِجين',
      unlockPerkEn: 'Graduation and permanent membership in the CREATORS network',
    },
  ];
}

export function createSeedProgram(): Program {
  return {
    id: 'prog-create-default',
    name: 'برنامج أَنتِج',
    nameEn: 'The CREATE Program',
    thesis:
      'تحويل الفضول الفردي إلى قدرة حقيقية على بناء مشاريع وحلول ذات أثر واقعي.',
    targetAudience: 'الشباب الطموحون والرواد الساعون للانتقال من الاستهلاك إلى الإنتاج',
    tokenName: 'توكن أنتج',
    targetTotalHours: 60,
    intensityNotes: '٦ مراحل متدرجة من التأسيس والمنظور حتى المحاكاة والإطلاق (١٠٠٠ توكن لكل مرحلة)',
    flexibilityRule: 'all_required',
    branding: {
      ...VIBE_PRESET_STYLES.create_8bit,
      toneOfVoice:
        'ريادية، حادة الذكاء، واضحة، عملية، وداعمة دون مجاملة شكلية أو لغة مدرسية',
      levelMetaphor: 'مراحل بناء المُنتِج (L1–LC)',
      tagline: 'من الاستهلاك إلى الإنتاج الحقيقي',
      taglineEn: 'From passive consumption to real creation',
    },
    levels: createSeedLevels(),
    uploadedAssets: [],
    status: 'live',
    createdAt: new Date().toISOString(),
  };
}

export function createFreshMemberState(programId: string): MemberState {
  return {
    programId,
    hasStartedProgram: false,
    welcomeMessage: undefined,
    earnedTokens: 0,
    activeQuestId: undefined,
    learnerPaceProfile: {
      pace: 'steady',
      completedCount: 0,
      averageTurnsToPass: 0,
      adaptationNotes: 'بداية الرحلة — راقب إيقاع المتعلم من أول تفاعل وكيّف الأسلوب فوراً.',
    },
    questProgress: {},
  };
}

export function createDefaultSnapshot(): CreateOsSnapshot {
  const program = createSeedProgram();
  return {
    program,
    quests: [], // STRICTLY EMPTY — Zero hardcoded quests!
    memberState: createFreshMemberState(program.id),
    systemPrompts: getDefaultSystemPrompts(),
    orchestratorMessages: [],
    detectedGaps: [],
    language: 'ar', // Arabic-first default
  };
}

export interface StorageAdapter {
  loadSnapshot(): Promise<CreateOsSnapshot>;
  saveSnapshot(snapshot: CreateOsSnapshot): Promise<void>;
  resetAll(): Promise<CreateOsSnapshot>;
}

class LocalStorageAdapter implements StorageAdapter {
  async loadSnapshot(): Promise<CreateOsSnapshot> {
    try {
      const raw = localStorage.getItem(SNAPSHOT_STORAGE_KEY);
      if (!raw) {
        const seed = createDefaultSnapshot();
        localStorage.setItem(SNAPSHOT_STORAGE_KEY, JSON.stringify(seed));
        return seed;
      }
      const parsed = JSON.parse(raw) as Partial<CreateOsSnapshot>;
      const fallback = createDefaultSnapshot();
      const program = parsed.program ?? fallback.program;
      return {
        program,
        quests: Array.isArray(parsed.quests) ? parsed.quests : [],
        memberState: parsed.memberState ?? createFreshMemberState(program.id),
        systemPrompts: {
          masterPrompt:
            parsed.systemPrompts?.masterPrompt || fallback.systemPrompts.masterPrompt,
          orchestratorPrompt:
            parsed.systemPrompts?.orchestratorPrompt ||
            fallback.systemPrompts.orchestratorPrompt,
          tutorBasePrompt:
            parsed.systemPrompts?.tutorBasePrompt ||
            fallback.systemPrompts.tutorBasePrompt,
        },
        orchestratorMessages: Array.isArray(parsed.orchestratorMessages)
          ? parsed.orchestratorMessages
          : [],
        detectedGaps: Array.isArray(parsed.detectedGaps) ? parsed.detectedGaps : [],
        language: parsed.language === 'en' ? 'en' : 'ar',
      };
    } catch {
      return createDefaultSnapshot();
    }
  }

  async saveSnapshot(snapshot: CreateOsSnapshot): Promise<void> {
    try {
      localStorage.setItem(SNAPSHOT_STORAGE_KEY, JSON.stringify(snapshot));
    } catch (err) {
      console.error('CREATE OS storage save failed:', err);
    }
  }

  async resetAll(): Promise<CreateOsSnapshot> {
    const fresh = createDefaultSnapshot();
    await this.saveSnapshot(fresh);
    return fresh;
  }
}

export const storage: StorageAdapter = new LocalStorageAdapter();
