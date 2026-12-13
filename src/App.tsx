import { useCallback, useEffect, useState } from 'react';
import type {
  CommunityPulse,
  CreateOsSnapshot,
  MemberState,
  OrchestratorMessage,
  Program,
  Quest,
  SurfaceMode,
  SystemPromptConfig,
} from './types/os';
import {
  createDefaultSnapshot,
  createFreshMemberState,
  storage,
} from './services/storage';
import {
  incrementCommunityPulse,
  loadCommunityPulse,
} from './services/community';
import { TopNavBar } from './components/TopNavBar';
import { AdminOrchestrator } from './pages/AdminOrchestrator';
import { MemberDashboard } from './pages/MemberDashboard';

function resolveModeFromPath(pathname: string): SurfaceMode {
  return pathname.startsWith('/admin') ? 'admin' : 'member';
}

export default function App() {
  const [snapshot, setSnapshot] = useState<CreateOsSnapshot>(() =>
    createDefaultSnapshot()
  );
  const [isHydrated, setIsHydrated] = useState(false);
  const [mode, setMode] = useState<SurfaceMode>(() =>
    typeof window !== 'undefined'
      ? resolveModeFromPath(window.location.pathname)
      : 'member'
  );
  const [communityPulse, setCommunityPulse] = useState<CommunityPulse>(() =>
    loadCommunityPulse()
  );

  // Hydrate persisted state from StorageAdapter on mount
  useEffect(() => {
    let active = true;
    void storage.loadSnapshot().then((loaded) => {
      if (!active) return;
      setSnapshot(loaded);
      setIsHydrated(true);
    });
    return () => {
      active = false;
    };
  }, []);

  // Persist snapshot changes after initial hydration
  useEffect(() => {
    if (!isHydrated) return;
    void storage.saveSnapshot(snapshot);
  }, [isHydrated, snapshot]);

  // Synchronize <html lang="..." dir="..."> and document.title
  useEffect(() => {
    const html = document.documentElement;
    html.lang = snapshot.language;
    html.dir = snapshot.language === 'ar' ? 'rtl' : 'ltr';

    const progTitle =
      snapshot.language === 'ar'
        ? snapshot.program.name
        : snapshot.program.nameEn || snapshot.program.name;
    document.title =
      snapshot.language === 'ar'
        ? `مهمة | أَنتِج OS — ${progTitle}`
        : `MISSION | CREATE OS — ${progTitle}`;
  }, [snapshot.language, snapshot.program.name, snapshot.program.nameEn]);

  // Synchronize browser history /admin <-> /
  useEffect(() => {
    const onPopState = () => {
      setMode(resolveModeFromPath(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const handleModeChange = useCallback((nextMode: SurfaceMode) => {
    setMode(nextMode);
    const targetPath = nextMode === 'admin' ? '/admin' : '/';
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
  }, []);

  const handleLanguageToggle = useCallback(() => {
    setSnapshot((prev) => ({
      ...prev,
      language: prev.language === 'ar' ? 'en' : 'ar',
    }));
  }, []);

  const handleUpdateFromOrchestrator = useCallback(
    (payload: {
      program: Program;
      quests: Quest[];
      orchestratorMessages: OrchestratorMessage[];
      detectedGaps: string[];
      didCreateNewProgram: boolean;
    }) => {
      setSnapshot((prev) => ({
        ...prev,
        program: payload.program,
        quests: payload.quests,
        orchestratorMessages: payload.orchestratorMessages,
        detectedGaps: payload.detectedGaps,
        memberState: payload.didCreateNewProgram
          ? createFreshMemberState(payload.program.id)
          : prev.memberState,
      }));
    },
    []
  );

  const handleSaveSystemPrompts = useCallback((next: SystemPromptConfig) => {
    setSnapshot((prev) => ({
      ...prev,
      systemPrompts: next,
    }));
  }, []);

  const handleResetMember = useCallback(() => {
    setSnapshot((prev) => ({
      ...prev,
      memberState: createFreshMemberState(prev.program.id),
    }));
  }, []);

  const handleUpdateMemberState = useCallback((nextMemberState: MemberState) => {
    setSnapshot((prev) => ({
      ...prev,
      memberState: nextMemberState,
    }));
  }, []);

  const handleQuestPassedCommunityIncrement = useCallback(
    (questTitle: string, levelCode: string) => {
      const updated = incrementCommunityPulse(questTitle, levelCode);
      setCommunityPulse(updated);
    },
    []
  );

  const handleExportSnapshot = useCallback(() => {
    const jsonStr = JSON.stringify(snapshot, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const safeSlug = (snapshot.program.nameEn || snapshot.program.id || 'program')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    link.href = url;
    link.download = `create-os-${safeSlug || 'program'}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, [snapshot]);

  const handleImportSnapshot = useCallback(
    (imported: Partial<CreateOsSnapshot>) => {
      setSnapshot((prev) => {
        const nextProgram = imported.program ?? prev.program;
        return {
          program: nextProgram,
          quests: Array.isArray(imported.quests) ? imported.quests : prev.quests,
          memberState:
            imported.memberState ?? createFreshMemberState(nextProgram.id),
          systemPrompts: imported.systemPrompts ?? prev.systemPrompts,
          orchestratorMessages: Array.isArray(imported.orchestratorMessages)
            ? imported.orchestratorMessages
            : [],
          detectedGaps: Array.isArray(imported.detectedGaps)
            ? imported.detectedGaps
            : [],
          language:
            imported.language === 'en' || imported.language === 'ar'
              ? imported.language
              : prev.language,
        };
      });
    },
    []
  );

  return (
    <div className="min-h-screen w-full bg-black text-white">
      <TopNavBar
        mode={mode}
        language={snapshot.language}
        memberBranding={snapshot.program.branding}
        onModeChange={handleModeChange}
        onLanguageToggle={handleLanguageToggle}
      />

      {mode === 'admin' ? (
        <AdminOrchestrator
          language={snapshot.language}
          program={snapshot.program}
          quests={snapshot.quests}
          orchestratorMessages={snapshot.orchestratorMessages}
          detectedGaps={snapshot.detectedGaps}
          systemPrompts={snapshot.systemPrompts}
          onUpdateFromOrchestrator={handleUpdateFromOrchestrator}
          onSaveSystemPrompts={handleSaveSystemPrompts}
          onResetMember={handleResetMember}
          onExportSnapshot={handleExportSnapshot}
          onImportSnapshot={handleImportSnapshot}
        />
      ) : (
        <MemberDashboard
          language={snapshot.language}
          program={snapshot.program}
          quests={snapshot.quests}
          memberState={snapshot.memberState}
          systemPrompts={snapshot.systemPrompts}
          communityPulse={communityPulse}
          onUpdateMemberState={handleUpdateMemberState}
          onQuestPassedCommunityIncrement={handleQuestPassedCommunityIncrement}
          onOpenAdminDashboard={() => handleModeChange('admin')}
        />
      )}
    </div>
  );
}
