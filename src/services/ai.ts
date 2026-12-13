import { GoogleGenAI, Type } from '@google/genai';
import type { Schema } from '@google/genai';
import type {
  Language,
  Level,
  MemberState,
  OrchestratorMessage,
  OrchestratorMutation,
  OrchestratorResponse,
  OutcomeAxis,
  PaceSignal,
  PlacementAxis,
  Program,
  ProgramBranding,
  Quest,
  QuestModality,
  QuestProgress,
  StagedFileUpload,
  SystemPromptConfig,
  TutorResponse,
  VibePreset,
} from '../types/os';
import { hydrateTutorInstruction } from './prompts';
import { VIBE_PRESET_STYLES } from './storage';

const PRIMARY_GEMINI_MODEL =
  import.meta.env.VITE_GEMINI_MODEL || 'gemini-3.6-flash';

const GEMINI_FALLBACK_CHAIN = Array.from(
  new Set([
    PRIMARY_GEMINI_MODEL,
    'gemini-3.6-flash',
    'gemini-3.8-flash',
    'gemini-3.1-flash-lite',
    'gemini-flash-lite-latest',
  ])
);

export class GeminiCallError extends Error {
  code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.name = 'GeminiCallError';
    this.code = code;
  }
}

type TurnPart =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } };

interface ContentTurn {
  role: 'user' | 'model';
  parts: TurnPart[];
}

/**
 * Ensures Gemini 3.x multi-turn contents strictly start with 'user' and alternate 'user' <-> 'model'.
 */
function normalizeAlternatingTurns(
  turns: ContentTurn[],
  syntheticLeadText = '[بدء الجلسة]'
): ContentTurn[] {
  const cleaned = turns.filter((t) => t.parts.length > 0);
  if (cleaned.length === 0) {
    return [{ role: 'user', parts: [{ text: syntheticLeadText }] }];
  }

  const normalized: ContentTurn[] = [];
  if (cleaned[0].role === 'model') {
    normalized.push({ role: 'user', parts: [{ text: syntheticLeadText }] });
  }

  for (const turn of cleaned) {
    const prev = normalized[normalized.length - 1];
    if (prev && prev.role === turn.role) {
      prev.parts = [...prev.parts, ...turn.parts];
    } else {
      normalized.push({ role: turn.role, parts: [...turn.parts] });
    }
  }

  return normalized;
}

const ORCHESTRATOR_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    reply: {
      type: Type.STRING,
      description: 'Natural conversational reply to the Program Designer.',
    },
    detectedGaps: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'Concise list of active pedagogical, branding, or token-math gaps.',
    },
    mutations: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          action: {
            type: Type.STRING,
            description:
              'One of: create_or_update_program | update_branding | set_levels | upsert_quest | delete_quest | publish_program',
          },
          payloadJson: {
            type: Type.STRING,
            description: 'Valid JSON string matching the exact payload contract for action.',
          },
        },
        required: ['action', 'payloadJson'],
      },
    },
  },
  required: ['reply', 'detectedGaps', 'mutations'],
};

const TUTOR_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    reply: {
      type: Type.STRING,
      description: 'Natural, warm, sharp Tutor reply to the learner.',
    },
    decision: {
      type: Type.STRING,
      enum: ['continue_tutoring', 'passed'],
    },
    criteriaMet: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    criteriaToExplore: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    paceSignal: {
      type: Type.STRING,
      enum: ['blazing', 'steady', 'needs_guidance'],
    },
    adaptationNote: {
      type: Type.STRING,
      description:
        '1 short internal sentence describing how the Tutor should pace future replies for this learner.',
    },
  },
  required: [
    'reply',
    'decision',
    'criteriaMet',
    'criteriaToExplore',
    'paceSignal',
    'adaptationNote',
  ],
};

function getClientApiKey(): string {
  const fromProcess =
    typeof process !== 'undefined' && process?.env?.API_KEY ? process.env.API_KEY : '';
  const fromVite = import.meta.env.VITE_GEMINI_API_KEY || '';
  return (fromProcess || fromVite || '').trim();
}

async function runGeminiGenerateContent(params: {
  contents: ContentTurn[];
  systemInstruction: string;
  responseSchema: Schema;
}): Promise<string> {
  const { contents, systemInstruction, responseSchema } = params;
  // Note: Gemini 3.x deprecates temperature/top_p/top_k sampling params in favor of native medium thinking
  const config = {
    systemInstruction,
    responseMimeType: 'application/json',
    responseSchema,
  };

  const clientKey = getClientApiKey();
  if (clientKey) {
    const ai = new GoogleGenAI({ apiKey: clientKey });
    let lastError: unknown = null;
    for (const candidateModel of GEMINI_FALLBACK_CHAIN) {
      try {
        const response = await ai.models.generateContent({
          model: candidateModel,
          contents:
            contents as Parameters<
              typeof ai.models.generateContent
            >[0]['contents'],
          config,
        });
        return response.text ?? '';
      } catch (err) {
        lastError = err;
        const msg = err instanceof Error ? err.message.toLowerCase() : '';
        const isModelUnavailable =
          msg.includes('not found') ||
          msg.includes('not supported') ||
          msg.includes('deprecated') ||
          msg.includes('retired') ||
          msg.includes('404');
        if (!isModelUnavailable) {
          throw err;
        }
      }
    }
    throw lastError instanceof Error
      ? lastError
      : new GeminiCallError('No compatible Gemini 3.x Flash model responded.');
  }

  // 1. Primary: HTTP POST /api/gemini (works in standard browsers and Editor Preview tunnels)
  const payloadObj = {
    model: PRIMARY_GEMINI_MODEL,
    contents,
    config,
  };
  const jsonPayload = JSON.stringify(payloadObj);

  const res = await fetch('/api/gemini', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: jsonPayload,
  });

  // 2. Fallback if an embedded viewer proxy blocks POST with 403
  if (res.status === 403) {
    if (jsonPayload.length <= 12_000) {
      const utf8Bytes = new TextEncoder().encode(jsonPayload);
      let binary = '';
      for (const b of utf8Bytes) {
        binary += String.fromCharCode(b);
      }
      const b64 = encodeURIComponent(btoa(binary));
      const getRes = await fetch(`/api/gemini/invoke?q=${b64}`, {
        method: 'GET',
      });
      if (getRes.ok) {
        const getData = (await getRes.json()) as { text?: string };
        return getData.text ?? '';
      }
    }
    if (import.meta.hot) {
      return callViaViteHotChannel(payloadObj);
    }
  }

  if (!res.ok) {
    let errMsg = `HTTP ${res.status}`;
    let errCode: string | undefined;
    try {
      const errJson = (await res.json()) as { error?: string; code?: string };
      if (errJson.error) errMsg = errJson.error;
      if (errJson.code) errCode = errJson.code;
    } catch {
      // Ignore JSON parse fallback
    }
    throw new GeminiCallError(errMsg, errCode);
  }

  const data = (await res.json()) as { text?: string };
  return data.text ?? '';
}

function callViaViteHotChannel(payload: {
  model: string;
  contents: ContentTurn[];
  config: Record<string, unknown>;
}): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const hot = import.meta.hot;
    if (!hot) {
      reject(new GeminiCallError('HTTP 403'));
      return;
    }

    const requestId = `req-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const timer = window.setTimeout(() => {
      hot.off('create-os:gemini-res', handler);
      reject(new GeminiCallError('Gemini request timed out'));
    }, 60_000);

    const handler = (msg: {
      requestId?: string;
      ok?: boolean;
      text?: string;
      error?: string;
      code?: string;
    }) => {
      if (msg?.requestId !== requestId) return;
      window.clearTimeout(timer);
      hot.off('create-os:gemini-res', handler);
      if (msg.ok) {
        resolve(msg.text ?? '');
      } else {
        reject(new GeminiCallError(msg.error || 'Gemini request failed', msg.code));
      }
    };

    hot.on('create-os:gemini-res', handler);
    hot.send('create-os:gemini-req', {
      requestId,
      ...payload,
    });
  });
}

function safeParseJson<T>(rawText: string): T {
  const trimmed = rawText.trim();
  const stripped = trimmed
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  return JSON.parse(stripped) as T;
}

function buildLiveProgramStateSection(program: Program, quests: Quest[]): string {
  const sortedLevels = [...program.levels].sort((a, b) => a.order - b.order);
  const levelAudit = sortedLevels.map((lvl, idx) => {
    const levelQuests = quests.filter((q) => q.levelId === lvl.id);
    const totalTokensInLevel = levelQuests.reduce((acc, q) => acc + q.tokenReward, 0);
    const totalMinutesInLevel = levelQuests.reduce((acc, q) => acc + q.estimatedMinutes, 0);
    const nextLevel = sortedLevels[idx + 1];
    const incrementalNeededForNext = nextLevel
      ? Math.max(0, nextLevel.tokensRequired - lvl.tokensRequired)
      : 0;
    return {
      levelId: lvl.id,
      code: lvl.code,
      titleAr: lvl.titleAr,
      titleEn: lvl.titleEn,
      tokensRequiredToEnter: lvl.tokensRequired,
      questCount: levelQuests.length,
      totalQuestTokensOffered: totalTokensInLevel,
      tokensNeededToReachNextLevel: incrementalNeededForNext,
      estimatedHours: Number((totalMinutesInLevel / 60).toFixed(2)),
    };
  });

  const totalEstimatedHours = Number(
    (quests.reduce((acc, q) => acc + q.estimatedMinutes, 0) / 60).toFixed(2)
  );

  const sanitizedState = {
    program: {
      id: program.id,
      name: program.name,
      nameEn: program.nameEn,
      thesis: program.thesis,
      targetAudience: program.targetAudience,
      tokenName: program.tokenName,
      targetTotalHours: program.targetTotalHours,
      currentEstimatedHours: totalEstimatedHours,
      intensityNotes: program.intensityNotes,
      flexibilityRule: program.flexibilityRule,
      status: program.status,
      branding: {
        ...program.branding,
        logoDataUrl: program.branding.logoDataUrl ? '[LOGO_ACTIVE]' : undefined,
      },
      levels: sortedLevels,
      uploadedAssets: program.uploadedAssets.map((a) => ({
        id: a.id,
        name: a.name,
        mimeType: a.mimeType,
        kind: a.kind,
        summary: a.summary,
        textExcerpt: a.textContent ? a.textContent.slice(0, 8000) : undefined,
      })),
    },
    levelAudit,
    quests: quests.map((q) => {
      const level = program.levels.find((l) => l.id === q.levelId);
      return {
        ...q,
        levelCode: level?.code ?? 'L1',
      };
    }),
  };

  const mutationContract = `=== EXACT MUTATION CONTRACT (for mutations[].action & mutations[].payloadJson) ===
Each item in "mutations" MUST have "action" and "payloadJson" (a valid JSON-encoded string):
1. action: "create_or_update_program"
   payloadJson: { "createNew": boolean, "name": string, "nameEn"?: string, "thesis"?: string, "targetAudience"?: string, "tokenName"?: string, "targetTotalHours"?: number, "intensityNotes"?: string, "flexibilityRule"?: "all_required"|"surplus_tokens" }
2. action: "update_branding"
   payloadJson: { "vibePreset"?: "create_8bit"|"executive_editorial"|"warm_studio"|"playful_youth"|"custom", "backgroundColor"?: string, "surfaceColor"?: string, "textColor"?: string, "mutedTextColor"?: string, "borderColor"?: string, "primaryAccent"?: string, "usePixelAccents"?: boolean, "cornerRadius"?: "0px"|"2px"|"4px", "toneOfVoice"?: string, "levelMetaphor"?: string, "tagline"?: string, "useUploadedLogoAssetId"?: string }
3. action: "set_levels"
   payloadJson: { "levels": [{ "code": string, "titleAr": string, "titleEn": string, "order": number, "tokensRequired": number, "accentColor": string, "unlockPerkAr"?: string, "unlockPerkEn"?: string }] }
4. action: "upsert_quest"
   payloadJson: { "id"?: string, "levelCode": string, "title": string, "goal": string, "modality": "independent"|"writing"|"in-person", "placement": "what_why"|"how"|"apply", "outcomeFocus": ("knowledge"|"skills"|"values")[], "estimatedMinutes": number, "tokenReward": number, "resources"?: [{ "label": string, "url": string }], "inPersonPasscode"?: string, "brief": string, "guidingQuestions": string[], "passCriteria": string[], "tutorInstructions": string, "status": "draft"|"published" }
   (Default quest "status" to "published" unless the designer explicitly asks for a draft, so quests are immediately testable in Member View.)
5. action: "delete_quest"
   payloadJson: { "questId": string }
6. action: "publish_program"
   payloadJson: { "publishAllDraftQuests": boolean }`;

  return `=== LIVE_PROGRAM_STATE_JSON ===\n${JSON.stringify(sanitizedState, null, 2)}\n\n${mutationContract}`;
}

export async function callOrchestratorTurn(params: {
  userMessage: string;
  stagedFiles: StagedFileUpload[];
  history: OrchestratorMessage[];
  program: Program;
  quests: Quest[];
  systemPrompts: SystemPromptConfig;
}): Promise<OrchestratorResponse> {
  const { userMessage, stagedFiles, history, program, quests, systemPrompts } = params;

  // Exact 3-layer concatenation: [MASTER] + "\n\n" + [ORCHESTRATOR] + "\n\n" + [LIVE_PROGRAM_STATE_JSON]
  const systemInstruction = [
    systemPrompts.masterPrompt.trim(),
    systemPrompts.orchestratorPrompt.trim(),
    buildLiveProgramStateSection(program, quests),
  ].join('\n\n');

  const recentHistory: ContentTurn[] = history.slice(-14).map((msg) => ({
    role: msg.role === 'designer' ? 'user' : 'model',
    parts: [{ text: msg.content }],
  }));

  const currentParts: TurnPart[] = [];

  for (const file of stagedFiles) {
    if (
      file.base64Data &&
      (file.mimeType === 'application/pdf' ||
        file.mimeType === 'image/png' ||
        file.mimeType === 'image/jpeg' ||
        file.mimeType === 'image/webp')
    ) {
      currentParts.push({
        inlineData: {
          mimeType: file.mimeType,
          data: file.base64Data,
        },
      });
      currentParts.push({
        text: `[مرفق جديد مرفوع — Asset ID: "${file.id}", الاسم: "${file.name}", النوع: "${file.kind}", MIME: "${file.mimeType}"]`,
      });
    } else if (file.textContent) {
      currentParts.push({
        text: `[مرفق نصي مرفوع — Asset ID: "${file.id}", الاسم: "${file.name}", النوع: "${file.kind}"]\n---\n${file.textContent.slice(0, 25000)}\n---`,
      });
    }
  }

  const promptText =
    userMessage.trim() ||
    (stagedFiles.length > 0
      ? 'لقد رفعتُ هذه الملفات/الأصول للبرنامج. استوعب محتواها ووظّفها مباشرة في البرنامج.'
      : 'مرحبا');
  currentParts.push({ text: promptText });

  const contents = normalizeAlternatingTurns(
    [...recentHistory, { role: 'user', parts: currentParts }],
    '[بدء جلسة تصميم البرنامج]'
  );

  const rawJson = await runGeminiGenerateContent({
    contents,
    systemInstruction,
    responseSchema: ORCHESTRATOR_RESPONSE_SCHEMA,
  });

  const parsed = safeParseJson<OrchestratorResponse>(rawJson);
  return {
    reply: parsed.reply || '',
    detectedGaps: Array.isArray(parsed.detectedGaps) ? parsed.detectedGaps : [],
    mutations: Array.isArray(parsed.mutations) ? parsed.mutations : [],
  };
}

function relativeLuminance(hex: string): number {
  const clean = hex.replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return 0;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const toLinear = (c: number) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function normalizeBrandingContrast(branding: ProgramBranding): ProgramBranding {
  const bgLum = relativeLuminance(branding.backgroundColor);
  const textLum = relativeLuminance(branding.textColor);
  const contrastRatio =
    (Math.max(bgLum, textLum) + 0.05) / (Math.min(bgLum, textLum) + 0.05);

  if (contrastRatio >= 3.5) {
    return branding;
  }

  // Automatic readable contrast recovery when switching between dark and light ivory skins
  if (bgLum > 0.5) {
    return {
      ...branding,
      textColor: '#14161A',
      mutedTextColor: '#5B616E',
      surfaceColor:
        relativeLuminance(branding.surfaceColor) < 0.3 ? '#EFECE6' : branding.surfaceColor,
      borderColor:
        relativeLuminance(branding.borderColor) < 0.3 ? '#D6D1C7' : branding.borderColor,
      primaryAccent:
        relativeLuminance(branding.primaryAccent) > 0.7 ? '#1F2937' : branding.primaryAccent,
    };
  }

  return {
    ...branding,
    textColor: '#F5F5F4',
    mutedTextColor: '#9CA3AF',
  };
}

export function applyOrchestratorMutations(params: {
  program: Program;
  quests: Quest[];
  mutations: OrchestratorMutation[];
  newlyUploadedFiles: StagedFileUpload[];
  lang: Language;
}): {
  nextProgram: Program;
  nextQuests: Quest[];
  summaries: string[];
  didCreateNewProgram: boolean;
} {
  let nextProgram: Program = {
    ...params.program,
    branding: { ...params.program.branding },
    levels: [...params.program.levels],
    uploadedAssets: [...params.program.uploadedAssets],
  };
  let nextQuests: Quest[] = [...params.quests];
  const summaries: string[] = [];
  let didCreateNewProgram = false;

  // Register newly uploaded assets into program.uploadedAssets first
  for (const uploaded of params.newlyUploadedFiles) {
    const alreadyExists = nextProgram.uploadedAssets.some((a) => a.id === uploaded.id);
    if (!alreadyExists) {
      nextProgram.uploadedAssets.push({
        id: uploaded.id,
        name: uploaded.name,
        mimeType: uploaded.mimeType,
        kind: uploaded.kind,
        summary:
          uploaded.kind === 'logo'
            ? `Uploaded logo (${uploaded.name})`
            : `Uploaded curriculum document (${uploaded.name})`,
        dataUrl: uploaded.dataUrl,
        textContent: uploaded.textContent,
      });
    }
    // If the designer uploaded a logo image, apply it immediately to branding.logoDataUrl
    if (uploaded.kind === 'logo' && uploaded.dataUrl) {
      nextProgram.branding = {
        ...nextProgram.branding,
        logoDataUrl: uploaded.dataUrl,
      };
    }
  }

  for (const mutation of params.mutations) {
    if (!mutation?.action || !mutation?.payloadJson) continue;
    let payload: Record<string, unknown>;
    try {
      payload = JSON.parse(mutation.payloadJson) as Record<string, unknown>;
    } catch {
      continue;
    }

    switch (mutation.action) {
      case 'create_or_update_program': {
        const createNew = Boolean(payload.createNew);
        if (createNew) {
          didCreateNewProgram = true;
          nextQuests = [];
          nextProgram.id = `prog-${Date.now()}`;
          nextProgram.createdAt = new Date().toISOString();
        }
        if (typeof payload.name === 'string' && payload.name.trim()) {
          nextProgram.name = payload.name.trim();
        }
        if (typeof payload.nameEn === 'string') {
          nextProgram.nameEn = payload.nameEn.trim() || undefined;
        }
        if (typeof payload.thesis === 'string') {
          nextProgram.thesis = payload.thesis.trim();
        }
        if (typeof payload.targetAudience === 'string') {
          nextProgram.targetAudience = payload.targetAudience.trim();
        }
        if (typeof payload.tokenName === 'string' && payload.tokenName.trim()) {
          nextProgram.tokenName = payload.tokenName.trim();
        }
        if (typeof payload.targetTotalHours === 'number' && payload.targetTotalHours > 0) {
          nextProgram.targetTotalHours = payload.targetTotalHours;
        }
        if (typeof payload.intensityNotes === 'string') {
          nextProgram.intensityNotes = payload.intensityNotes.trim();
        }
        if (
          payload.flexibilityRule === 'all_required' ||
          payload.flexibilityRule === 'surplus_tokens'
        ) {
          nextProgram.flexibilityRule = payload.flexibilityRule;
        }
        summaries.push(
          params.lang === 'ar'
            ? `تحديث هوية البرنامج: ${nextProgram.name}`
            : `Program updated: ${nextProgram.nameEn || nextProgram.name}`
        );
        break;
      }

      case 'update_branding': {
        const rawPreset = payload.vibePreset as VibePreset | undefined;
        let baseBranding: ProgramBranding = { ...nextProgram.branding };

        if (
          rawPreset &&
          (rawPreset === 'create_8bit' ||
            rawPreset === 'executive_editorial' ||
            rawPreset === 'warm_studio' ||
            rawPreset === 'playful_youth')
        ) {
          baseBranding = {
            ...baseBranding,
            ...VIBE_PRESET_STYLES[rawPreset],
          };
        } else if (rawPreset === 'custom') {
          baseBranding.vibePreset = 'custom';
        }

        const stringFields: Array<
          | 'backgroundColor'
          | 'surfaceColor'
          | 'textColor'
          | 'mutedTextColor'
          | 'borderColor'
          | 'primaryAccent'
          | 'toneOfVoice'
          | 'levelMetaphor'
          | 'tagline'
        > = [
          'backgroundColor',
          'surfaceColor',
          'textColor',
          'mutedTextColor',
          'borderColor',
          'primaryAccent',
          'toneOfVoice',
          'levelMetaphor',
          'tagline',
        ];

        for (const key of stringFields) {
          const val = payload[key];
          if (typeof val === 'string' && val.trim()) {
            baseBranding[key] = val.trim();
            if (key === 'tagline') {
              baseBranding.taglineEn =
                typeof payload.taglineEn === 'string' && payload.taglineEn.trim()
                  ? payload.taglineEn.trim()
                  : undefined;
            }
          }
        }

        if (typeof payload.usePixelAccents === 'boolean') {
          baseBranding.usePixelAccents = payload.usePixelAccents;
        }
        if (
          payload.cornerRadius === '0px' ||
          payload.cornerRadius === '2px' ||
          payload.cornerRadius === '4px'
        ) {
          baseBranding.cornerRadius = payload.cornerRadius;
        }

        if (
          typeof payload.useUploadedLogoAssetId === 'string' &&
          payload.useUploadedLogoAssetId.trim()
        ) {
          const requestedId = payload.useUploadedLogoAssetId.trim();
          const logoAsset =
            nextProgram.uploadedAssets.find(
              (a) => a.id === requestedId && a.dataUrl
            ) ??
            [...nextProgram.uploadedAssets]
              .reverse()
              .find((a) => a.kind === 'logo' && a.dataUrl);
          if (logoAsset?.dataUrl) {
            baseBranding.logoDataUrl = logoAsset.dataUrl;
          }
        }

        nextProgram.branding = normalizeBrandingContrast(baseBranding);
        summaries.push(
          params.lang === 'ar'
            ? `تحديث البيئة البصرية (${nextProgram.branding.vibePreset})`
            : `Branding skin updated (${nextProgram.branding.vibePreset})`
        );
        break;
      }

      case 'set_levels': {
        if (Array.isArray(payload.levels) && payload.levels.length > 0) {
          const incoming = payload.levels as Array<Record<string, unknown>>;
          const rebuiltLevels: Level[] = incoming.map((lvl, index) => {
            const code =
              typeof lvl.code === 'string' && lvl.code.trim()
                ? lvl.code.trim()
                : `L${index + 1}`;
            const existing = nextProgram.levels.find(
              (old) => old.code.toLowerCase() === code.toLowerCase()
            );
            return {
              id: existing?.id ?? `lvl-${code.toLowerCase()}-${Date.now()}-${index}`,
              code,
              titleAr:
                typeof lvl.titleAr === 'string' && lvl.titleAr.trim()
                  ? lvl.titleAr.trim()
                  : code,
              titleEn:
                typeof lvl.titleEn === 'string' && lvl.titleEn.trim()
                  ? lvl.titleEn.trim()
                  : code,
              order: typeof lvl.order === 'number' ? lvl.order : index + 1,
              tokensRequired:
                typeof lvl.tokensRequired === 'number'
                  ? Math.max(0, lvl.tokensRequired)
                  : index * 1000,
              accentColor:
                typeof lvl.accentColor === 'string' && lvl.accentColor.trim()
                  ? lvl.accentColor.trim()
                  : existing?.accentColor ?? '#FFFFFF',
              unlockPerkAr:
                typeof lvl.unlockPerkAr === 'string'
                  ? lvl.unlockPerkAr.trim()
                  : existing?.unlockPerkAr,
              unlockPerkEn:
                typeof lvl.unlockPerkEn === 'string'
                  ? lvl.unlockPerkEn.trim()
                  : existing?.unlockPerkEn,
            };
          });
          nextProgram.levels = rebuiltLevels.sort((a, b) => a.order - b.order);
          summaries.push(
            params.lang === 'ar'
              ? `هيكلة المراحل (${nextProgram.levels.length} مراحل)`
              : `Configured ${nextProgram.levels.length} levels`
          );
        }
        break;
      }

      case 'upsert_quest': {
        const levelCodeRaw =
          typeof payload.levelCode === 'string' ? payload.levelCode.trim() : 'L1';
        const targetLevel =
          nextProgram.levels.find(
            (l) => l.code.toLowerCase() === levelCodeRaw.toLowerCase()
          ) ?? nextProgram.levels[0];

        if (!targetLevel) break;

        const incomingId = typeof payload.id === 'string' ? payload.id.trim() : '';
        const incomingTitle =
          typeof payload.title === 'string' ? payload.title.trim() : 'مهمة جديدة';

        const existingIndex = nextQuests.findIndex(
          (q) =>
            (incomingId && q.id === incomingId) ||
            (q.levelId === targetLevel.id &&
              q.title.toLowerCase() === incomingTitle.toLowerCase())
        );

        const validModality: QuestModality =
          payload.modality === 'writing' ||
          payload.modality === 'in-person' ||
          payload.modality === 'independent'
            ? payload.modality
            : 'independent';

        const validPlacement: PlacementAxis =
          payload.placement === 'how' ||
          payload.placement === 'apply' ||
          payload.placement === 'what_why'
            ? payload.placement
            : 'what_why';

        const rawOutcomes = Array.isArray(payload.outcomeFocus)
          ? payload.outcomeFocus
          : ['knowledge'];
        const validOutcomes = rawOutcomes.filter(
          (o): o is OutcomeAxis =>
            o === 'knowledge' || o === 'skills' || o === 'values'
        );

        const rawResources = Array.isArray(payload.resources) ? payload.resources : [];
        const cleanResources = rawResources
          .map((r) => {
            const rec = r as Record<string, unknown>;
            return {
              label: typeof rec.label === 'string' ? rec.label.trim() : '',
              url: typeof rec.url === 'string' ? rec.url.trim() : '',
            };
          })
          .filter((r) => r.label && r.url);

        const toStringArray = (val: unknown): string[] =>
          Array.isArray(val)
            ? val
                .filter((item): item is string => typeof item === 'string')
                .map((s) => s.trim())
                .filter(Boolean)
            : [];

        const levelQuestsCount = nextQuests.filter(
          (q) => q.levelId === targetLevel.id
        ).length;

        const questStatus: 'draft' | 'published' =
          payload.status === 'draft' ? 'draft' : 'published';

        const upsertedQuest: Quest = {
          id:
            existingIndex >= 0
              ? nextQuests[existingIndex].id
              : incomingId || `quest-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          programId: nextProgram.id,
          levelId: targetLevel.id,
          order:
            existingIndex >= 0
              ? nextQuests[existingIndex].order
              : levelQuestsCount + 1,
          title: incomingTitle,
          goal: typeof payload.goal === 'string' ? payload.goal.trim() : incomingTitle,
          modality: validModality,
          placement: validPlacement,
          outcomeFocus: validOutcomes.length > 0 ? validOutcomes : ['knowledge'],
          estimatedMinutes:
            typeof payload.estimatedMinutes === 'number' && payload.estimatedMinutes > 0
              ? Math.round(payload.estimatedMinutes)
              : 30,
          tokenReward:
            typeof payload.tokenReward === 'number' && payload.tokenReward >= 0
              ? Math.round(payload.tokenReward)
              : 250,
          resources: cleanResources,
          inPersonPasscode:
            typeof payload.inPersonPasscode === 'string' &&
            payload.inPersonPasscode.trim()
              ? payload.inPersonPasscode.trim()
              : undefined,
          brief: typeof payload.brief === 'string' ? payload.brief.trim() : '',
          guidingQuestions: toStringArray(payload.guidingQuestions),
          passCriteria: toStringArray(payload.passCriteria),
          tutorInstructions:
            typeof payload.tutorInstructions === 'string'
              ? payload.tutorInstructions.trim()
              : nextProgram.branding.toneOfVoice,
          status: questStatus,
          createdAt:
            existingIndex >= 0
              ? nextQuests[existingIndex].createdAt
              : new Date().toISOString(),
        };

        if (existingIndex >= 0) {
          nextQuests[existingIndex] = upsertedQuest;
          summaries.push(
            params.lang === 'ar'
              ? `تحديث مهمة (${targetLevel.code}): ${upsertedQuest.title}`
              : `Updated quest (${targetLevel.code}): ${upsertedQuest.title}`
          );
        } else {
          nextQuests.push(upsertedQuest);
          summaries.push(
            params.lang === 'ar'
              ? `إضافة مهمة (${targetLevel.code}): ${upsertedQuest.title}`
              : `Added quest (${targetLevel.code}): ${upsertedQuest.title}`
          );
        }
        break;
      }

      case 'delete_quest': {
        const questId =
          typeof payload.questId === 'string' ? payload.questId.trim() : '';
        if (questId) {
          const target = nextQuests.find(
            (q) => q.id === questId || q.title === questId
          );
          nextQuests = nextQuests.filter(
            (q) => q.id !== questId && q.title !== questId
          );
          if (target) {
            summaries.push(
              params.lang === 'ar'
                ? `حذف مهمة: ${target.title}`
                : `Deleted quest: ${target.title}`
            );
          }
        }
        break;
      }

      case 'publish_program': {
        nextProgram.status = 'live';
        if (payload.publishAllDraftQuests !== false) {
          nextQuests = nextQuests.map((q) => ({ ...q, status: 'published' }));
        }
        summaries.push(
          params.lang === 'ar'
            ? 'نشر البرنامج وجميع المهام لواجهة العضو'
            : 'Published program and all quests to Member View'
        );
        break;
      }
    }
  }

  return {
    nextProgram,
    nextQuests,
    summaries,
    didCreateNewProgram,
  };
}

export async function igniteTutorWelcome(params: {
  program: Program;
  firstPublishedQuest: Quest | null;
  memberState: MemberState;
  systemPrompts: SystemPromptConfig;
  language: Language;
}): Promise<TutorResponse> {
  const { program, firstPublishedQuest, memberState, systemPrompts, language } = params;

  const progress = firstPublishedQuest
    ? memberState.questProgress[firstPublishedQuest.id] ?? null
    : null;

  const hydratedTutor = hydrateTutorInstruction({
    tutorBasePrompt: systemPrompts.tutorBasePrompt,
    program,
    quest: firstPublishedQuest,
    progress,
    learnerPaceProfile: memberState.learnerPaceProfile,
    isIgnition: true,
    uiLanguage: language,
  });

  // Exact 3-layer concatenation: [MASTER] + "\n\n" + [TUTOR (hydrated)]
  const systemInstruction = [
    systemPrompts.masterPrompt.trim(),
    hydratedTutor.trim(),
  ].join('\n\n');

  const ignitionPrompt =
    language === 'ar'
      ? '[IGNITION_START: ضغط العضو للتو على زر «ابدأ» لبدء رحلته في البرنامج. نفّذ وضع الانطلاق الأول isIgnition = true.]'
      : '[IGNITION_START: The member just clicked "START" to begin the program. Execute IGNITION MODE (isIgnition = true) in natural English.]';

  const rawJson = await runGeminiGenerateContent({
    contents: [{ role: 'user', parts: [{ text: ignitionPrompt }] }],
    systemInstruction,
    responseSchema: TUTOR_RESPONSE_SCHEMA,
  });

  const parsed = safeParseJson<TutorResponse>(rawJson);
  const validPace: PaceSignal =
    parsed.paceSignal === 'blazing' ||
    parsed.paceSignal === 'needs_guidance' ||
    parsed.paceSignal === 'steady'
      ? parsed.paceSignal
      : 'steady';

  return {
    reply: parsed.reply || '',
    decision: 'continue_tutoring', // Ignition welcome never auto-passes a quest
    criteriaMet: [],
    criteriaToExplore: firstPublishedQuest?.passCriteria ?? [],
    paceSignal: validPace,
    adaptationNote:
      parsed.adaptationNote ||
      memberState.learnerPaceProfile.adaptationNotes,
  };
}

export async function callTutorTurn(params: {
  userMessage: string;
  isCheckUnderstandingIntent: boolean;
  program: Program;
  quest: Quest;
  progress: QuestProgress;
  memberState: MemberState;
  systemPrompts: SystemPromptConfig;
  language: Language;
}): Promise<TutorResponse> {
  const {
    userMessage,
    isCheckUnderstandingIntent,
    program,
    quest,
    progress,
    memberState,
    systemPrompts,
    language,
  } = params;

  const hydratedTutor = hydrateTutorInstruction({
    tutorBasePrompt: systemPrompts.tutorBasePrompt,
    program,
    quest,
    progress,
    learnerPaceProfile: memberState.learnerPaceProfile,
    isIgnition: false,
    uiLanguage: language,
  });

  const systemInstruction = [
    systemPrompts.masterPrompt.trim(),
    hydratedTutor.trim(),
  ].join('\n\n');

  const historyContents: ContentTurn[] = progress.chatHistory
    .slice(-16)
    .map((msg) => ({
      role: msg.role === 'user' ? 'user' : 'model',
      parts: [{ text: msg.content }],
    }));

  const decoratedUserText = isCheckUnderstandingIntent
    ? `${userMessage}\n\n[ملاحظة سياقية للمُرشِد: ضغط العضو على «جاهز للتحقق من فهمي» — تحقّق بلطف وذكاء إن كان قد غطّى معايير الفهم الجوهرية بأسلوبه، أو قُده بسؤال تطبيقي واحد لما تبقّى دون استخدام لغة امتحانات.]`
    : userMessage;

  const contents = normalizeAlternatingTurns(
    [...historyContents, { role: 'user', parts: [{ text: decoratedUserText }] }],
    '[ضغط العضو على ابدأ وبدأ المهمة]'
  );

  const rawJson = await runGeminiGenerateContent({
    contents,
    systemInstruction,
    responseSchema: TUTOR_RESPONSE_SCHEMA,
  });

  const parsed = safeParseJson<TutorResponse>(rawJson);
  const validPace: PaceSignal =
    parsed.paceSignal === 'blazing' ||
    parsed.paceSignal === 'needs_guidance' ||
    parsed.paceSignal === 'steady'
      ? parsed.paceSignal
      : memberState.learnerPaceProfile.pace;

  // Enforce in-person session passcode check if required by quest
  const requiresPasscode = Boolean(quest.inPersonPasscode?.trim());
  const effectiveDecision: 'continue_tutoring' | 'passed' =
    parsed.decision === 'passed' && (!requiresPasscode || progress.inPersonVerified)
      ? 'passed'
      : 'continue_tutoring';

  return {
    reply: parsed.reply || '',
    decision: effectiveDecision,
    criteriaMet: Array.isArray(parsed.criteriaMet) ? parsed.criteriaMet : [],
    criteriaToExplore: Array.isArray(parsed.criteriaToExplore)
      ? parsed.criteriaToExplore
      : [],
    paceSignal: validPace,
    adaptationNote:
      parsed.adaptationNote || memberState.learnerPaceProfile.adaptationNotes,
  };
}
