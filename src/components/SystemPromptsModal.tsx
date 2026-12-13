import { useState } from 'react';
import { RotateCcw, X } from 'lucide-react';
import type { Language, SystemPromptConfig } from '../types/os';
import { UI_STRINGS } from '../i18n/translations';
import {
  MASTER_SYSTEM_INSTRUCTION,
  ORCHESTRATOR_SYSTEM_INSTRUCTION,
  TUTOR_SYSTEM_INSTRUCTION,
} from '../services/prompts';

interface SystemPromptsModalProps {
  language: Language;
  prompts: SystemPromptConfig;
  onSave: (next: SystemPromptConfig) => void;
  onClose: () => void;
}

type PromptTab = 'master' | 'orchestrator' | 'tutor';

export function SystemPromptsModal({
  language,
  prompts,
  onSave,
  onClose,
}: SystemPromptsModalProps) {
  const t = UI_STRINGS[language];
  const [activeTab, setActiveTab] = useState<PromptTab>('master');
  const [draft, setDraft] = useState<SystemPromptConfig>({ ...prompts });
  const [savedNotice, setSavedNotice] = useState(false);

  const currentText =
    activeTab === 'master'
      ? draft.masterPrompt
      : activeTab === 'orchestrator'
        ? draft.orchestratorPrompt
        : draft.tutorBasePrompt;

  const handleTextChange = (value: string) => {
    setSavedNotice(false);
    setDraft((prev) => {
      if (activeTab === 'master') return { ...prev, masterPrompt: value };
      if (activeTab === 'orchestrator') return { ...prev, orchestratorPrompt: value };
      return { ...prev, tutorBasePrompt: value };
    });
  };

  const handleResetActiveLayer = () => {
    setSavedNotice(false);
    setDraft((prev) => {
      if (activeTab === 'master') {
        return { ...prev, masterPrompt: MASTER_SYSTEM_INSTRUCTION };
      }
      if (activeTab === 'orchestrator') {
        return { ...prev, orchestratorPrompt: ORCHESTRATOR_SYSTEM_INSTRUCTION };
      }
      return { ...prev, tutorBasePrompt: TUTOR_SYSTEM_INSTRUCTION };
    });
  };

  const handleSave = () => {
    onSave(draft);
    setSavedNotice(true);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="system-prompts-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4 sm:p-8"
    >
      <div className="flex h-[86vh] w-full max-w-4xl flex-col border border-[#2A2A2A] bg-[#000000] text-white">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-[#1E1E1E] px-5 py-3.5">
          <h2
            id="system-prompts-modal-title"
            className={`text-sm font-semibold ${
              language === 'ar' ? 'font-display-ar text-base' : 'font-display-en tracking-wider'
            }`}
          >
            {t.promptModalTitle}
          </h2>
          <button
            id="close-system-prompts-modal-btn"
            type="button"
            onClick={onClose}
            aria-label={t.closeModal}
            className="border border-[#1E1E1E] p-1.5 text-[#888888] hover:border-white hover:text-white transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 3-Layer Tabs */}
        <div className="grid grid-cols-3 border-b border-[#1E1E1E] bg-[#0A0A0A]">
          {(
            [
              { id: 'master', label: t.tabMaster },
              { id: 'orchestrator', label: t.tabOrchestrator },
              { id: 'tutor', label: t.tabTutor },
            ] as const
          ).map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                id={`prompt-tab-${tab.id}`}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`border-e border-[#1E1E1E] last:border-e-0 px-3 py-3 text-xs font-medium transition-colors cursor-pointer ${
                  language === 'ar' ? 'font-display-ar' : 'font-display-en tracking-wide'
                } ${
                  isActive
                    ? 'bg-white text-black'
                    : 'bg-[#0A0A0A] text-[#888888] hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Prompt Buffer Editor */}
        <div className="flex-1 overflow-hidden p-4">
          <textarea
            id="system-prompt-layer-editor"
            dir="rtl"
            value={currentText}
            onChange={(e) => handleTextChange(e.target.value)}
            spellCheck={false}
            className="font-body-ar h-full w-full resize-none border border-[#1E1E1E] bg-[#050505] p-4 text-sm leading-relaxed text-white focus:border-white focus:outline-none"
          />
        </div>

        {/* Footer Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#1E1E1E] px-5 py-3.5">
          <button
            id="reset-prompt-layer-btn"
            type="button"
            onClick={handleResetActiveLayer}
            className="flex items-center gap-2 border border-[#2A2A2A] px-3 py-1.5 text-xs text-[#888888] hover:border-white hover:text-white transition-colors cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>{t.resetLayer}</span>
          </button>

          <div className="flex items-center gap-3">
            {savedNotice && (
              <span className="text-xs text-[#2AC167]">{t.promptsSavedToast}</span>
            )}
            <button
              id="cancel-prompts-modal-btn"
              type="button"
              onClick={onClose}
              className="border border-[#1E1E1E] px-3.5 py-1.5 text-xs text-[#888888] hover:border-white hover:text-white transition-colors cursor-pointer"
            >
              {t.closeModal}
            </button>
            <button
              id="save-system-prompts-btn"
              type="button"
              onClick={handleSave}
              className="border border-white bg-white px-4 py-1.5 text-xs font-semibold text-black hover:bg-black hover:text-white transition-colors cursor-pointer"
            >
              {t.savePrompts}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
