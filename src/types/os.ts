export type Language = 'ar' | 'en';
export type SurfaceMode = 'member' | 'admin';

export type VibePreset =
  | 'create_8bit'
  | 'executive_editorial'
  | 'warm_studio'
  | 'playful_youth'
  | 'custom';

export type QuestModality = 'independent' | 'writing' | 'in-person';
export type PlacementAxis = 'what_why' | 'how' | 'apply';
export type OutcomeAxis = 'knowledge' | 'skills' | 'values';
export type PaceSignal = 'blazing' | 'steady' | 'needs_guidance';

export interface ProgramBranding {
  vibePreset: VibePreset;
  backgroundColor: string;
  surfaceColor: string;
  textColor: string;
  mutedTextColor: string;
  borderColor: string;
  primaryAccent: string;
  usePixelAccents: boolean;
  cornerRadius: '0px' | '2px' | '4px';
  toneOfVoice: string;
  levelMetaphor: string;
  logoDataUrl?: string;
  tagline?: string;
  taglineEn?: string;
}

export interface Level {
  id: string;
  code: string;
  titleAr: string;
  titleEn: string;
  order: number;
  tokensRequired: number;
  accentColor: string;
  unlockPerkAr?: string;
  unlockPerkEn?: string;
}

export interface QuestResource {
  label: string;
  url: string;
}

export interface Quest {
  id: string;
  programId: string;
  levelId: string;
  order: number;
  title: string;
  goal: string;
  modality: QuestModality;
  placement: PlacementAxis;
  outcomeFocus: OutcomeAxis[];
  estimatedMinutes: number;
  tokenReward: number;
  resources: QuestResource[];
  inPersonPasscode?: string;
  brief: string;
  guidingQuestions: string[];
  passCriteria: string[];
  tutorInstructions: string;
  status: 'draft' | 'published';
  createdAt: string;
}

export interface UploadedAsset {
  id: string;
  name: string;
  mimeType: string;
  kind: 'logo' | 'document';
  summary: string;
  dataUrl?: string;
  textContent?: string;
}

export interface Program {
  id: string;
  name: string;
  nameEn?: string;
  thesis: string;
  targetAudience: string;
  tokenName: string;
  targetTotalHours: number;
  intensityNotes: string;
  flexibilityRule: 'all_required' | 'surplus_tokens';
  branding: ProgramBranding;
  levels: Level[];
  uploadedAssets: UploadedAsset[];
  status: 'building' | 'live';
  createdAt: string;
}

export interface SystemPromptConfig {
  masterPrompt: string;
  orchestratorPrompt: string;
  tutorBasePrompt: string;
}

export interface LearnerPaceProfile {
  pace: PaceSignal;
  completedCount: number;
  averageTurnsToPass: number;
  adaptationNotes: string;
}

export interface TutorChatMessage {
  id: string;
  role: 'user' | 'tutor';
  content: string;
  timestamp: string;
}

export interface QuestProgress {
  questId: string;
  status: 'not_started' | 'in_progress' | 'needs_more_tutoring' | 'passed';
  chatHistory: TutorChatMessage[];
  criteriaMet: string[];
  criteriaToExplore: string[];
  inPersonVerified: boolean;
  startedAt?: string;
  passedAt?: string;
}

export interface MemberState {
  programId: string;
  hasStartedProgram: boolean;
  welcomeMessage?: {
    id: string;
    content: string;
    timestamp: string;
  };
  earnedTokens: number;
  activeQuestId?: string;
  learnerPaceProfile: LearnerPaceProfile;
  questProgress: Record<string, QuestProgress>;
}

export interface CommunityPulseEvent {
  id: string;
  messageAr: string;
  messageEn: string;
  timestamp: string;
}

export interface CommunityPulse {
  completedToday: number;
  completedThisHour: number;
  recentEvents: CommunityPulseEvent[];
}

export interface OrchestratorAttachmentPreview {
  id: string;
  name: string;
  mimeType: string;
  kind: 'logo' | 'document';
  dataUrl?: string;
}

export interface OrchestratorMessage {
  id: string;
  role: 'designer' | 'orchestrator';
  content: string;
  timestamp: string;
  attachments?: OrchestratorAttachmentPreview[];
  mutationsSummary?: string[];
}

export interface OrchestratorMutation {
  action: string;
  payloadJson: string;
}

export interface OrchestratorResponse {
  reply: string;
  detectedGaps: string[];
  mutations: OrchestratorMutation[];
}

export interface TutorResponse {
  reply: string;
  decision: 'continue_tutoring' | 'passed';
  criteriaMet: string[];
  criteriaToExplore: string[];
  paceSignal: PaceSignal;
  adaptationNote: string;
}

export interface StagedFileUpload {
  id: string;
  name: string;
  mimeType: string;
  kind: 'logo' | 'document';
  dataUrl?: string;
  base64Data?: string;
  textContent?: string;
}

export interface CreateOsSnapshot {
  program: Program;
  quests: Quest[];
  memberState: MemberState;
  systemPrompts: SystemPromptConfig;
  orchestratorMessages: OrchestratorMessage[];
  detectedGaps: string[];
  language: Language;
}
