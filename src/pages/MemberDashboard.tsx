import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent } from 'react';
import {
  Activity,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Lock,
  Mic,
  MicOff,
} from 'lucide-react';
import type {
  CommunityPulse,
  Language,
  Level,
  MemberState,
  Program,
  Quest,
  QuestProgress,
  SystemPromptConfig,
} from '../types/os';
import {
  getModalityTag,
  getQuestStatusPill,
  UI_STRINGS,
} from '../i18n/translations';
import { callTutorTurn, igniteTutorWelcome } from '../services/ai';
import { useVoiceInput } from '../hooks/useVoiceInput';

interface MemberDashboardProps {
  language: Language;
  program: Program;
  quests: Quest[];
  memberState: MemberState;
  systemPrompts: SystemPromptConfig;
  communityPulse: CommunityPulse;
  onUpdateMemberState: (next: MemberState) => void;
  onQuestPassedCommunityIncrement: (questTitle: string, levelCode: string) => void;
  onOpenAdminDashboard: () => void;
}

function createEmptyProgress(questId: string): QuestProgress {
  return {
    questId,
    status: 'not_started',
    chatHistory: [],
    criteriaMet: [],
    criteriaToExplore: [],
    inPersonVerified: false,
  };
}

export function MemberDashboard({
  language,
  program,
  quests,
  memberState,
  systemPrompts,
  communityPulse,
  onUpdateMemberState,
  onQuestPassedCommunityIncrement,
  onOpenAdminDashboard,
}: MemberDashboardProps) {
  const t = UI_STRINGS[language];
  const { branding } = program;

  const [isIgniting, setIsIgniting] = useState(false);
  const [ignitionError, setIgnitionError] = useState<string | null>(null);
  const [ignitionHover, setIgnitionHover] = useState(false);

  const [selectedLevelId, setSelectedLevelId] = useState<string>(
    () => program.levels[0]?.id ?? ''
  );
  const [isPulseOpen, setIsPulseOpen] = useState(false);
  const [isMobileRailOpen, setIsMobileRailOpen] = useState(false);
  const [isBriefExpanded, setIsBriefExpanded] = useState(true);

  const [inputText, setInputText] = useState('');
  const [isTutorThinking, setIsTutorThinking] = useState(false);
  const [tutorError, setTutorError] = useState<string | null>(null);
  const [lastFailedTurn, setLastFailedTurn] = useState<{
    message: string;
    isCheckIntent: boolean;
  } | null>(null);

  const [passcodeInput, setPasscodeInput] = useState('');
  const [passcodeError, setPasscodeError] = useState<string | null>(null);
  const [recentlyUnlockedLevelCode, setRecentlyUnlockedLevelCode] = useState<
    string | null
  >(null);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const {
    isSupported: voiceSupported,
    isListening,
    voiceLang,
    toggleListening,
    toggleVoiceLang,
  } = useVoiceInput({
    defaultLang: language,
    onTranscript: (chunk) => {
      setInputText((prev) => (prev.trim() ? `${prev.trim()} ${chunk}` : chunk));
    },
  });

  const sortedLevels = useMemo(
    () => [...program.levels].sort((a, b) => a.order - b.order),
    [program.levels]
  );

  const publishedQuests = useMemo(() => {
    const levelOrderMap = new Map(sortedLevels.map((l) => [l.id, l.order]));
    return quests
      .filter((q) => q.status === 'published')
      .sort((a, b) => {
        const lvlDiff =
          (levelOrderMap.get(a.levelId) ?? 0) -
          (levelOrderMap.get(b.levelId) ?? 0);
        if (lvlDiff !== 0) return lvlDiff;
        return a.order - b.order;
      });
  }, [quests, sortedLevels]);

  // Determine current highest unlocked level
  const currentUnlockedLevel: Level | undefined = useMemo(() => {
    let highest = sortedLevels[0];
    for (const lvl of sortedLevels) {
      if (memberState.earnedTokens >= lvl.tokensRequired) {
        highest = lvl;
      }
    }
    return highest;
  }, [memberState.earnedTokens, sortedLevels]);

  const nextLockedLevel: Level | undefined = useMemo(() => {
    return sortedLevels.find(
      (lvl) => lvl.tokensRequired > memberState.earnedTokens
    );
  }, [memberState.earnedTokens, sortedLevels]);

  const selectedLevel =
    sortedLevels.find((l) => l.id === selectedLevelId) ??
    currentUnlockedLevel ??
    sortedLevels[0];

  const questsInSelectedLevel = useMemo(
    () =>
      publishedQuests.filter(
        (q) => selectedLevel && q.levelId === selectedLevel.id
      ),
    [publishedQuests, selectedLevel]
  );

  // Resolve active quest
  const activeQuest: Quest | null = useMemo(() => {
    if (memberState.activeQuestId) {
      const explicit = publishedQuests.find(
        (q) => q.id === memberState.activeQuestId
      );
      if (explicit) {
        const questLevel = sortedLevels.find((l) => l.id === explicit.levelId);
        if (
          !questLevel ||
          memberState.earnedTokens >= questLevel.tokensRequired
        ) {
          return explicit;
        }
      }
    }
    return questsInSelectedLevel[0] ?? publishedQuests[0] ?? null;
  }, [
    memberState.activeQuestId,
    memberState.earnedTokens,
    publishedQuests,
    questsInSelectedLevel,
    sortedLevels,
  ]);

  const activeProgress: QuestProgress | null = useMemo(() => {
    if (!activeQuest) return null;
    return (
      memberState.questProgress[activeQuest.id] ??
      createEmptyProgress(activeQuest.id)
    );
  }, [activeQuest, memberState.questProgress]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [
    activeProgress?.chatHistory.length,
    isTutorThinking,
    memberState.hasStartedProgram,
  ]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [inputText]);

  // Dynamic CSS Variables from active ProgramBranding
  const environmentStyle = useMemo(
    () =>
      ({
        '--os-bg': branding.backgroundColor,
        '--os-surface': branding.surfaceColor,
        '--os-text': branding.textColor,
        '--os-muted': branding.mutedTextColor,
        '--os-border': branding.borderColor,
        '--os-accent': branding.primaryAccent,
        '--os-radius': branding.cornerRadius,
        backgroundColor: branding.backgroundColor,
        color: branding.textColor,
      }) as CSSProperties,
    [branding]
  );

  // Typography helpers respecting strict font rules & branding.usePixelAccents
  const badgeCodeClass = branding.usePixelAccents
    ? 'font-pixel text-[10px]'
    : 'font-latin-code text-xs font-semibold';

  const headingDisplayClass =
    language === 'ar'
      ? 'font-display-ar'
      : branding.vibePreset === 'executive_editorial'
        ? 'font-serif-en'
        : 'font-display-en';

  const displayProgramTitle =
    language === 'ar' ? program.name : program.nameEn || program.name;

  // Progress bar percentage toward next level
  const levelProgressPercent = useMemo(() => {
    if (!currentUnlockedLevel) return 0;
    if (!nextLockedLevel) return 100;
    const span =
      nextLockedLevel.tokensRequired - currentUnlockedLevel.tokensRequired;
    if (span <= 0) return 100;
    const gained =
      memberState.earnedTokens - currentUnlockedLevel.tokensRequired;
    return Math.min(100, Math.max(0, Math.round((gained / span) * 100)));
  }, [currentUnlockedLevel, memberState.earnedTokens, nextLockedLevel]);

  // STEP 1 ACTION: Live Gemini Tutor Ignition
  const handleIgniteStart = async () => {
    if (isIgniting) return;
    setIgnitionError(null);
    setIsIgniting(true);

    const firstQuest = publishedQuests[0] ?? null;

    try {
      const welcome = await igniteTutorWelcome({
        program,
        firstPublishedQuest: firstQuest,
        memberState,
        systemPrompts,
        language,
      });

      const nowIso = new Date().toISOString();
      const welcomeEntry = {
        id: `welcome-${Date.now()}`,
        content: welcome.reply,
        timestamp: nowIso,
      };

      const nextQuestProgress = { ...memberState.questProgress };
      if (firstQuest) {
        const existing =
          nextQuestProgress[firstQuest.id] ??
          createEmptyProgress(firstQuest.id);
        nextQuestProgress[firstQuest.id] = {
          ...existing,
          status:
            existing.status === 'not_started' ? 'in_progress' : existing.status,
          startedAt: existing.startedAt ?? nowIso,
          chatHistory: [
            {
              id: welcomeEntry.id,
              role: 'tutor',
              content: welcomeEntry.content,
              timestamp: welcomeEntry.timestamp,
            },
            ...existing.chatHistory,
          ],
        };
      }

      onUpdateMemberState({
        ...memberState,
        hasStartedProgram: true,
        welcomeMessage: welcomeEntry,
        activeQuestId: firstQuest?.id ?? memberState.activeQuestId,
        learnerPaceProfile: {
          ...memberState.learnerPaceProfile,
          pace: welcome.paceSignal,
          adaptationNotes: welcome.adaptationNote,
        },
        questProgress: nextQuestProgress,
      });

      if (firstQuest) {
        setSelectedLevelId(firstQuest.levelId);
      }
    } catch (err) {
      setIgnitionError(
        err instanceof Error ? err.message : 'Unable to reach Gemini Tutor.'
      );
    } finally {
      setIsIgniting(false);
    }
  };

  // STEP 2 ACTION: Select Quest from Journey Rail
  const handleSelectQuest = (quest: Quest) => {
    setRecentlyUnlockedLevelCode(null);
    setPasscodeInput('');
    setPasscodeError(null);
    setTutorError(null);
    setSelectedLevelId(quest.levelId);
    setIsMobileRailOpen(false);
    onUpdateMemberState({
      ...memberState,
      activeQuestId: quest.id,
    });
  };

  // STEP 2 ACTION: Verify In-Person Session Passcode
  const handleVerifyPasscode = () => {
    if (!activeQuest || !activeQuest.inPersonPasscode || !activeProgress) return;
    if (
      passcodeInput.trim().toLowerCase() ===
      activeQuest.inPersonPasscode.trim().toLowerCase()
    ) {
      setPasscodeError(null);
      setPasscodeInput('');
      onUpdateMemberState({
        ...memberState,
        questProgress: {
          ...memberState.questProgress,
          [activeQuest.id]: {
            ...activeProgress,
            inPersonVerified: true,
          },
        },
      });
    } else {
      setPasscodeError(t.sessionPasscodeInvalid);
    }
  };

  // STEP 2 ACTION: Active Tutor Turn (Send or Check My Understanding)
  const executeTutorTurn = async (
    rawMessage: string,
    isCheckUnderstandingIntent: boolean
  ) => {
    if (!activeQuest || !activeProgress || isTutorThinking) return;

    const finalMessage =
      rawMessage.trim() ||
      (isCheckUnderstandingIntent ? t.checkUnderstandingDefaultMsg : '');
    if (!finalMessage) return;

    setTutorError(null);
    setLastFailedTurn(null);
    setIsTutorThinking(true);

    const nowIso = new Date().toISOString();
    const userMsg = {
      id: `u-${Date.now()}`,
      role: 'user' as const,
      content: finalMessage,
      timestamp: nowIso,
    };

    // Include welcomeMessage in history if this is the first quest and chatHistory was empty
    const baseHistory =
      activeProgress.chatHistory.length === 0 &&
      memberState.welcomeMessage &&
      publishedQuests[0]?.id === activeQuest.id
        ? [
            {
              id: memberState.welcomeMessage.id,
              role: 'tutor' as const,
              content: memberState.welcomeMessage.content,
              timestamp: memberState.welcomeMessage.timestamp,
            },
          ]
        : activeProgress.chatHistory;

    const progressBeforeCall: QuestProgress = {
      ...activeProgress,
      status:
        activeProgress.status === 'passed' ? 'passed' : 'in_progress',
      startedAt: activeProgress.startedAt ?? nowIso,
      chatHistory: baseHistory,
    };

    try {
      const tutorResult = await callTutorTurn({
        userMessage: finalMessage,
        isCheckUnderstandingIntent,
        program,
        quest: activeQuest,
        progress: progressBeforeCall,
        memberState,
        systemPrompts,
        language,
      });

      const tutorReplyMsg = {
        id: `t-${Date.now()}`,
        role: 'tutor' as const,
        content: tutorResult.reply,
        timestamp: new Date().toISOString(),
      };

      const wasAlreadyPassed = activeProgress.status === 'passed';
      const didJustPass = !wasAlreadyPassed && tutorResult.decision === 'passed';

      const nextStatus: QuestProgress['status'] =
        wasAlreadyPassed || didJustPass
          ? 'passed'
          : isCheckUnderstandingIntent
            ? 'needs_more_tutoring'
            : 'in_progress';

      const updatedChatHistory = [...baseHistory, userMsg, tutorReplyMsg];
      const userTurnsCount = updatedChatHistory.filter(
        (m) => m.role === 'user'
      ).length;

      const prevTokens = memberState.earnedTokens;
      const nextTokens = didJustPass
        ? prevTokens + activeQuest.tokenReward
        : prevTokens;

      // Check if crossing nextTokens unlocked a new level
      if (didJustPass) {
        const newlyUnlocked = sortedLevels
          .filter(
            (lvl) =>
              lvl.tokensRequired > prevTokens &&
              lvl.tokensRequired <= nextTokens
          )
          .pop();
        setRecentlyUnlockedLevelCode(newlyUnlocked?.code ?? null);

        const questLevel = sortedLevels.find(
          (l) => l.id === activeQuest.levelId
        );
        onQuestPassedCommunityIncrement(
          activeQuest.title,
          questLevel?.code ?? 'L1'
        );
      }

      // Silently update invisible LearnerPaceProfile
      const prevProfile = memberState.learnerPaceProfile;
      const nextCompletedCount = didJustPass
        ? prevProfile.completedCount + 1
        : prevProfile.completedCount;
      const nextAverageTurns = didJustPass
        ? Number(
            (
              (prevProfile.averageTurnsToPass * prevProfile.completedCount +
                userTurnsCount) /
              nextCompletedCount
            ).toFixed(1)
          )
        : prevProfile.averageTurnsToPass;

      onUpdateMemberState({
        ...memberState,
        activeQuestId: activeQuest.id,
        earnedTokens: nextTokens,
        learnerPaceProfile: {
          pace: tutorResult.paceSignal,
          completedCount: nextCompletedCount,
          averageTurnsToPass: nextAverageTurns,
          adaptationNotes: tutorResult.adaptationNote,
        },
        questProgress: {
          ...memberState.questProgress,
          [activeQuest.id]: {
            ...progressBeforeCall,
            status: nextStatus,
            chatHistory: updatedChatHistory,
            criteriaMet: tutorResult.criteriaMet,
            criteriaToExplore: tutorResult.criteriaToExplore,
            passedAt: didJustPass ? new Date().toISOString() : activeProgress.passedAt,
          },
        },
      });

      setInputText('');
    } catch (err) {
      setTutorError(
        err instanceof Error ? err.message : 'Unable to reach Tutor.'
      );
      setLastFailedTurn({
        message: finalMessage,
        isCheckIntent: isCheckUnderstandingIntent,
      });
    } finally {
      setIsTutorThinking(false);
    }
  };

  const handlePromptKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void executeTutorTurn(inputText, false);
    }
  };

  // Next unlocked unpassed quest for [المهمة التالية ← / NEXT QUEST →]
  const nextAvailableQuest: Quest | null = useMemo(() => {
    if (!activeQuest) return null;
    const unlockedIds = new Set(
      sortedLevels
        .filter((l) => memberState.earnedTokens >= l.tokensRequired)
        .map((l) => l.id)
    );
    const currentIndex = publishedQuests.findIndex(
      (q) => q.id === activeQuest.id
    );
    const orderedCandidates = [
      ...publishedQuests.slice(currentIndex + 1),
      ...publishedQuests.slice(0, currentIndex),
    ];
    return (
      orderedCandidates.find(
        (q) =>
          unlockedIds.has(q.levelId) &&
          memberState.questProgress[q.id]?.status !== 'passed'
      ) ?? null
    );
  }, [
    activeQuest,
    memberState.earnedTokens,
    memberState.questProgress,
    publishedQuests,
    sortedLevels,
  ]);

  // =========================================================================
  // STEP 1 — THE STARK IGNITION SCREEN (hasStartedProgram === false)
  // =========================================================================
  if (!memberState.hasStartedProgram) {
    return (
      <main
        style={environmentStyle}
        className="flex min-h-[calc(100vh-53px)] w-full flex-col items-center justify-center px-6 py-12 transition-colors duration-200"
      >
        <div className="flex max-w-lg flex-col items-center text-center">
          {branding.logoDataUrl && (
            <img
              src={branding.logoDataUrl}
              alt={displayProgramTitle}
              className="mb-7 max-h-20 w-auto object-contain"
            />
          )}

          <h1
            className={`${headingDisplayClass} text-3xl sm:text-4xl font-bold tracking-tight`}
          >
            {displayProgramTitle}
          </h1>

          {(branding.tagline || branding.taglineEn) && (
            <p
              style={{ color: branding.mutedTextColor }}
              className="mt-3 text-sm sm:text-base"
            >
              {language === 'en'
                ? branding.taglineEn || branding.tagline
                : branding.tagline || branding.taglineEn}
            </p>
          )}

          <button
            id="member-ignition-start-btn"
            type="button"
            disabled={isIgniting}
            onClick={() => void handleIgniteStart()}
            onMouseEnter={() => setIgnitionHover(true)}
            onMouseLeave={() => setIgnitionHover(false)}
            style={{
              borderRadius: branding.cornerRadius,
              borderColor: branding.textColor,
              backgroundColor: ignitionHover
                ? branding.textColor
                : 'transparent',
              color: ignitionHover
                ? branding.backgroundColor
                : branding.textColor,
            }}
            className={`mt-10 min-w-[168px] border px-10 py-3.5 transition-colors duration-150 cursor-pointer disabled:opacity-60 disabled:cursor-wait ${
              isIgniting
                ? 'font-mono-en text-sm tracking-widest'
                : language === 'ar'
                  ? 'font-display-ar text-lg font-bold'
                  : branding.usePixelAccents
                    ? 'font-pixel text-xs tracking-wider'
                    : 'font-display-en text-sm font-semibold tracking-[0.2em]'
            }`}
          >
            {isIgniting ? t.ignitionLoading : t.ignitionStart}
          </button>

          {ignitionError && (
            <div
              role="alert"
              style={{
                borderColor: branding.borderColor,
                backgroundColor: branding.surfaceColor,
                borderRadius: branding.cornerRadius,
              }}
              className="mt-6 w-full border p-4 text-start text-xs"
            >
              <p className="leading-relaxed">{ignitionError}</p>
              <div className="mt-3 flex items-center gap-2">
                <button
                  id="member-ignition-retry-btn"
                  type="button"
                  onClick={() => void handleIgniteStart()}
                  style={{
                    borderColor: branding.textColor,
                    backgroundColor: branding.textColor,
                    color: branding.backgroundColor,
                    borderRadius: branding.cornerRadius,
                  }}
                  className="border px-3 py-1 text-xs font-semibold cursor-pointer"
                >
                  {t.retryBtn}
                </button>
                <button
                  type="button"
                  onClick={() => setIgnitionError(null)}
                  style={{
                    borderColor: branding.borderColor,
                    color: branding.mutedTextColor,
                    borderRadius: branding.cornerRadius,
                  }}
                  className="border px-3 py-1 text-xs cursor-pointer"
                >
                  {t.dismissBtn}
                </button>
              </div>
            </div>
          )}
        </div>
      </main>
    );
  }

  // =========================================================================
  // STEP 2 — THE ACTIVE MEMBER WORKSPACE (hasStartedProgram === true)
  // =========================================================================
  const activeLevelAccent =
    sortedLevels.find((l) => l.id === activeQuest?.levelId)?.accentColor ??
    currentUnlockedLevel?.accentColor ??
    branding.primaryAccent;

  const displayedMessages =
    activeProgress &&
    activeProgress.chatHistory.length === 0 &&
    memberState.welcomeMessage &&
    publishedQuests[0]?.id === activeQuest?.id
      ? [
          {
            id: memberState.welcomeMessage.id,
            role: 'tutor' as const,
            content: memberState.welcomeMessage.content,
            timestamp: memberState.welcomeMessage.timestamp,
          },
        ]
      : activeProgress?.chatHistory ?? [];

  return (
    <div
      style={environmentStyle}
      className="flex h-[calc(100vh-53px)] w-full flex-col overflow-hidden transition-colors duration-200"
    >
      {/* AMBIENT TOP HUD */}
      <section
        aria-label="Program HUD"
        style={{
          borderColor: branding.borderColor,
          backgroundColor: branding.surfaceColor,
        }}
        className="relative flex flex-wrap items-center justify-between gap-3 border-b px-4 py-2.5 sm:px-6"
      >
        {/* Start: Logo + Program Title + Current Level Badge */}
        <div className="flex items-center gap-3">
          {branding.logoDataUrl && (
            <img
              src={branding.logoDataUrl}
              alt={displayProgramTitle}
              className="h-7 w-7 object-contain"
            />
          )}
          <h1
            className={`${headingDisplayClass} text-sm sm:text-base font-bold`}
          >
            {displayProgramTitle}
          </h1>

          {currentUnlockedLevel && (
            <span
              style={{
                borderColor: currentUnlockedLevel.accentColor,
                borderRadius: branding.cornerRadius,
              }}
              className="inline-flex items-center gap-1.5 border px-2 py-0.5 text-xs"
            >
              <span
                dir="ltr"
                style={{ color: currentUnlockedLevel.accentColor }}
                className={badgeCodeClass}
              >
                {currentUnlockedLevel.code}
              </span>
              <span className="hidden sm:inline">
                {language === 'ar'
                  ? currentUnlockedLevel.titleAr
                  : currentUnlockedLevel.titleEn}
              </span>
            </span>
          )}
        </div>

        {/* Center: Token Counter + Crisp 2px Progress Bar */}
        <div className="flex min-w-[180px] flex-1 max-w-xs flex-col gap-1.5">
          <div className="flex items-baseline justify-between gap-2 text-xs">
            <div className="flex items-baseline gap-1.5">
              <span dir="ltr" className={badgeCodeClass}>
                {memberState.earnedTokens}
              </span>
              <span style={{ color: branding.mutedTextColor }}>
                {program.tokenName}
              </span>
            </div>
            {nextLockedLevel && (
              <span
                dir="ltr"
                style={{ color: branding.mutedTextColor }}
                className="font-latin-code text-[10px]"
              >
                / {nextLockedLevel.tokensRequired} ({nextLockedLevel.code})
              </span>
            )}
          </div>
          <div
            style={{ backgroundColor: branding.borderColor }}
            className="h-[2px] w-full overflow-hidden"
          >
            <div
              style={{
                width: `${levelProgressPercent}%`,
                backgroundColor:
                  currentUnlockedLevel?.accentColor ?? branding.primaryAccent,
              }}
              className="h-full transition-all duration-300"
            />
          </div>
        </div>

        {/* End: Community Pulse */}
        <div className="relative">
          <button
            id="member-community-pulse-btn"
            type="button"
            onClick={() => setIsPulseOpen((prev) => !prev)}
            style={{
              borderColor: branding.borderColor,
              color: branding.mutedTextColor,
              borderRadius: branding.cornerRadius,
            }}
            className="flex items-center gap-2 border px-2.5 py-1 text-xs hover:opacity-90 transition-opacity cursor-pointer"
          >
            <Activity
              className="h-3.5 w-3.5"
              style={{
                color:
                  currentUnlockedLevel?.accentColor ?? branding.primaryAccent,
              }}
            />
            <span>
              {t.communityPulse(
                communityPulse.completedToday,
                communityPulse.completedThisHour
              )}
            </span>
          </button>

          {isPulseOpen && (
            <div
              style={{
                backgroundColor: branding.backgroundColor,
                borderColor: branding.borderColor,
                borderRadius: branding.cornerRadius,
              }}
              className="absolute end-0 top-full z-30 mt-1.5 w-72 border p-3 text-xs"
            >
              <div className="mb-2 flex items-center justify-between">
                <span className="font-semibold">{t.recentActivityTitle}</span>
                <button
                  type="button"
                  onClick={() => setIsPulseOpen(false)}
                  style={{ color: branding.mutedTextColor }}
                  className="text-xs cursor-pointer"
                >
                  ×
                </button>
              </div>
              <ul className="space-y-2">
                {communityPulse.recentEvents.slice(0, 5).map((ev) => (
                  <li
                    key={ev.id}
                    style={{
                      borderColor: branding.borderColor,
                      color: branding.mutedTextColor,
                    }}
                    className="border-t pt-2 first:border-t-0 first:pt-0 leading-relaxed"
                  >
                    {language === 'ar' ? ev.messageAr : ev.messageEn}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </section>

      {/* WORKSPACE BODY: QUEST JOURNEY RAIL + TUTOR WORKSPACE */}
      <div className="flex flex-1 flex-col overflow-hidden lg:flex-row">
        {/* Mobile Collapsible Strip Trigger */}
        <div
          style={{
            borderColor: branding.borderColor,
            backgroundColor: branding.surfaceColor,
          }}
          className="flex items-center justify-between border-b px-4 py-2 lg:hidden"
        >
          <button
            id="member-mobile-rail-toggle"
            type="button"
            onClick={() => setIsMobileRailOpen((prev) => !prev)}
            className="flex w-full items-center justify-between text-xs font-medium cursor-pointer"
          >
            <span>{t.journeyRailToggle}</span>
            {isMobileRailOpen ? (
              <ChevronUp className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
          </button>
        </div>

        {/* QUEST JOURNEY RAIL (260px start-side on desktop) */}
        <aside
          aria-label={t.journeyRailToggle}
          style={{
            borderColor: branding.borderColor,
            backgroundColor: branding.surfaceColor,
          }}
          className={`${
            isMobileRailOpen ? 'flex max-h-80' : 'hidden'
          } w-full flex-col border-b lg:flex lg:max-h-none lg:w-[260px] lg:shrink-0 lg:border-b-0 lg:border-e`}
        >
          {/* Level Selector Pills */}
          <div
            style={{ borderColor: branding.borderColor }}
            className="flex flex-wrap gap-1.5 border-b p-3"
          >
            {sortedLevels.map((lvl) => {
              const isUnlocked = memberState.earnedTokens >= lvl.tokensRequired;
              const isSelected = selectedLevel?.id === lvl.id;
              return (
                <button
                  key={lvl.id}
                  id={`member-level-pill-${lvl.code}`}
                  type="button"
                  onClick={() => setSelectedLevelId(lvl.id)}
                  title={
                    isUnlocked
                      ? language === 'ar'
                        ? lvl.titleAr
                        : lvl.titleEn
                      : t.lockedLevelHint(lvl.tokensRequired, program.tokenName)
                  }
                  style={{
                    borderRadius: branding.cornerRadius,
                    borderColor: isSelected
                      ? lvl.accentColor
                      : branding.borderColor,
                    backgroundColor: isSelected
                      ? branding.backgroundColor
                      : 'transparent',
                    opacity: isUnlocked ? 1 : 0.48,
                  }}
                  className="inline-flex items-center gap-1 border px-2 py-1 text-xs transition-colors cursor-pointer"
                >
                  {!isUnlocked && <Lock className="h-2.5 w-2.5" />}
                  <span
                    dir="ltr"
                    style={{
                      color: isSelected ? lvl.accentColor : branding.textColor,
                    }}
                    className={badgeCodeClass}
                  >
                    {lvl.code}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Selected Level Title + Locked Notice */}
          {selectedLevel && (
            <div
              style={{ borderColor: branding.borderColor }}
              className="border-b px-3.5 py-2.5 text-xs"
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold">
                  {language === 'ar'
                    ? selectedLevel.titleAr
                    : selectedLevel.titleEn}
                </span>
                <span
                  dir="ltr"
                  style={{ color: selectedLevel.accentColor }}
                  className={badgeCodeClass}
                >
                  {selectedLevel.code}
                </span>
              </div>
              {memberState.earnedTokens < selectedLevel.tokensRequired && (
                <p
                  style={{ color: branding.mutedTextColor }}
                  className="mt-1 text-[11px]"
                >
                  {t.lockedLevelHint(
                    selectedLevel.tokensRequired,
                    program.tokenName
                  )}
                </p>
              )}
            </div>
          )}

          {/* Quests in Selected Level */}
          <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
            {questsInSelectedLevel.length === 0 ? (
              <p
                style={{ color: branding.mutedTextColor }}
                className="px-1.5 py-3 text-xs leading-relaxed"
              >
                {t.emptyQuestsTitle}
              </p>
            ) : (
              questsInSelectedLevel.map((quest) => {
                const qProgress = memberState.questProgress[quest.id];
                const isSelectedQuest = activeQuest?.id === quest.id;
                const levelUnlocked =
                  !selectedLevel ||
                  memberState.earnedTokens >= selectedLevel.tokensRequired;

                return (
                  <button
                    key={quest.id}
                    id={`member-quest-item-${quest.id}`}
                    type="button"
                    disabled={!levelUnlocked}
                    onClick={() => handleSelectQuest(quest)}
                    style={{
                      borderRadius: branding.cornerRadius,
                      borderColor: isSelectedQuest
                        ? selectedLevel?.accentColor ?? branding.textColor
                        : branding.borderColor,
                      backgroundColor: isSelectedQuest
                        ? branding.backgroundColor
                        : 'transparent',
                    }}
                    className="w-full border p-2.5 text-start transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    <div className="text-xs font-semibold leading-snug">
                      {quest.title}
                    </div>
                    <div
                      style={{ color: branding.mutedTextColor }}
                      className="mt-1.5 flex flex-wrap items-center justify-between gap-1 text-[10px]"
                    >
                      <span>{getModalityTag(quest.modality, language)}</span>
                      <span dir="ltr" className={badgeCodeClass}>
                        +{quest.tokenReward}
                      </span>
                    </div>
                    <div className="mt-1.5">
                      <span
                        style={{
                          borderRadius: branding.cornerRadius,
                          borderColor:
                            qProgress?.status === 'passed'
                              ? '#2AC167'
                              : branding.borderColor,
                          color:
                            qProgress?.status === 'passed'
                              ? '#2AC167'
                              : branding.mutedTextColor,
                        }}
                        className="inline-block border px-1.5 py-0.5 text-[10px]"
                      >
                        {getQuestStatusPill(qProgress?.status, language)}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* NEXT MILESTONE BOX */}
          <div
            style={{
              borderColor: branding.borderColor,
              backgroundColor: branding.backgroundColor,
            }}
            className="border-t p-3 text-xs"
          >
            <div
              style={{ color: branding.mutedTextColor }}
              className="text-[10px] font-semibold uppercase"
            >
              {t.nextMilestoneTitle}
            </div>
            {nextLockedLevel ? (
              <div className="mt-1 space-y-1">
                <div className="flex items-center gap-1.5 font-medium">
                  <span
                    dir="ltr"
                    style={{ color: nextLockedLevel.accentColor }}
                    className={badgeCodeClass}
                  >
                    {nextLockedLevel.code}
                  </span>
                  <span>
                    {language === 'ar'
                      ? nextLockedLevel.titleAr
                      : nextLockedLevel.titleEn}
                  </span>
                </div>
                {(nextLockedLevel.unlockPerkAr ||
                  nextLockedLevel.unlockPerkEn) && (
                  <p
                    style={{ color: branding.mutedTextColor }}
                    className="text-[11px] leading-relaxed"
                  >
                    {language === 'ar'
                      ? nextLockedLevel.unlockPerkAr ||
                        nextLockedLevel.unlockPerkEn
                      : nextLockedLevel.unlockPerkEn ||
                        nextLockedLevel.unlockPerkAr}
                  </p>
                )}
                <p
                  style={{ color: branding.mutedTextColor }}
                  className="text-[10px]"
                >
                  {t.tokensToUnlock(
                    Math.max(
                      0,
                      nextLockedLevel.tokensRequired - memberState.earnedTokens
                    ),
                    program.tokenName
                  )}
                </p>
              </div>
            ) : (
              <p
                style={{ color: branding.mutedTextColor }}
                className="mt-1 text-[11px]"
              >
                {t.allLevelsUnlocked}
              </p>
            )}
          </div>
        </aside>

        {/* CORE WORKSPACE — المُرشِد / TUTOR */}
        <main className="flex flex-1 flex-col overflow-hidden">
          {!activeQuest ? (
            /* EMPTY STATE (0 published quests yet — shows Tutor's live Ignition Welcome + CTA) */
            <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto px-6 py-10">
              <div className="w-full max-w-2xl space-y-6">
                {memberState.welcomeMessage && (
                  <article
                    style={{
                      borderColor: branding.primaryAccent,
                    }}
                    className="border-s-2 ps-4 py-1"
                  >
                    <div
                      style={{ color: branding.mutedTextColor }}
                      className="mb-1 text-xs font-semibold"
                    >
                      {t.tutorHeader}
                    </div>
                    <p className="whitespace-pre-wrap text-sm sm:text-base leading-relaxed">
                      {memberState.welcomeMessage.content}
                    </p>
                  </article>
                )}

                <div
                  style={{
                    borderColor: branding.borderColor,
                    backgroundColor: branding.surfaceColor,
                    borderRadius: branding.cornerRadius,
                  }}
                  className="border p-6 text-center space-y-4"
                >
                  <p className="text-sm sm:text-base font-medium">
                    {t.emptyQuestsTitle}
                  </p>
                  <button
                    id="member-empty-open-admin-btn"
                    type="button"
                    onClick={onOpenAdminDashboard}
                    style={{
                      borderColor: branding.textColor,
                      backgroundColor: branding.textColor,
                      color: branding.backgroundColor,
                      borderRadius: branding.cornerRadius,
                    }}
                    className={`border px-5 py-2.5 text-xs font-semibold transition-opacity hover:opacity-90 cursor-pointer ${
                      language === 'ar'
                        ? 'font-display-ar text-sm'
                        : 'font-display-en tracking-wider'
                    }`}
                  >
                    {t.emptyQuestsCta}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            /* ACTIVE QUEST + TUTOR CONVERSATION WORKSPACE */
            <>
              {/* Tutor Top Strip + Collapsible Quest Brief Header */}
              <div
                style={{
                  borderColor: branding.borderColor,
                  backgroundColor: branding.surfaceColor,
                }}
                className="border-b px-5 py-3 sm:px-8"
              >
                <div className="mx-auto max-w-3xl">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`${headingDisplayClass} text-sm font-bold`}
                      >
                        {t.tutorHeader}
                      </span>
                      <span style={{ color: branding.mutedTextColor }}>·</span>
                      <span className="text-sm font-semibold">
                        {activeQuest.title}
                      </span>
                    </div>

                    <button
                      id="member-toggle-brief-btn"
                      type="button"
                      onClick={() => setIsBriefExpanded((prev) => !prev)}
                      style={{
                        borderColor: branding.borderColor,
                        color: branding.mutedTextColor,
                        borderRadius: branding.cornerRadius,
                      }}
                      className="flex items-center gap-1 border px-2.5 py-1 text-xs cursor-pointer"
                    >
                      <span>
                        {isBriefExpanded
                          ? t.questBriefToggleHide
                          : t.questBriefToggleShow}
                      </span>
                      {isBriefExpanded ? (
                        <ChevronUp className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>

                  {isBriefExpanded && (
                    <div
                      style={{ borderColor: branding.borderColor }}
                      className="mt-3 space-y-3 border-t pt-3 text-xs sm:text-sm"
                    >
                      <div
                        style={{ color: branding.mutedTextColor }}
                        className="flex flex-wrap items-center gap-2 text-xs"
                      >
                        <span>
                          {getModalityTag(activeQuest.modality, language)}
                        </span>
                        <span>·</span>
                        <span dir="ltr" className={badgeCodeClass}>
                          +{activeQuest.tokenReward}
                        </span>
                        <span>{program.tokenName}</span>
                        <span>·</span>
                        <span>
                          {activeQuest.estimatedMinutes} {t.minutesUnit}
                        </span>
                      </div>

                      <p className="leading-relaxed">{activeQuest.brief}</p>

                      {activeQuest.resources.length > 0 && (
                        <div className="space-y-1">
                          <div
                            style={{ color: branding.mutedTextColor }}
                            className="text-xs font-semibold"
                          >
                            {t.resourcesLabel}
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {activeQuest.resources.map((res, idx) => (
                              <a
                                key={`${res.url}-${idx}`}
                                href={res.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                style={{
                                  borderColor: branding.borderColor,
                                  borderRadius: branding.cornerRadius,
                                }}
                                className="inline-flex items-center gap-1.5 border px-2.5 py-1 text-xs underline-offset-4 hover:underline"
                              >
                                <span>{res.label}</span>
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            ))}
                          </div>
                        </div>
                      )}

                      {activeQuest.guidingQuestions.length > 0 && (
                        <div className="space-y-1">
                          <div
                            style={{ color: branding.mutedTextColor }}
                            className="text-xs font-semibold"
                          >
                            {t.guidingQuestionsLabel}
                          </div>
                          <ul className="list-disc ps-5 space-y-1 text-xs leading-relaxed">
                            {activeQuest.guidingQuestions.map((gq, idx) => (
                              <li key={idx}>{gq}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {/* Inline In-Person Session Passcode Check-In (only when defined on quest) */}
                      {activeQuest.inPersonPasscode && (
                        <div
                          style={{
                            borderColor: branding.borderColor,
                            backgroundColor: branding.backgroundColor,
                            borderRadius: branding.cornerRadius,
                          }}
                          className="border p-2.5"
                        >
                          {activeProgress?.inPersonVerified ? (
                            <div className="flex items-center gap-2 text-xs text-[#2AC167]">
                              <Check className="h-3.5 w-3.5" />
                              <span>{t.sessionPasscodeVerified}</span>
                            </div>
                          ) : (
                            <div className="space-y-1.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-xs font-semibold">
                                  {t.sessionPasscodeLabel}:
                                </span>
                                <input
                                  id="member-session-passcode-input"
                                  type="text"
                                  value={passcodeInput}
                                  onChange={(e) =>
                                    setPasscodeInput(e.target.value)
                                  }
                                  placeholder={t.sessionPasscodePlaceholder}
                                  style={{
                                    borderColor: branding.borderColor,
                                    borderRadius: branding.cornerRadius,
                                  }}
                                  className="border bg-transparent px-2.5 py-1 text-xs focus:outline-none"
                                />
                                <button
                                  id="member-session-passcode-verify-btn"
                                  type="button"
                                  onClick={handleVerifyPasscode}
                                  style={{
                                    borderColor: branding.textColor,
                                    backgroundColor: branding.textColor,
                                    color: branding.backgroundColor,
                                    borderRadius: branding.cornerRadius,
                                  }}
                                  className="border px-3 py-1 text-xs font-semibold cursor-pointer"
                                >
                                  {t.sessionPasscodeVerifyBtn}
                                </button>
                              </div>
                              {passcodeError && (
                                <p className="text-xs text-[#E2832A]">
                                  {passcodeError}
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Distraction-Free Tutor Stream */}
              <div className="flex-1 overflow-y-auto px-5 py-6 sm:px-8">
                <div className="mx-auto flex max-w-3xl flex-col gap-5">
                  <p
                    style={{ color: branding.mutedTextColor }}
                    className="text-xs"
                  >
                    {t.tutorHelper}
                  </p>

                  {displayedMessages.map((msg) => {
                    const isTutor = msg.role === 'tutor';
                    return (
                      <article
                        key={msg.id}
                        style={{
                          borderColor: isTutor
                            ? activeLevelAccent
                            : branding.borderColor,
                        }}
                        className="border-s-2 ps-4 py-1"
                      >
                        <div
                          style={{ color: branding.mutedTextColor }}
                          className="mb-1 text-[11px] font-medium"
                        >
                          {isTutor ? t.tutorHeader : t.youLabel}
                        </div>
                        <div className="whitespace-pre-wrap text-sm sm:text-[15px] leading-relaxed">
                          {msg.content}
                        </div>
                      </article>
                    );
                  })}

                  {isTutorThinking && (
                    <div
                      aria-live="polite"
                      style={{
                        borderColor: activeLevelAccent,
                        color: branding.mutedTextColor,
                      }}
                      className="border-s-2 ps-4 py-1 text-sm"
                    >
                      <div className="mb-1 text-[11px]">{t.tutorHeader}</div>
                      <span dir="ltr" className="font-mono-en tracking-widest">
                        ...
                      </span>
                    </div>
                  )}

                  {tutorError && (
                    <div
                      role="alert"
                      style={{
                        borderColor: '#E2832A',
                        backgroundColor: branding.surfaceColor,
                        borderRadius: branding.cornerRadius,
                      }}
                      className="border p-4 text-xs"
                    >
                      <p className="leading-relaxed">{tutorError}</p>
                      <div className="mt-3 flex items-center gap-2">
                        {lastFailedTurn && (
                          <button
                            id="member-tutor-retry-btn"
                            type="button"
                            onClick={() =>
                              void executeTutorTurn(
                                lastFailedTurn.message,
                                lastFailedTurn.isCheckIntent
                              )
                            }
                            style={{
                              borderColor: branding.textColor,
                              backgroundColor: branding.textColor,
                              color: branding.backgroundColor,
                              borderRadius: branding.cornerRadius,
                            }}
                            className="border px-3 py-1 text-xs font-semibold cursor-pointer"
                          >
                            {t.retryBtn}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setTutorError(null)}
                          style={{
                            borderColor: branding.borderColor,
                            color: branding.mutedTextColor,
                            borderRadius: branding.cornerRadius,
                          }}
                          className="border px-3 py-1 text-xs cursor-pointer"
                        >
                          {t.dismissBtn}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* QUEST PASSED CELEBRATION BANNER */}
                  {activeProgress?.status === 'passed' && (
                    <div
                      style={{
                        borderColor: activeLevelAccent,
                        backgroundColor: branding.surfaceColor,
                        borderRadius: branding.cornerRadius,
                      }}
                      className="border p-4 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div
                          style={{ color: activeLevelAccent }}
                          className={`${headingDisplayClass} text-sm sm:text-base font-bold`}
                        >
                          {t.passedBanner(
                            activeQuest.tokenReward,
                            program.tokenName
                          )}
                        </div>
                        {recentlyUnlockedLevelCode && (
                          <div className="text-xs font-semibold">
                            {t.levelUnlockedBadge(recentlyUnlockedLevelCode)}
                          </div>
                        )}
                      </div>

                      {nextAvailableQuest ? (
                        <button
                          id="member-next-quest-btn"
                          type="button"
                          onClick={() => handleSelectQuest(nextAvailableQuest)}
                          style={{
                            borderColor: activeLevelAccent,
                            backgroundColor: activeLevelAccent,
                            color: '#000000',
                            borderRadius: branding.cornerRadius,
                          }}
                          className={`border px-4 py-2 text-xs font-bold cursor-pointer ${
                            language === 'ar'
                              ? 'font-display-ar'
                              : 'font-display-en tracking-wider'
                          }`}
                        >
                          {t.nextQuestBtn}
                        </button>
                      ) : (
                        <span
                          style={{ color: branding.mutedTextColor }}
                          className="text-xs"
                        >
                          {t.allQuestsCompletedNote}
                        </span>
                      )}
                    </div>
                  )}

                  <div ref={chatEndRef} />
                </div>
              </div>

              {/* Bottom Tutor Prompt Bar */}
              <div
                style={{
                  borderColor: branding.borderColor,
                  backgroundColor: branding.surfaceColor,
                }}
                className="border-t px-4 py-3 sm:px-8"
              >
                <div className="mx-auto max-w-3xl">
                  <div
                    style={{
                      borderColor: branding.borderColor,
                      backgroundColor: branding.backgroundColor,
                      borderRadius: branding.cornerRadius,
                    }}
                    className="border"
                  >
                    <textarea
                      ref={textareaRef}
                      id="member-tutor-input"
                      rows={2}
                      value={inputText}
                      onChange={(e) => setInputText(e.target.value)}
                      onKeyDown={handlePromptKeyDown}
                      placeholder={t.tutorPlaceholder}
                      disabled={isTutorThinking}
                      className="w-full resize-none bg-transparent px-3.5 pt-3 pb-2 text-sm focus:outline-none"
                    />

                    <div
                      style={{ borderColor: branding.borderColor }}
                      className="flex flex-wrap items-center justify-between gap-2 border-t px-2.5 py-2"
                    >
                      {/* Voice Dictation [MIC] + [AR/EN] */}
                      <div className="flex items-center">
                        <button
                          id="member-mic-btn"
                          type="button"
                          onClick={toggleListening}
                          disabled={!voiceSupported || isTutorThinking}
                          title={
                            !voiceSupported
                              ? t.voiceUnsupported
                              : isListening
                                ? t.voiceStopAria
                                : t.voiceStartAria
                          }
                          aria-label={
                            isListening ? t.voiceStopAria : t.voiceStartAria
                          }
                          style={{
                            borderColor: branding.borderColor,
                            borderRadius: branding.cornerRadius,
                            backgroundColor: isListening
                              ? branding.textColor
                              : 'transparent',
                            color: isListening
                              ? branding.backgroundColor
                              : branding.mutedTextColor,
                          }}
                          className="flex items-center gap-1.5 border px-2.5 py-1 text-xs cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          {isListening ? (
                            <MicOff className="h-3.5 w-3.5" />
                          ) : (
                            <Mic className="h-3.5 w-3.5" />
                          )}
                          {isListening && <span>{t.voiceListening}</span>}
                        </button>
                        <button
                          id="member-voice-lang-btn"
                          type="button"
                          onClick={toggleVoiceLang}
                          disabled={!voiceSupported || isTutorThinking}
                          style={{
                            borderColor: branding.borderColor,
                            color: branding.mutedTextColor,
                          }}
                          className="border border-s-0 px-2 py-1 text-[11px] cursor-pointer disabled:opacity-40"
                        >
                          <span dir="ltr" className="font-mono-en uppercase">
                            {voiceLang === 'ar' ? 'AR' : 'EN'}
                          </span>
                        </button>
                      </div>

                      {/* [CHECK MY UNDERSTANDING] + [SEND] */}
                      <div className="flex items-center gap-2">
                        <button
                          id="member-check-understanding-btn"
                          type="button"
                          disabled={isTutorThinking}
                          onClick={() => void executeTutorTurn(inputText, true)}
                          style={{
                            borderColor: activeLevelAccent,
                            color: branding.textColor,
                            borderRadius: branding.cornerRadius,
                          }}
                          className={`border px-3 py-1 text-xs font-medium transition-opacity hover:opacity-85 cursor-pointer disabled:opacity-45 ${
                            language === 'ar'
                              ? 'font-display-ar'
                              : 'font-display-en tracking-wide'
                          }`}
                        >
                          {t.checkUnderstandingBtn}
                        </button>

                        <button
                          id="member-send-btn"
                          type="button"
                          disabled={isTutorThinking || !inputText.trim()}
                          onClick={() =>
                            void executeTutorTurn(inputText, false)
                          }
                          style={{
                            borderColor: branding.textColor,
                            backgroundColor: branding.textColor,
                            color: branding.backgroundColor,
                            borderRadius: branding.cornerRadius,
                          }}
                          className={`border px-4 py-1 text-xs font-semibold transition-opacity hover:opacity-85 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                            language === 'ar'
                              ? 'font-display-ar'
                              : 'font-display-en tracking-wider'
                          }`}
                        >
                          {t.sendBtn}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}
        </main>
      </div>
    </div>
  );
}
