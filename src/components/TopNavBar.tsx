import type { Language, ProgramBranding, SurfaceMode } from '../types/os';
import { UI_STRINGS } from '../i18n/translations';

interface TopNavBarProps {
  mode: SurfaceMode;
  language: Language;
  memberBranding: ProgramBranding;
  onModeChange: (nextMode: SurfaceMode) => void;
  onLanguageToggle: () => void;
}

export function TopNavBar({
  mode,
  language,
  memberBranding,
  onModeChange,
  onLanguageToggle,
}: TopNavBarProps) {
  const t = UI_STRINGS[language];
  const isAdmin = mode === 'admin';

  const navStyle = isAdmin
    ? {
        backgroundColor: '#000000',
        color: '#FFFFFF',
        borderColor: '#1E1E1E',
      }
    : {
        backgroundColor: memberBranding.backgroundColor,
        color: memberBranding.textColor,
        borderColor: memberBranding.borderColor,
      };

  const activeTabStyle = isAdmin
    ? {
        backgroundColor: '#FFFFFF',
        color: '#000000',
        borderColor: '#FFFFFF',
      }
    : {
        backgroundColor: memberBranding.textColor,
        color: memberBranding.backgroundColor,
        borderColor: memberBranding.textColor,
      };

  const inactiveTabStyle = isAdmin
    ? {
        backgroundColor: 'transparent',
        color: '#888888',
        borderColor: '#1E1E1E',
      }
    : {
        backgroundColor: 'transparent',
        color: memberBranding.mutedTextColor,
        borderColor: memberBranding.borderColor,
      };

  return (
    <header
      style={navStyle}
      className="sticky top-0 z-40 flex h-[53px] w-full items-center justify-between border-b px-4 sm:px-6 transition-colors duration-150"
    >
      {/* Brand Lockup — Exact Font Rules */}
      <div className="flex items-center gap-2.5 select-none">
        {language === 'ar' ? (
          <div className="flex items-center gap-2 text-base font-bold tracking-tight">
            <span className="font-display-ar text-lg">{t.navMission}</span>
            <span
              style={{ color: isAdmin ? '#444444' : memberBranding.mutedTextColor }}
              aria-hidden="true"
            >
              |
            </span>
            <span className="font-display-ar text-lg">{t.navCreate}</span>
            <span
              dir="ltr"
              className="font-pixel text-[10px] leading-none tracking-wider ms-0.5"
            >
              {t.navOs}
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-2.5">
            <span className="font-display-en text-sm font-semibold tracking-[0.18em] uppercase">
              {t.navMission}
            </span>
            <span
              style={{ color: isAdmin ? '#444444' : memberBranding.mutedTextColor }}
              aria-hidden="true"
            >
              |
            </span>
            <span
              dir="ltr"
              className="font-pixel text-[10px] leading-none tracking-wider"
            >
              {t.navCreate}
            </span>
          </div>
        )}
      </div>

      {/* Mode Switch + Instant 1-Click [ EN | ع ] Language Toggle */}
      <nav
        aria-label={language === 'ar' ? 'التنقل الرئيسي' : 'Primary navigation'}
        className="flex items-center gap-2 sm:gap-3"
      >
        <div className="flex items-center">
          <button
            id="nav-mode-member-btn"
            type="button"
            onClick={() => onModeChange('member')}
            style={mode === 'member' ? activeTabStyle : inactiveTabStyle}
            className={`border px-2.5 sm:px-3.5 py-1.5 text-xs font-medium transition-colors duration-150 cursor-pointer ${
              language === 'ar' ? 'font-display-ar' : 'font-display-en tracking-wider'
            }`}
          >
            {t.modeMember}
          </button>
          <button
            id="nav-mode-admin-btn"
            type="button"
            onClick={() => onModeChange('admin')}
            style={mode === 'admin' ? activeTabStyle : inactiveTabStyle}
            className={`border border-s-0 px-2.5 sm:px-3.5 py-1.5 text-xs font-medium transition-colors duration-150 cursor-pointer ${
              language === 'ar' ? 'font-display-ar' : 'font-display-en tracking-wider'
            }`}
          >
            {t.modeAdmin}
          </button>
        </div>

        <button
          id="nav-language-toggle-btn"
          type="button"
          onClick={onLanguageToggle}
          aria-label={t.langToggleAria}
          style={{
            borderColor: isAdmin ? '#2A2A2A' : memberBranding.borderColor,
            color: isAdmin ? '#FFFFFF' : memberBranding.textColor,
          }}
          className="flex items-center gap-1.5 border px-2.5 py-1.5 text-xs transition-colors duration-150 hover:opacity-80 cursor-pointer"
        >
          <span
            dir="ltr"
            className={`font-mono-en text-[11px] ${
              language === 'en' ? 'font-bold underline underline-offset-4' : 'opacity-75'
            }`}
          >
            EN
          </span>
          <span className="opacity-35" aria-hidden="true">
            |
          </span>
          <span
            className={`font-display-ar text-xs leading-none ${
              language === 'ar' ? 'font-bold underline underline-offset-4' : 'opacity-75'
            }`}
          >
            ع
          </span>
        </button>
      </nav>
    </header>
  );
}
