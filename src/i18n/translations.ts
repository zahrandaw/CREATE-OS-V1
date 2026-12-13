import type {
  Language,
  OutcomeAxis,
  PlacementAxis,
  QuestModality,
  QuestProgress,
  VibePreset,
} from '../types/os';

export const UI_STRINGS = {
  ar: {
    navMission: 'مهمة',
    navCreate: 'أَنتِج',
    navOs: 'OS',
    modeMember: 'واجهة العضو',
    modeAdmin: 'لوحة مهمة',
    langToggle: 'EN',
    langToggleAria: 'التبديل إلى الإنجليزية (EN)',
    ignitionStart: 'ابدأ',
    ignitionLoading: '...',
    orchestratorOpening: 'أي برنامج تعليمي نبني اليوم؟',
    orchestratorPlaceholder:
      'صِف البرنامج أو الأجواء أو المهام التي تريد بناءها، أو ارفع شعاراً وملفات المنهج مباشرة...',
    blueprintTitle: 'مخطط البرنامج المباشر',
    toggleBlueprintShow: 'إظهار المخطط',
    toggleBlueprintHide: 'إخفاء المخطط',
    systemPromptsBtn: 'تعليمات النظام',
    resetMemberBtn: 'تصفير تقدّم العضو',
    resetMemberDone: 'تم تصفير تقدّم العضو',
    exportBtn: 'تصدير',
    importBtn: 'استيراد',
    uploadBtn: 'رفع ملف',
    sendBtn: 'إرسال',
    voiceStartAria: 'بدء الإدخال الصوتي',
    voiceStopAria: 'إيقاف الإدخال الصوتي',
    voiceListening: 'جارٍ الاستماع...',
    voiceUnsupported: 'الإدخال الصوتي غير مدعوم في هذا المتصفح',
    dropFilesHere: 'أفلِت الشعار أو ملفات المنهج (PNG / SVG / PDF / TXT / MD) هنا',
    pillarsHeading: 'ركائز اكتمال البرنامج الخمس',
    pillar1: '١. الهوية والهدف والجمهور',
    pillar2: '٢. الأجواء البصرية والشعار',
    pillar3: '٣. الساعات وحساب التوكنز',
    pillar4: '٤. توازن المحاور الثلاثة',
    pillar5: '٥. حالة النشر والجاهزية',
    gapsHeading: 'فجوات منهجية مرصودة',
    noGaps: 'لم تُرصد فجوات منهجية حالياً.',
    questsTreeHeading: 'شجرة المهام حسب المرحلة',
    noQuestsInLevelAdmin: 'لا توجد مهام في هذه المرحلة بعد',
    editWithOrchestrator: 'عدّل مع المنسّق',
    editQuestPromptPrefix: 'لنعدّل مهمة',
    inspectBrief: 'الملخص',
    inspectQuestions: 'أسئلة التفكير',
    inspectCriteria: 'معايير الفهم الحقيقي',
    inspectTutorNotes: 'توجيهات المُرشِد',
    statusDraft: 'مسودة',
    statusPublished: 'منشورة',
    programLive: 'مباشر',
    programBuilding: 'قيد البناء',
    hoursUnit: 'ساعة',
    minutesUnit: 'دقيقة',
    promptModalTitle: 'تعليمات النظام (٣ طبقات)',
    tabMaster: 'الطبقة ١ · الدستور التأسيسي',
    tabOrchestrator: 'الطبقة ٢ · مُنسّق البرامج',
    tabTutor: 'الطبقة ٣ · المُرشِد',
    savePrompts: 'حفظ التعديلات',
    resetLayer: 'استعادة النص الأصلي لهذه الطبقة',
    closeModal: 'إغلاق',
    promptsSavedToast: 'تم حفظ تعليمات النظام مباشرة',
    communityPulse: (today: number, hour: number) =>
      `أُنجزت ${today} مهمة اليوم · ${hour} في الساعة الأخيرة`,
    recentActivityTitle: 'نشاط المجتمع الأخير',
    emptyQuestsTitle: 'لا توجد مهام منشورة في هذه المرحلة بعد.',
    emptyQuestsCta: 'افتح لوحة مهمة لإنشاء أول مهمة ←',
    nextMilestoneTitle: 'الخطوة القادمة',
    allLevelsUnlocked: 'جميع المراحل مفتوحة — واصِل إتمام المهام.',
    tokensToUnlock: (remaining: number, tokenName: string) =>
      `يتبقّى ${remaining} ${tokenName} لفتح المرحلة التالية`,
    lockedLevelHint: (required: number, tokenName: string) =>
      `تُفتح عند ${required} ${tokenName}`,
    tutorHeader: 'المُرشِد',
    tutorHelper:
      'اسألني عن أي فكرة غير واضحة في المهمة، أو ناقشني فيما فهمته متى ما كنت جاهزاً.',
    tutorPlaceholder:
      'اكتب سؤالك، أو شارك خلاصة فهمك وتطبيقك للمهمة بأسلوبك...',
    checkUnderstandingBtn: 'جاهز للتحقق من فهمي',
    checkUnderstandingDefaultMsg:
      'أنا جاهز لمناقشة فهمي لهذه المهمة والتحقق من استيعابي لأفكارها الأساسية.',
    passedBanner: (tokens: number, tokenName: string) =>
      `أنجزت المهمة · +${tokens} ${tokenName}`,
    levelUnlockedBadge: (code: string) => `فُتحت المرحلة ${code}`,
    nextQuestBtn: 'المهمة التالية ←',
    allQuestsCompletedNote: 'أتممت جميع المهام المنشورة حالياً.',
    questBriefToggleHide: ' طيّ تفاصيل المهمة',
    questBriefToggleShow: 'عرض تفاصيل المهمة',
    resourcesLabel: 'المصادر المرفقة',
    guidingQuestionsLabel: 'أسئلة للتفكير',
    sessionPasscodeLabel: 'رمز الجلسة',
    sessionPasscodePlaceholder: 'أدخل رمز الجلسة الوجاهية',
    sessionPasscodeVerifyBtn: 'تأكيد الرمز',
    sessionPasscodeVerified: 'تم تأكيد حضور الجلسة الوجاهية',
    sessionPasscodeInvalid: 'رمز الجلسة غير مطابق، تأكد من الرمز مع ميسّر الجلسة.',
    youLabel: 'أنت',
    designerLabel: 'مصمّم البرنامج',
    orchestratorLabel: 'مُنسّق البرامج',
    journeyRailToggle: 'مسار المهام والمراحل',
    retryBtn: 'إعادة المحاولة',
    dismissBtn: 'إخفاء',
  },
  en: {
    navMission: 'MISSION',
    navCreate: 'CREATE OS',
    navOs: 'OS',
    modeMember: 'MEMBER VIEW',
    modeAdmin: 'MISSION DASHBOARD',
    langToggle: 'ع',
    langToggleAria: 'Switch to Arabic (ع)',
    ignitionStart: 'START',
    ignitionLoading: '...',
    orchestratorOpening: 'What program are we building today?',
    orchestratorPlaceholder:
      'Describe the program, vibe, or quests to build—or drop a logo, PDF, or curriculum notes...',
    blueprintTitle: 'LIVE PROGRAM BLUEPRINT',
    toggleBlueprintShow: 'SHOW BLUEPRINT',
    toggleBlueprintHide: 'HIDE BLUEPRINT',
    systemPromptsBtn: 'SYSTEM PROMPTS',
    resetMemberBtn: 'RESET MEMBER',
    resetMemberDone: 'MEMBER RESET COMPLETE',
    exportBtn: 'EXPORT',
    importBtn: 'IMPORT',
    uploadBtn: 'UPLOAD',
    sendBtn: 'SEND',
    voiceStartAria: 'Start voice input',
    voiceStopAria: 'Stop voice input',
    voiceListening: 'Listening...',
    voiceUnsupported: 'Voice input is not supported in this browser',
    dropFilesHere: 'Drop logo or curriculum files (PNG / SVG / PDF / TXT / MD) here',
    pillarsHeading: '5-PILLAR COMPLETENESS CHECKLIST',
    pillar1: '1. Identity, Thesis & Audience',
    pillar2: '2. Visual Vibe & Brand Assets',
    pillar3: '3. Hours & Level Token Math',
    pillar4: '4. Three-Axis Quest Balance',
    pillar5: '5. Published Readiness',
    gapsHeading: 'ACTIVE DETECTED GAPS',
    noGaps: 'No pedagogical or structural gaps flagged.',
    questsTreeHeading: 'LIVE QUESTS TREE BY LEVEL',
    noQuestsInLevelAdmin: 'No quests in this level yet',
    editWithOrchestrator: 'Edit with Orchestrator',
    editQuestPromptPrefix: "Let's refine quest",
    inspectBrief: 'Brief',
    inspectQuestions: 'Guiding Questions',
    inspectCriteria: 'Pass Criteria',
    inspectTutorNotes: 'Tutor Instructions',
    statusDraft: 'DRAFT',
    statusPublished: 'PUBLISHED',
    programLive: 'LIVE',
    programBuilding: 'BUILDING',
    hoursUnit: 'hrs',
    minutesUnit: 'min',
    promptModalTitle: 'SYSTEM PROMPTS (3-LAYER ARCHITECTURE)',
    tabMaster: 'Layer 1 · Master Constitution',
    tabOrchestrator: 'Layer 2 · Orchestrator',
    tabTutor: 'Layer 3 · Tutor',
    savePrompts: 'SAVE PROMPTS',
    resetLayer: 'RESET THIS LAYER TO DEFAULT',
    closeModal: 'CLOSE',
    promptsSavedToast: 'System prompts updated live',
    communityPulse: (today: number, hour: number) =>
      `${today} quests finished today · ${hour} in the last hour`,
    recentActivityTitle: 'RECENT COMMUNITY PULSE',
    emptyQuestsTitle: 'No quests published in this level yet.',
    emptyQuestsCta: 'Open MISSION Dashboard to create one →',
    nextMilestoneTitle: 'NEXT MILESTONE',
    allLevelsUnlocked: 'All levels unlocked — keep exploring quests.',
    tokensToUnlock: (remaining: number, tokenName: string) =>
      `${remaining} ${tokenName} remaining to unlock next level`,
    lockedLevelHint: (required: number, tokenName: string) =>
      `Unlocks at ${required} ${tokenName}`,
    tutorHeader: 'TUTOR',
    tutorHelper:
      "Ask anything to understand this quest better, or talk through what you learned whenever you're ready.",
    tutorPlaceholder:
      'Ask a question, explore an idea, or share your reflection in your own words...',
    checkUnderstandingBtn: 'CHECK MY UNDERSTANDING',
    checkUnderstandingDefaultMsg:
      "I'm ready to talk through what I learned in this quest and check my understanding.",
    passedBanner: (tokens: number, tokenName: string) =>
      `QUEST PASSED · +${tokens} ${tokenName}`,
    levelUnlockedBadge: (code: string) => `LEVEL ${code} UNLOCKED`,
    nextQuestBtn: 'NEXT QUEST →',
    allQuestsCompletedNote: 'You have completed all currently published quests.',
    questBriefToggleHide: 'HIDE QUEST BRIEF',
    questBriefToggleShow: 'SHOW QUEST BRIEF',
    resourcesLabel: 'RESOURCES',
    guidingQuestionsLabel: 'GUIDING QUESTIONS',
    sessionPasscodeLabel: 'SESSION CODE',
    sessionPasscodePlaceholder: 'Enter in-person session code',
    sessionPasscodeVerifyBtn: 'VERIFY CODE',
    sessionPasscodeVerified: 'In-person session verified',
    sessionPasscodeInvalid: 'Code does not match. Confirm the code with your session host.',
    youLabel: 'YOU',
    designerLabel: 'DESIGNER',
    orchestratorLabel: 'ORCHESTRATOR',
    journeyRailToggle: 'QUEST JOURNEY RAIL',
    retryBtn: 'RETRY',
    dismissBtn: 'DISMISS',
  },
} as const;

export function getModalityTag(modality: QuestModality, lang: Language): string {
  if (lang === 'ar') {
    switch (modality) {
      case 'independent':
        return '[تعلّم ذاتي]';
      case 'writing':
        return '[كتابة]';
      case 'in-person':
        return '[وجاهي]';
    }
  }
  switch (modality) {
    case 'independent':
      return '[INDEPENDENT]';
    case 'writing':
      return '[WRITING]';
    case 'in-person':
      return '[IN-PERSON]';
  }
}

export function getQuestStatusPill(
  status: QuestProgress['status'] | undefined,
  lang: Language
): string {
  const effective = status ?? 'not_started';
  if (lang === 'ar') {
    switch (effective) {
      case 'not_started':
        return 'مفتوحة';
      case 'in_progress':
        return 'قيد التقدّم';
      case 'needs_more_tutoring':
        return 'نواصل الشرح';
      case 'passed':
        return 'مُنجزة';
    }
  }
  switch (effective) {
    case 'not_started':
      return 'OPEN';
    case 'in_progress':
      return 'IN PROGRESS';
    case 'needs_more_tutoring':
      return 'KEEP EXPLORING';
    case 'passed':
      return 'PASSED';
  }
}

export function getPlacementLabel(placement: PlacementAxis, lang: Language): string {
  if (lang === 'ar') {
    switch (placement) {
      case 'what_why':
        return 'ماذا / لماذا';
      case 'how':
        return 'كيف';
      case 'apply':
        return 'تطبيق';
    }
  }
  switch (placement) {
    case 'what_why':
      return 'WHAT / WHY';
    case 'how':
      return 'HOW';
    case 'apply':
      return 'APPLY';
  }
}

export function getOutcomeLabel(outcome: OutcomeAxis, lang: Language): string {
  if (lang === 'ar') {
    switch (outcome) {
      case 'knowledge':
        return 'معرفة';
      case 'skills':
        return 'مهارات';
      case 'values':
        return 'قيم';
    }
  }
  switch (outcome) {
    case 'knowledge':
      return 'KNOWLEDGE';
    case 'skills':
      return 'SKILLS';
    case 'values':
      return 'VALUES';
  }
}

export function getVibeLabel(vibe: VibePreset, lang: Language): string {
  if (lang === 'ar') {
    switch (vibe) {
      case 'create_8bit':
        return 'أَنتِج 8-Bit';
      case 'executive_editorial':
        return 'مهني تحريري';
      case 'warm_studio':
        return 'استوديو دافئ';
      case 'playful_youth':
        return 'استكشافي مشوّق';
      case 'custom':
        return 'مخصّص';
    }
  }
  switch (vibe) {
    case 'create_8bit':
      return 'CREATE 8-BIT';
    case 'executive_editorial':
      return 'EXECUTIVE EDITORIAL';
    case 'warm_studio':
      return 'WARM STUDIO';
    case 'playful_youth':
      return 'PLAYFUL YOUTH';
    case 'custom':
      return 'CUSTOM';
  }
}
