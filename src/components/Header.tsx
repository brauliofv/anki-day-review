import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  BookOpenText,
  CheckCircle2,
  ChevronDown,
  Cpu,
  Download,
  Menu,
  Moon,
  ShieldCheck,
  Sun,
  Terminal,
  X,
} from 'lucide-react';
import type { ThemeMode } from '../App';

export type TabKey =
  | 'simulator'
  | 'reading'
  | 'auditor'
  | 'tests'
  | 'research'
  | 'downloads'
  | 'guide';

interface HeaderProps {
  activeTab: TabKey;
  onTabChange: (tab: TabKey) => void;
  studiedCount: number;
  theme: ThemeMode;
  onToggleTheme: () => void;
}

const RESOURCE_TABS: { key: TabKey; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: 'tests', label: 'Pruebas (24/24)', icon: CheckCircle2 },
  { key: 'research', label: 'Arquitectura Android/Desktop', icon: Cpu },
  { key: 'guide', label: 'Manual Linux y Android', icon: Terminal },
];

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  onTabChange,
  studiedCount,
  theme,
  onToggleTheme,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [resourcesOpen, setResourcesOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  const isResourceActive = activeTab === 'tests' || activeTab === 'research' || activeTab === 'guide';

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setResourcesOpen(false);
      }
    };
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setResourcesOpen(false);
        setMobileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEsc);
    };
  }, []);

  const selectTab = (tab: TabKey) => {
    onTabChange(tab);
    setMobileMenuOpen(false);
    setResourcesOpen(false);
  };

  const navLinkClass = (active: boolean) =>
    `relative py-2 text-sm font-medium transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 ${
      active
        ? 'text-[#d45b0b] dark:text-[#fb923c] font-semibold'
        : 'text-slate-600 dark:text-[#949ba8] hover:text-slate-950 dark:hover:text-[#f2f4f7]'
    }`;

  return (
    <header className="border-b border-slate-200/80 dark:border-white/8 bg-white/90 dark:bg-[#12151b]/90 backdrop-blur-md sticky top-0 z-30 transition-colors duration-150">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Clean single-line brand wordmark */}
          <button
            type="button"
            onClick={() => selectTab('simulator')}
            className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ea6a12] rounded-md"
          >
            <span className="h-8 w-8 rounded-lg bg-[#ea6a12] text-white flex items-center justify-center shrink-0">
              <ShieldCheck className="h-4 w-4" />
            </span>
            <span className="font-display text-lg font-semibold tracking-tight text-slate-900 dark:text-[#f2f4f7]">
              Anki Day Review
            </span>
          </button>

          {/* Zone 2: Desktop primary navigation (4 links + resources dropdown) */}
          <nav className="hidden lg:flex items-center gap-6" aria-label="Navegación principal">
            <button
              type="button"
              onClick={() => selectTab('simulator')}
              className={navLinkClass(activeTab === 'simulator')}
            >
              <span>Simulador</span>
              {studiedCount > 0 && (
                <span className="font-mono tabular-nums text-xs text-[#d45b0b] dark:text-[#fb923c]">
                  ({studiedCount})
                </span>
              )}
              {activeTab === 'simulator' && (
                <span className="absolute inset-x-0 -bottom-[17px] h-0.5 bg-[#ea6a12] dark:bg-[#f97316] rounded-full" />
              )}
            </button>

            <button
              type="button"
              onClick={() => selectTab('reading')}
              className={navLinkClass(activeTab === 'reading')}
            >
              <span>Lectura</span>
              {activeTab === 'reading' && (
                <span className="absolute inset-x-0 -bottom-[17px] h-0.5 bg-[#ea6a12] dark:bg-[#f97316] rounded-full" />
              )}
            </button>

            <button
              type="button"
              onClick={() => selectTab('auditor')}
              className={navLinkClass(activeTab === 'auditor')}
            >
              <span>Integridad</span>
              {activeTab === 'auditor' && (
                <span className="absolute inset-x-0 -bottom-[17px] h-0.5 bg-[#ea6a12] dark:bg-[#f97316] rounded-full" />
              )}
            </button>

            <button
              type="button"
              onClick={() => selectTab('downloads')}
              className={navLinkClass(activeTab === 'downloads')}
            >
              <span>Descargas</span>
              {activeTab === 'downloads' && (
                <span className="absolute inset-x-0 -bottom-[17px] h-0.5 bg-[#ea6a12] dark:bg-[#f97316] rounded-full" />
              )}
            </button>

            <div className="relative" ref={dropdownRef}>
              <button
                type="button"
                onClick={() => setResourcesOpen((prev) => !prev)}
                aria-expanded={resourcesOpen}
                className={navLinkClass(isResourceActive)}
              >
                <span>Recursos</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform duration-150 ${
                    resourcesOpen ? 'rotate-180' : ''
                  }`}
                />
                {isResourceActive && (
                  <span className="absolute inset-x-0 -bottom-[17px] h-0.5 bg-[#ea6a12] dark:bg-[#f97316] rounded-full" />
                )}
              </button>

              {resourcesOpen && (
                <div className="absolute right-0 mt-3 w-64 bg-white dark:bg-[#181c24] border border-slate-200 dark:border-white/10 rounded-xl shadow-xl py-1.5 z-40 animate-panel-enter">
                  {RESOURCE_TABS.map((item) => {
                    const Icon = item.icon;
                    const active = activeTab === item.key;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => selectTab(item.key)}
                        className={`w-full px-3.5 py-2.5 text-left text-xs flex items-center gap-2.5 transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#ea6a12]/10 dark:bg-[#f97316]/15 text-[#d45b0b] dark:text-[#fb923c] font-semibold'
                            : 'text-slate-700 dark:text-[#d0d5dd] hover:bg-slate-50 dark:hover:bg-white/5'
                        }`}
                      >
                        <Icon className="h-4 w-4 shrink-0 text-slate-500 dark:text-[#949ba8]" />
                        <span className="truncate">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </nav>

          {/* Zone 3: Theme switcher + primary action + responsive menu toggle */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
              title={theme === 'dark' ? 'Cambiar a versión clara' : 'Cambiar a versión oscura'}
              className="h-10 w-10 inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#1a1f28] text-slate-700 dark:text-[#fbbf24] hover:bg-slate-100 dark:hover:bg-[#232935] transition-colors cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={() => selectTab(activeTab === 'reading' ? 'simulator' : 'reading')}
              className="hidden sm:inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#ea6a12] hover:bg-[#d45b0b] dark:bg-gradient-to-r dark:from-[#e6faf5] dark:to-white dark:text-[#0d0f12] dark:hover:opacity-95 rounded-xl transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {activeTab === 'reading' ? (
                <>
                  <BookOpen className="h-3.5 w-3.5" />
                  Ir al simulador
                </>
              ) : (
                <>
                  <BookOpenText className="h-3.5 w-3.5" />
                  Lectura de hoy
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-expanded={mobileMenuOpen}
              aria-label={mobileMenuOpen ? 'Cerrar menú' : 'Abrir menú'}
              className="lg:hidden h-10 w-10 inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-white/10 text-slate-700 dark:text-[#f2f4f7] hover:bg-slate-50 dark:hover:bg-white/5 transition-colors cursor-pointer"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>
      </div>

      {/* Responsive mobile & tablet drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden border-t border-slate-200 dark:border-white/10 bg-white dark:bg-[#12151b] animate-panel-enter">
          <div className="max-w-7xl mx-auto px-4 py-3 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            {(
              [
                { key: 'simulator', label: `Simulador (${studiedCount})`, icon: BookOpen },
                { key: 'reading', label: 'Lectura contextual', icon: BookOpenText },
                { key: 'auditor', label: 'Integridad FSRS', icon: ShieldCheck },
                { key: 'downloads', label: 'Descargar Add-on / APK', icon: Download },
                ...RESOURCE_TABS,
              ] as { key: TabKey; label: string; icon: React.ComponentType<{ className?: string }> }[]
            ).map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => selectTab(item.key)}
                  className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-left text-sm flex items-center gap-3 transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#ea6a12]/12 dark:bg-[#f97316]/15 text-[#d45b0b] dark:text-[#fb923c] font-semibold'
                      : 'text-slate-700 dark:text-[#d0d5dd] hover:bg-slate-50 dark:hover:bg-white/5'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </header>
  );
};
