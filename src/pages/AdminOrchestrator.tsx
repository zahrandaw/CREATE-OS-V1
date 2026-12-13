import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent, KeyboardEvent } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  FileText,
  Image as ImageIcon,
  Mic,
  MicOff,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Paperclip,
  RotateCcw,
  SlidersHorizontal,
  Upload,
  X,
} from 'lucide-react';
import type {
  CreateOsSnapshot,
  Language,
  OrchestratorMessage,
  Program,
  Quest,
  StagedFileUpload,
  SystemPromptConfig,
} from '../types/os';
import {
  getModalityTag,
  getOutcomeLabel,
  getPlacementLabel,
  getVibeLabel,
  UI_STRINGS,
} from '../i18n/translations';
import { applyOrchestratorMutations, callOrchestratorTurn } from '../services/ai';
import { useVoiceInput } from '../hooks/useVoiceInput';
import { SystemPromptsModal } from '../components/SystemPromptsModal';

interface AdminOrchestratorProps {
  language: Language;
  program: Program;
  quests: Quest[];
  orchestratorMessages: OrchestratorMessage[];
  detectedGaps: string[];
  systemPrompts: SystemPromptConfig;
  onUpdateFromOrchestrator: (payload: {
    program: Program;
    quests: Quest[];
    orchestratorMessages: OrchestratorMessage[];
    detectedGaps: string[];
    didCreateNewProgram: boolean;
  }) => void;
  onSaveSystemPrompts: (next: SystemPromptConfig) => void;
  onResetMember: () => void;
  onExportSnapshot: () => void;
  onImportSnapshot: (imported: Partial<CreateOsSnapshot>) => void;
}

async function readFileToStagedUpload(file: File): Promise<StagedFileUpload> {
  const id = `asset-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const lowerName = file.name.toLowerCase();
  const isSvg = file.type === 'image/svg+xml' || lowerName.endsWith('.svg');
  const isRasterImage =
    file.type === 'image/png' ||
    file.type === 'image/jpeg' ||
    file.type === 'image/webp' ||
    lowerName.endsWith('.png') ||
    lowerName.endsWith('.jpg') ||
    lowerName.endsWith('.jpeg') ||
    lowerName.endsWith('.webp');
  const isPdf = file.type === 'application/pdf' || lowerName.endsWith('.pdf');

  const readAsDataUrl = (f: File) =>
    new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error(`Failed to read ${f.name}`));
      reader.readAsDataURL(f);
    });

  const readAsText = (f: File) =>
    new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error(`Failed to read ${f.name}`));
      reader.readAsText(f);
    });

  if (isSvg) {
    const [dataUrl, svgText] = await Promise.all([readAsDataUrl(file), readAsText(file)]);
    return {
      id,
      name: file.name,
      mimeType: 'image/svg+xml',
      kind: 'logo',
      dataUrl,
      textContent: svgText,
    };
  }

  if (isRasterImage) {
    const dataUrl = await readAsDataUrl(file);
    const base64Data = dataUrl.includes(',') ? dataUrl.split(',')[1] : '';
    const mimeType = file.type || 'image/png';
    return {
      id,
      name: file.name,
      mimeType,
      kind: 'logo',
      dataUrl,
      base64Data,
    };
  }

  if (isPdf) {
    const dataUrl = await readAsDataUrl(file);
    const base64Data = dataUrl.includes(',') ? dataUrl.split(',')[1] : '';
    return {
      id,
      name: file.name,
      mimeType: 'application/pdf',
      kind: 'document',
      base64Data,
    };
  }

  // Plain text / Markdown / JSON
  const textContent = await readAsText(file);
  return {
    id,
    name: file.name,
    mimeType: file.type || 'text/plain',
    kind: 'document',
    textContent,
  };
}

export function AdminOrchestrator({
  language,
  program,
  quests,
  orchestratorMessages,
  detectedGaps,
  systemPrompts,
  onUpdateFromOrchestrator,
  onSaveSystemPrompts,
  onResetMember,
  onExportSnapshot,
  onImportSnapshot,
}: AdminOrchestratorProps) {
  const t = UI_STRINGS[language];
  const [inputText, setInputText] = useState('');
  const [stagedFiles, setStagedFiles] = useState<StagedFileUpload[]>([]);
  const [isSending, setIsSending] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [lastFailedSubmission, setLastFailedSubmission] = useState<{
    text: string;
    files: StagedFileUpload[];
  } | null>(null);
  const [isBlueprintOpen, setIsBlueprintOpen] = useState(true);
  const [inspectedQuestId, setInspectedQuestId] = useState<string | null>(null);
  const [isPromptsModalOpen, setIsPromptsModalOpen] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [resetFeedback, setResetFeedback] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const streamEndRef = useRef<HTMLDivElement | null>(null);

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

  useEffect(() => {
    streamEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [orchestratorMessages.length, isSending]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [inputText]);

  const sortedLevels = useMemo(
    () => [...program.levels].sort((a, b) => a.order - b.order),
    [program.levels]
  );

  // Compute 5-Pillar Live Metrics
  const blueprintMetrics = useMemo(() => {
    const totalMinutes = quests.reduce((sum, q) => sum + q.estimatedMinutes, 0);
    const totalHours = Number((totalMinutes / 60).toFixed(1));
    const publishedQuests = quests.filter((q) => q.status === 'published');

    const placementCounts = {
      what_why: quests.filter((q) => q.placement === 'what_why').length,
      how: quests.filter((q) => q.placement === 'how').length,
      apply: quests.filter((q) => q.placement === 'apply').length,
    };

    const outcomeCounts = {
      knowledge: quests.filter((q) => q.outcomeFocus.includes('knowledge')).length,
      skills: quests.filter((q) => q.outcomeFocus.includes('skills')).length,
      values: quests.filter((q) => q.outcomeFocus.includes('values')).length,
    };

    const modalityCounts = {
      independent: quests.filter((q) => q.modality === 'independent').length,
      writing: quests.filter((q) => q.modality === 'writing').length,
      inPerson: quests.filter((q) => q.modality === 'in-person').length,
    };

    // Token threshold check across populated levels
    let cumulativeOffered = 0;
    const tokenMathWarnings: string[] = [];
    for (let i = 0; i < sortedLevels.length - 1; i += 1) {
      const lvl = sortedLevels[i];
      const nextLvl = sortedLevels[i + 1];
      const lvlTokens = quests
        .filter((q) => q.levelId === lvl.id && q.status === 'published')
        .reduce((acc, q) => acc + q.tokenReward, 0);
      cumulativeOffered += lvlTokens;
      const nextLevelHasQuests = quests.some((q) => q.levelId === nextLvl.id);
      if (
        (lvlTokens > 0 || nextLevelHasQuests) &&
        cumulativeOffered < nextLvl.tokensRequired
      ) {
        tokenMathWarnings.push(
          language === 'ar'
            ? `مجموع التوكنز حتى ${lvl.code} (${cumulativeOffered}) أقل من عتبة فتح ${nextLvl.code} (${nextLvl.tokensRequired}).`
            : `Cumulative tokens through ${lvl.code} (${cumulativeOffered}) is below ${nextLvl.code} unlock threshold (${nextLvl.tokensRequired}).`
        );
      }
    }

    const pillar1Ready = Boolean(
      program.name.trim() && program.thesis.trim() && program.targetAudience.trim()
    );
    const pillar2Ready = Boolean(
      program.branding.vibePreset && program.tokenName.trim()
    );
    const pillar3Ready = quests.length > 0 && tokenMathWarnings.length === 0;
    const pillar4Ready =
      quests.length >= 2 &&
      outcomeCounts.knowledge > 0 &&
      (outcomeCounts.skills > 0 || outcomeCounts.values > 0);
    const pillar5Ready = program.status === 'live' && publishedQuests.length > 0;

    return {
      totalHours,
      publishedCount: publishedQuests.length,
      placementCounts,
      outcomeCounts,
      modalityCounts,
      tokenMathWarnings,
      pillar1Ready,
      pillar2Ready,
      pillar3Ready,
      pillar4Ready,
      pillar5Ready,
    };
  }, [language, program, quests, sortedLevels]);

  const combinedGaps = useMemo(() => {
    const merged = [...detectedGaps];
    for (const warn of blueprintMetrics.tokenMathWarnings) {
      if (!merged.includes(warn)) {
        merged.push(warn);
      }
    }
    return merged;
  }, [blueprintMetrics.tokenMathWarnings, detectedGaps]);

  const handleStageFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    try {
      const processed = await Promise.all(
        Array.from(fileList).map((f) => readFileToStagedUpload(f))
      );
      setStagedFiles((prev) => [...prev, ...processed]);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'تعذر قراءة الملف المرفوع.'
      );
    }
  };

  const handleFileInputChange = async (e: ChangeEvent<HTMLInputElement>) => {
    await handleStageFiles(e.target.files);
    e.target.value = '';
  };

  const handleDrop = async (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    setIsDraggingOver(false);
    await handleStageFiles(e.dataTransfer.files);
  };

  const executeSend = async (textToSend: string, filesToSend: StagedFileUpload[]) => {
    if ((!textToSend.trim() && filesToSend.length === 0) || isSending) return;

    setErrorBanner(null);
    setLastFailedSubmission(null);
    setIsSending(true);

    const designerMessage: OrchestratorMessage = {
      id: `msg-${Date.now()}-d`,
      role: 'designer',
      content:
        textToSend.trim() ||
        filesToSend.map((f) => f.name).join(' · '),
      timestamp: new Date().toISOString(),
      attachments:
        filesToSend.length > 0
          ? filesToSend.map((f) => ({
              id: f.id,
              name: f.name,
              mimeType: f.mimeType,
              kind: f.kind,
              dataUrl: f.dataUrl,
            }))
          : undefined,
    };

    const interimMessages = [...orchestratorMessages, designerMessage];

    try {
      const aiResult = await callOrchestratorTurn({
        userMessage: textToSend,
        stagedFiles: filesToSend,
        history: orchestratorMessages,
        program,
        quests,
        systemPrompts,
      });

      const { nextProgram, nextQuests, summaries, didCreateNewProgram } =
        applyOrchestratorMutations({
          program,
          quests,
          mutations: aiResult.mutations,
          newlyUploadedFiles: filesToSend,
          lang: language,
        });

      const orchestratorReply: OrchestratorMessage = {
        id: `msg-${Date.now()}-o`,
        role: 'orchestrator',
        content: aiResult.reply,
        timestamp: new Date().toISOString(),
        mutationsSummary: summaries.length > 0 ? summaries : undefined,
      };

      onUpdateFromOrchestrator({
        program: nextProgram,
        quests: nextQuests,
        orchestratorMessages: [...interimMessages, orchestratorReply],
        detectedGaps: aiResult.detectedGaps,
        didCreateNewProgram,
      });

      setInputText('');
      setStagedFiles([]);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unexpected Orchestrator error';
      setErrorBanner(msg);
      setLastFailedSubmission({ text: textToSend, files: filesToSend });
    } finally {
      setIsSending(false);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void executeSend(inputText, stagedFiles);
    }
  };

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Partial<CreateOsSnapshot>;
      if (!parsed.program || !Array.isArray(parsed.quests)) {
        throw new Error(
          language === 'ar'
            ? 'ملف JSON غير صالح لبنية CREATE OS.'
            : 'Invalid CREATE OS JSON snapshot.'
        );
      }
      onImportSnapshot(parsed);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Failed to import JSON snapshot.'
      );
    }
  };

  const handleResetMemberClick = () => {
    onResetMember();
    setResetFeedback(true);
    window.setTimeout(() => setResetFeedback(false), 2600);
  };

  const handleEditQuestPrompt = (quest: Quest) => {
    const promptLine =
      language === 'ar'
        ? `${t.editQuestPromptPrefix} «${quest.title}»: `
        : `${t.editQuestPromptPrefix} "${quest.title}": `;
    setInputText(promptLine);
    textareaRef.current?.focus();
  };

  return (
    <div className="flex h-[calc(100vh-53px)] w-full overflow-hidden bg-[#000000] text-[#FFFFFF]">
      {/* MAIN ORCHESTRATOR STREAM (70% when Blueprint open, 100% when collapsed) */}
      <main
        onDragOver={(e) => {
          e.preventDefault();
          setIsDraggingOver(true);
        }}
        onDragLeave={() => setIsDraggingOver(false)}
        onDrop={(e) => void handleDrop(e)}
        className={`relative flex h-full flex-col transition-all duration-150 ${
          isBlueprintOpen ? 'w-full lg:w-[68%] xl:w-[70%]' : 'w-full'
        }`}
      >
        {/* Drag-and-drop overlay */}
        {isDraggingOver && (
          <div className="pointer-events-none absolute inset-3 z-30 flex items-center justify-center border border-dashed border-white bg-black/95">
            <p
              className={`text-sm ${
                language === 'ar' ? 'font-display-ar text-base' : 'font-display-en tracking-wide'
              }`}
            >
              {t.dropFilesHere}
            </p>
          </div>
        )}

        {/* Top Strip inside Main Area */}
        <div className="flex items-center justify-between border-b border-[#1E1E1E] px-5 py-2.5">
          <div className="flex items-center gap-3">
            <h1
              className={`text-xs font-semibold uppercase ${
                language === 'ar'
                  ? 'font-display-ar text-sm tracking-normal'
                  : 'font-display-en tracking-[0.16em]'
              }`}
            >
              {t.orchestratorLabel}
            </h1>
            <span className="text-[#333333]" aria-hidden="true">
              /
            </span>
            <span className="text-xs text-[#888888]">
              {language === 'ar'
                ? program.name
                : program.nameEn || program.name}
            </span>
          </div>

          <button
            id="toggle-blueprint-drawer-btn"
            type="button"
            onClick={() => setIsBlueprintOpen((prev) => !prev)}
            className="flex items-center gap-1.5 border border-[#1E1E1E] px-2.5 py-1 text-xs text-[#888888] hover:border-white hover:text-white transition-colors cursor-pointer"
          >
            {isBlueprintOpen ? (
              <>
                {language === 'ar' ? (
                  <PanelLeftClose className="h-3.5 w-3.5" />
                ) : (
                  <PanelRightClose className="h-3.5 w-3.5" />
                )}
                <span>{t.toggleBlueprintHide}</span>
              </>
            ) : (
              <>
                {language === 'ar' ? (
                  <PanelLeftOpen className="h-3.5 w-3.5" />
                ) : (
                  <PanelRightOpen className="h-3.5 w-3.5" />
                )}
                <span>{t.toggleBlueprintShow}</span>
              </>
            )}
          </button>
        </div>

        {/* Conversation Stream */}
        <div className="flex-1 overflow-y-auto px-5 py-6 sm:px-10">
          <div className="mx-auto flex max-w-3xl flex-col gap-6">
            {/* Opening Orchestrator Prompt Line */}
            <article className="border-s-2 border-white ps-4 py-1">
              <div className="mb-1.5 text-[11px] text-[#888888]">
                {t.orchestratorLabel}
              </div>
              <p
                className={`text-lg sm:text-xl font-medium text-white ${
                  language === 'ar' ? 'font-display-ar' : 'font-display-en'
                }`}
              >
                {t.orchestratorOpening}
              </p>
            </article>

            {/* Live Conversation Turns */}
            {orchestratorMessages.map((msg) => {
              const isDesigner = msg.role === 'designer';
              return (
                <article
                  key={msg.id}
                  className={`border-s-2 ps-4 py-1 ${
                    isDesigner ? 'border-[#3A3A3A]' : 'border-white'
                  }`}
                >
                  <div className="mb-1.5 flex items-center gap-2 text-[11px] text-[#888888]">
                    <span>
                      {isDesigner ? t.designerLabel : t.orchestratorLabel}
                    </span>
                  </div>

                  {msg.attachments && msg.attachments.length > 0 && (
                    <div className="mb-2.5 flex flex-wrap gap-2">
                      {msg.attachments.map((att) => (
                        <div
                          key={att.id}
                          className="flex items-center gap-2 border border-[#1E1E1E] bg-[#0A0A0A] px-2.5 py-1 text-xs text-[#CCCCCC]"
                        >
                          {att.kind === 'logo' && att.dataUrl ? (
                            <img
                              src={att.dataUrl}
                              alt={att.name}
                              className="h-4 w-4 object-contain"
                            />
                          ) : att.kind === 'logo' ? (
                            <ImageIcon className="h-3.5 w-3.5 text-[#888888]" />
                          ) : (
                            <FileText className="h-3.5 w-3.5 text-[#888888]" />
                          )}
                          <span dir="ltr" className="font-mono-en text-[11px]">
                            {att.name}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="whitespace-pre-wrap text-sm sm:text-[15px] leading-relaxed text-[#F2F2F2]">
                    {msg.content}
                  </div>

                  {msg.mutationsSummary && msg.mutationsSummary.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {msg.mutationsSummary.map((summary, idx) => (
                        <span
                          key={`${msg.id}-mut-${idx}`}
                          className="inline-flex items-center gap-1.5 border border-[#262626] bg-[#0A0A0A] px-2.5 py-1 text-[11px] text-[#B8B8B8]"
                        >
                          <Check className="h-3 w-3 text-[#2AC167]" />
                          <span>{summary}</span>
                        </span>
                      ))}
                    </div>
                  )}
                </article>
              );
            })}

            {isSending && (
              <div
                aria-live="polite"
                className="border-s-2 border-white ps-4 py-1 text-sm text-[#888888]"
              >
                <div className="mb-1 text-[11px]">{t.orchestratorLabel}</div>
                <span dir="ltr" className="font-mono-en tracking-widest">
                  ...
                </span>
              </div>
            )}

            {errorBanner && (
              <div
                role="alert"
                className="border border-[#E2832A] bg-[#0A0A0A] p-4 text-xs text-white"
              >
                <p className="leading-relaxed text-[#F2F2F2]">{errorBanner}</p>
                <div className="mt-3 flex items-center gap-2">
                  {lastFailedSubmission && (
                    <button
                      id="admin-retry-gemini-btn"
                      type="button"
                      onClick={() =>
                        void executeSend(
                          lastFailedSubmission.text,
                          lastFailedSubmission.files
                        )
                      }
                      className="border border-white bg-white px-3 py-1 text-xs font-semibold text-black hover:bg-black hover:text-white transition-colors cursor-pointer"
                    >
                      {t.retryBtn}
                    </button>
                  )}
                  <button
                    id="admin-dismiss-error-btn"
                    type="button"
                    onClick={() => setErrorBanner(null)}
                    className="border border-[#2A2A2A] px-3 py-1 text-xs text-[#888888] hover:border-white hover:text-white transition-colors cursor-pointer"
                  >
                    {t.dismissBtn}
                  </button>
                </div>
              </div>
            )}

            <div ref={streamEndRef} />
          </div>
        </div>

        {/* Bottom Conversational Prompt Bar (Zero Forms) */}
        <div className="border-t border-[#1E1E1E] bg-[#050505] px-4 py-3.5 sm:px-8">
          <div className="mx-auto max-w-3xl">
            {/* Staged files row */}
            {stagedFiles.length > 0 && (
              <div className="mb-2.5 flex flex-wrap gap-2">
                {stagedFiles.map((sf) => (
                  <div
                    key={sf.id}
                    className="flex items-center gap-2 border border-[#2A2A2A] bg-[#0A0A0A] px-2.5 py-1 text-xs text-white"
                  >
                    {sf.kind === 'logo' && sf.dataUrl ? (
                      <img
                        src={sf.dataUrl}
                        alt={sf.name}
                        className="h-4 w-4 object-contain"
                      />
                    ) : (
                      <FileText className="h-3.5 w-3.5 text-[#888888]" />
                    )}
                    <span dir="ltr" className="font-mono-en text-[11px]">
                      {sf.name}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setStagedFiles((prev) =>
                          prev.filter((item) => item.id !== sf.id)
                        )
                      }
                      aria-label={`Remove ${sf.name}`}
                      className="text-[#888888] hover:text-white cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="border border-[#262626] bg-[#000000] focus-within:border-white transition-colors">
              <textarea
                ref={textareaRef}
                id="admin-orchestrator-input"
                rows={2}
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={t.orchestratorPlaceholder}
                disabled={isSending}
                className="w-full resize-none bg-transparent px-3.5 pt-3 pb-2 text-sm text-white placeholder-[#666666] focus:outline-none"
              />

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#141414] px-2.5 py-2">
                <div className="flex items-center gap-1.5">
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept="image/png,image/jpeg,image/svg+xml,image/webp,.pdf,.txt,.md,.json"
                    onChange={(e) => void handleFileInputChange(e)}
                    className="hidden"
                  />
                  <button
                    id="admin-upload-btn"
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isSending}
                    className="flex items-center gap-1.5 border border-[#1E1E1E] px-2.5 py-1 text-xs text-[#BBBBBB] hover:border-white hover:text-white transition-colors cursor-pointer"
                  >
                    <Paperclip className="h-3.5 w-3.5" />
                    <span>{t.uploadBtn}</span>
                  </button>

                  {/* Voice Dictation [MIC] + [AR / EN] toggle */}
                  <div className="flex items-center">
                    <button
                      id="admin-mic-btn"
                      type="button"
                      onClick={toggleListening}
                      disabled={!voiceSupported || isSending}
                      title={
                        !voiceSupported
                          ? t.voiceUnsupported
                          : isListening
                            ? t.voiceStopAria
                            : t.voiceStartAria
                      }
                      aria-label={isListening ? t.voiceStopAria : t.voiceStartAria}
                      className={`flex items-center gap-1.5 border px-2.5 py-1 text-xs transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                        isListening
                          ? 'border-white bg-white text-black'
                          : 'border-[#1E1E1E] text-[#BBBBBB] hover:border-white hover:text-white'
                      }`}
                    >
                      {isListening ? (
                        <MicOff className="h-3.5 w-3.5" />
                      ) : (
                        <Mic className="h-3.5 w-3.5" />
                      )}
                      {isListening && <span>{t.voiceListening}</span>}
                    </button>
                    <button
                      id="admin-voice-lang-btn"
                      type="button"
                      onClick={toggleVoiceLang}
                      disabled={!voiceSupported || isSending}
                      className="border border-s-0 border-[#1E1E1E] px-2 py-1 text-[11px] text-[#888888] hover:border-white hover:text-white transition-colors cursor-pointer disabled:opacity-40"
                    >
                      <span dir="ltr" className="font-mono-en uppercase">
                        {voiceLang === 'ar' ? 'AR' : 'EN'}
                      </span>
                    </button>
                  </div>
                </div>

                <button
                  id="admin-send-btn"
                  type="button"
                  disabled={
                    isSending || (!inputText.trim() && stagedFiles.length === 0)
                  }
                  onClick={() => void executeSend(inputText, stagedFiles)}
                  className={`border border-white bg-white px-4 py-1 text-xs font-semibold text-black transition-colors hover:bg-black hover:text-white cursor-pointer disabled:border-[#262626] disabled:bg-[#111111] disabled:text-[#555555] disabled:cursor-not-allowed ${
                    language === 'ar' ? 'font-display-ar' : 'font-display-en tracking-wider'
                  }`}
                >
                  {t.sendBtn}
                </button>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* LIVE PROGRAM BLUEPRINT SIDE DRAWER (30%, Collapsible) */}
      {isBlueprintOpen && (
        <aside
          aria-label={t.blueprintTitle}
          className="fixed inset-y-[53px] end-0 z-30 flex w-full max-w-md flex-col border-s border-[#1E1E1E] bg-[#060606] lg:static lg:inset-auto lg:w-[32%] xl:w-[30%] lg:max-w-none"
        >
          {/* Drawer Header */}
          <div className="flex items-center justify-between border-b border-[#1E1E1E] px-4 py-2.5">
            <h2
              className={`text-xs font-semibold ${
                language === 'ar'
                  ? 'font-display-ar text-sm'
                  : 'font-display-en tracking-[0.14em]'
              }`}
            >
              {t.blueprintTitle}
            </h2>
            <div className="flex items-center gap-2">
              <span
                className={`border px-2 py-0.5 text-[10px] ${
                  program.status === 'live'
                    ? 'border-[#2AC167] text-[#2AC167]'
                    : 'border-[#888888] text-[#888888]'
                }`}
              >
                {program.status === 'live' ? t.programLive : t.programBuilding}
              </span>
              <button
                type="button"
                onClick={() => setIsBlueprintOpen(false)}
                className="border border-[#1E1E1E] p-1 text-[#888888] hover:text-white lg:hidden cursor-pointer"
                aria-label={t.toggleBlueprintHide}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Scrollable Blueprint Sections */}
          <div className="flex-1 overflow-y-auto divide-y divide-[#1E1E1E]">
            {/* Program Identity & Vibe Summary */}
            <section className="p-4 space-y-2.5">
              <div className="flex items-center gap-3">
                {program.branding.logoDataUrl && (
                  <img
                    src={program.branding.logoDataUrl}
                    alt={program.name}
                    className="h-9 w-9 border border-[#1E1E1E] bg-[#000000] object-contain p-1"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <div className="font-display-ar truncate text-sm font-bold text-white">
                    {language === 'ar'
                      ? program.name
                      : program.nameEn || program.name}
                  </div>
                  <div className="truncate text-[11px] text-[#888888]">
                    {getVibeLabel(program.branding.vibePreset, language)} ·{' '}
                    {program.tokenName}
                  </div>
                </div>
                {/* Live Vibe Swatch Strip */}
                <div
                  className="flex items-center border border-[#2A2A2A]"
                  title="Member View Palette"
                >
                  <span
                    className="h-4 w-4"
                    style={{ backgroundColor: program.branding.backgroundColor }}
                  />
                  <span
                    className="h-4 w-4"
                    style={{ backgroundColor: program.branding.surfaceColor }}
                  />
                  <span
                    className="h-4 w-4"
                    style={{ backgroundColor: program.branding.primaryAccent }}
                  />
                </div>
              </div>
              {program.thesis && (
                <p className="text-xs leading-relaxed text-[#A3A3A3]">
                  {program.thesis}
                </p>
              )}
            </section>

            {/* 1. 5-Pillar Completeness Checklist */}
            <section className="p-4 space-y-2.5">
              <h3 className="text-[11px] font-semibold text-[#888888] uppercase">
                {t.pillarsHeading}
              </h3>
              <ul className="space-y-1.5 text-xs">
                {[
                  {
                    label: t.pillar1,
                    ok: blueprintMetrics.pillar1Ready,
                    meta: program.targetAudience ? '✓' : '—',
                  },
                  {
                    label: t.pillar2,
                    ok: blueprintMetrics.pillar2Ready,
                    meta: program.branding.logoDataUrl ? 'LOGO' : program.branding.vibePreset,
                  },
                  {
                    label: t.pillar3,
                    ok: blueprintMetrics.pillar3Ready,
                    meta: `${blueprintMetrics.totalHours}/${program.targetTotalHours} ${t.hoursUnit}`,
                  },
                  {
                    label: t.pillar4,
                    ok: blueprintMetrics.pillar4Ready,
                    meta: `${blueprintMetrics.placementCounts.what_why}/${blueprintMetrics.placementCounts.how}/${blueprintMetrics.placementCounts.apply}`,
                  },
                  {
                    label: t.pillar5,
                    ok: blueprintMetrics.pillar5Ready,
                    meta: `${blueprintMetrics.publishedCount}/${quests.length}`,
                  },
                ].map((item) => (
                  <li
                    key={item.label}
                    className="flex items-center justify-between gap-2 border border-[#171717] bg-[#0A0A0A] px-2.5 py-1.5"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-block h-2 w-2 ${
                          item.ok ? 'bg-[#2AC167]' : 'bg-[#444444]'
                        }`}
                      />
                      <span className="text-[#E5E5E5]">{item.label}</span>
                    </div>
                    <span
                      dir="ltr"
                      className="font-mono-en text-[10px] text-[#888888]"
                    >
                      {item.meta}
                    </span>
                  </li>
                ))}
              </ul>

              {/* Three-Axis Micro Breakdown */}
              {quests.length > 0 && (
                <div className="grid grid-cols-3 gap-1.5 pt-1 text-[10px] text-[#888888]">
                  <div className="border border-[#171717] p-1.5">
                    <div className="text-white">
                      {getOutcomeLabel('knowledge', language)}:{' '}
                      {blueprintMetrics.outcomeCounts.knowledge}
                    </div>
                    <div>
                      {getOutcomeLabel('skills', language)}:{' '}
                      {blueprintMetrics.outcomeCounts.skills}
                    </div>
                    <div>
                      {getOutcomeLabel('values', language)}:{' '}
                      {blueprintMetrics.outcomeCounts.values}
                    </div>
                  </div>
                  <div className="border border-[#171717] p-1.5">
                    <div className="text-white">
                      {getPlacementLabel('what_why', language)}:{' '}
                      {blueprintMetrics.placementCounts.what_why}
                    </div>
                    <div>
                      {getPlacementLabel('how', language)}:{' '}
                      {blueprintMetrics.placementCounts.how}
                    </div>
                    <div>
                      {getPlacementLabel('apply', language)}:{' '}
                      {blueprintMetrics.placementCounts.apply}
                    </div>
                  </div>
                  <div className="border border-[#171717] p-1.5">
                    <div className="text-white">
                      {getModalityTag('independent', language)}:{' '}
                      {blueprintMetrics.modalityCounts.independent}
                    </div>
                    <div>
                      {getModalityTag('writing', language)}:{' '}
                      {blueprintMetrics.modalityCounts.writing}
                    </div>
                    <div>
                      {getModalityTag('in-person', language)}:{' '}
                      {blueprintMetrics.modalityCounts.inPerson}
                    </div>
                  </div>
                </div>
              )}
            </section>

            {/* 2. Active Detected Gaps Box */}
            <section className="p-4 space-y-2">
              <h3 className="text-[11px] font-semibold text-[#888888] uppercase">
                {t.gapsHeading}
              </h3>
              {combinedGaps.length === 0 ? (
                <p className="text-xs text-[#666666]">{t.noGaps}</p>
              ) : (
                <ul className="space-y-1.5">
                  {combinedGaps.map((gap, idx) => (
                    <li key={`gap-${idx}`}>
                      <button
                        type="button"
                        onClick={() => {
                          setInputText(
                            language === 'ar'
                              ? `لنعالج هذه الفجوة الآن: ${gap}`
                              : `Let's address this gap now: ${gap}`
                          );
                          textareaRef.current?.focus();
                        }}
                        className="w-full border border-[#2D2215] bg-[#0F0B07] px-2.5 py-2 text-start text-xs leading-relaxed text-[#E8B04A] hover:border-[#E8B04A] transition-colors cursor-pointer"
                      >
                        {gap}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* 3. Live Quests Tree Grouped by Level */}
            <section className="p-4 space-y-3">
              <h3 className="text-[11px] font-semibold text-[#888888] uppercase">
                {t.questsTreeHeading}
              </h3>
              <div className="space-y-2.5">
                {sortedLevels.map((lvl) => {
                  const levelQuests = quests
                    .filter((q) => q.levelId === lvl.id)
                    .sort((a, b) => a.order - b.order);
                  const levelTokensSum = levelQuests.reduce(
                    (acc, q) => acc + q.tokenReward,
                    0
                  );

                  return (
                    <div
                      key={lvl.id}
                      className="border border-[#1A1A1A] bg-[#0A0A0A]"
                    >
                      <div className="flex items-center justify-between border-b border-[#141414] px-2.5 py-2">
                        <div className="flex items-center gap-2">
                          <span
                            className="inline-block h-2.5 w-2.5 shrink-0"
                            style={{ backgroundColor: lvl.accentColor }}
                          />
                          <span
                            dir="ltr"
                            className="font-pixel text-[9px] text-white"
                          >
                            {lvl.code}
                          </span>
                          <span className="text-xs font-medium text-[#E5E5E5]">
                            {language === 'ar' ? lvl.titleAr : lvl.titleEn}
                          </span>
                        </div>
                        <span
                          dir="ltr"
                          className="font-mono-en text-[10px] text-[#888888]"
                        >
                          +{levelTokensSum} / {lvl.tokensRequired}
                        </span>
                      </div>

                      {levelQuests.length === 0 ? (
                        <div className="px-2.5 py-2 text-[11px] text-[#555555]">
                          {t.noQuestsInLevelAdmin}
                        </div>
                      ) : (
                        <div className="divide-y divide-[#141414]">
                          {levelQuests.map((quest) => {
                            const isExpanded = inspectedQuestId === quest.id;
                            return (
                              <div key={quest.id} className="px-2.5 py-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setInspectedQuestId(
                                      isExpanded ? null : quest.id
                                    )
                                  }
                                  className="flex w-full items-start justify-between gap-2 text-start cursor-pointer"
                                >
                                  <div className="space-y-1">
                                    <div className="text-xs font-medium text-white">
                                      {quest.title}
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-[#888888]">
                                      <span>
                                        {getModalityTag(quest.modality, language)}
                                      </span>
                                      <span>·</span>
                                      <span>
                                        {getPlacementLabel(
                                          quest.placement,
                                          language
                                        )}
                                      </span>
                                      <span>·</span>
                                      <span dir="ltr" className="font-mono-en">
                                        +{quest.tokenReward}
                                      </span>
                                      <span>·</span>
                                      <span
                                        className={
                                          quest.status === 'published'
                                            ? 'text-[#2AC167]'
                                            : 'text-[#E8B04A]'
                                        }
                                      >
                                        {quest.status === 'published'
                                          ? t.statusPublished
                                          : t.statusDraft}
                                      </span>
                                    </div>
                                  </div>
                                  {isExpanded ? (
                                    <ChevronUp className="h-3.5 w-3.5 shrink-0 text-[#888888]" />
                                  ) : (
                                    <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#888888]" />
                                  )}
                                </button>

                                {isExpanded && (
                                  <div className="mt-2.5 space-y-2 border-t border-[#1A1A1A] pt-2.5 text-[11px] text-[#BDBDBD]">
                                    <div>
                                      <div className="font-semibold text-white">
                                        {t.inspectBrief}
                                      </div>
                                      <p className="mt-0.5 leading-relaxed">
                                        {quest.brief}
                                      </p>
                                    </div>

                                    {quest.guidingQuestions.length > 0 && (
                                      <div>
                                        <div className="font-semibold text-white">
                                          {t.inspectQuestions}
                                        </div>
                                        <ul className="mt-0.5 list-disc ps-4 space-y-0.5">
                                          {quest.guidingQuestions.map((gq, i) => (
                                            <li key={i}>{gq}</li>
                                          ))}
                                        </ul>
                                      </div>
                                    )}

                                    {quest.passCriteria.length > 0 && (
                                      <div>
                                        <div className="font-semibold text-white">
                                          {t.inspectCriteria}
                                        </div>
                                        <ul className="mt-0.5 list-disc ps-4 space-y-0.5">
                                          {quest.passCriteria.map((pc, i) => (
                                            <li key={i}>{pc}</li>
                                          ))}
                                        </ul>
                                      </div>
                                    )}

                                    {quest.tutorInstructions && (
                                      <div>
                                        <div className="font-semibold text-white">
                                          {t.inspectTutorNotes}
                                        </div>
                                        <p className="mt-0.5 leading-relaxed">
                                          {quest.tutorInstructions}
                                        </p>
                                      </div>
                                    )}

                                    <button
                                      type="button"
                                      onClick={() => handleEditQuestPrompt(quest)}
                                      className="mt-1 w-full border border-[#2A2A2A] bg-black px-2.5 py-1.5 text-center text-xs text-white hover:border-white transition-colors cursor-pointer"
                                    >
                                      {t.editWithOrchestrator}
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          </div>

          {/* 4. Bottom Admin Utilities Bar */}
          <div className="border-t border-[#1E1E1E] bg-[#030303] p-3 space-y-2">
            {resetFeedback && (
              <div className="border border-[#2AC167] px-2.5 py-1 text-center text-[11px] text-[#2AC167]">
                {t.resetMemberDone}
              </div>
            )}
            <div className="grid grid-cols-2 gap-1.5">
              <button
                id="admin-system-prompts-btn"
                type="button"
                onClick={() => setIsPromptsModalOpen(true)}
                className="flex items-center justify-center gap-1.5 border border-[#1E1E1E] px-2 py-1.5 text-[11px] text-[#CCCCCC] hover:border-white hover:text-white transition-colors cursor-pointer"
              >
                <SlidersHorizontal className="h-3 w-3" />
                <span>{t.systemPromptsBtn}</span>
              </button>

              <button
                id="admin-reset-member-btn"
                type="button"
                onClick={handleResetMemberClick}
                className="flex items-center justify-center gap-1.5 border border-[#1E1E1E] px-2 py-1.5 text-[11px] text-[#CCCCCC] hover:border-white hover:text-white transition-colors cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                <span>{t.resetMemberBtn}</span>
              </button>

              <button
                id="admin-export-btn"
                type="button"
                onClick={onExportSnapshot}
                className="flex items-center justify-center gap-1.5 border border-[#1E1E1E] px-2 py-1.5 text-[11px] text-[#CCCCCC] hover:border-white hover:text-white transition-colors cursor-pointer"
              >
                <Download className="h-3 w-3" />
                <span>{t.exportBtn}</span>
              </button>

              <input
                ref={importInputRef}
                type="file"
                accept="application/json,.json"
                onChange={(e) => void handleImportFile(e)}
                className="hidden"
              />
              <button
                id="admin-import-btn"
                type="button"
                onClick={() => importInputRef.current?.click()}
                className="flex items-center justify-center gap-1.5 border border-[#1E1E1E] px-2 py-1.5 text-[11px] text-[#CCCCCC] hover:border-white hover:text-white transition-colors cursor-pointer"
              >
                <Upload className="h-3 w-3" />
                <span>{t.importBtn}</span>
              </button>
            </div>
          </div>
        </aside>
      )}

      {isPromptsModalOpen && (
        <SystemPromptsModal
          language={language}
          prompts={systemPrompts}
          onSave={onSaveSystemPrompts}
          onClose={() => setIsPromptsModalOpen(false)}
        />
      )}
    </div>
  );
}
