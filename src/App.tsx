/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { Header, TabKey } from './components/Header';
import { ReviewSimulator } from './components/ReviewSimulator';
import { ContextualReadingStudio } from './components/ContextualReadingStudio';
import { IntegrityAuditor } from './components/IntegrityAuditor';
import { TestRunnerTab } from './components/TestRunnerTab';
import { TechnicalResearchTab } from './components/TechnicalResearchTab';
import { PackageDownloaderTab } from './components/PackageDownloaderTab';
import { GuidesTab } from './components/GuidesTab';
import { getSampleDeck, calculateDayCutoffMs, getStudiedCardsToday, AnkiCard } from './utils/dayReviewEngine';
import { ShieldCheck } from 'lucide-react';

export type ThemeMode = 'dark' | 'light';

const THEME_STORAGE_KEY = 'anki_day_review_theme_v1';

export default function App() {
  const [deckData, setDeckData] = useState(() => getSampleDeck());
  const [rolloverHour, setRolloverHour] = useState<number>(4);
  const [activeTab, setActiveTab] = useState<TabKey>('simulator');
  const [theme, setTheme] = useState<ThemeMode>(() => {
    if (typeof window === 'undefined') return 'dark';
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    return saved === 'light' ? 'light' : 'dark';
  });

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', theme === 'dark');
    }
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    }
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  // Cálculo de tarjetas estudiadas hoy para el contador del header y lectura contextual
  const dayCutoffMs = calculateDayCutoffMs(Date.now(), rolloverHour);
  const todayRevlog = deckData.revlog.filter((r) => r.id >= dayCutoffMs);
  const studiedCardIds = getStudiedCardsToday(deckData.revlog, dayCutoffMs);
  const cardMap = new Map(deckData.cards.map((c) => [c.id, c]));
  const studiedCards = studiedCardIds
    .map((id) => cardMap.get(id))
    .filter((c): c is AnkiCard => Boolean(c));

  return (
    <div className="min-h-screen bg-[#f5f6f8] dark:bg-[#0d0f12] text-[#111418] dark:text-[#f2f4f7] flex flex-col font-sans transition-colors duration-200">
      <Header
        activeTab={activeTab}
        onTabChange={setActiveTab}
        studiedCount={studiedCardIds.length}
        theme={theme}
        onToggleTheme={toggleTheme}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {activeTab === 'simulator' && (
          <ReviewSimulator
            cards={deckData.cards}
            revlog={deckData.revlog}
            onCardsChange={(cards) => setDeckData((prev) => ({ ...prev, cards }))}
            onRevlogChange={(revlog) => setDeckData((prev) => ({ ...prev, revlog }))}
            rolloverHour={rolloverHour}
            onRolloverHourChange={setRolloverHour}
            onAuditSessionTriggered={() => {}}
            onOpenContextualReading={() => setActiveTab('reading')}
            appTheme={theme}
          />
        )}

        {activeTab === 'reading' && (
          <ContextualReadingStudio
            studiedCards={studiedCards}
            revlogToday={todayRevlog}
            onGoToSimulator={() => setActiveTab('simulator')}
          />
        )}

        {activeTab === 'auditor' && (
          <IntegrityAuditor
            cards={deckData.cards}
            revlog={deckData.revlog}
          />
        )}

        {activeTab === 'tests' && <TestRunnerTab />}

        {activeTab === 'research' && <TechnicalResearchTab />}

        {activeTab === 'downloads' && <PackageDownloaderTab />}

        {activeTab === 'guide' && <GuidesTab />}
      </main>

      <footer className="border-t border-slate-200/80 dark:border-white/8 bg-white dark:bg-[#12151b] py-5 text-xs text-slate-500 dark:text-[#949ba8]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <span className="font-semibold text-slate-800 dark:text-[#f2f4f7]">Anki Day Review</span>
            <span aria-hidden="true">·</span>
            <span>Repaso adicional diario sin alterar la repetición espaciada</span>
          </div>

          <div className="flex items-center gap-3 text-slate-400 dark:text-[#6f7785]">
            <span>Anki Desktop 2.1.50+ · AnkiDroid Companion</span>
            <span aria-hidden="true">·</span>
            <span>Solo lectura local</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
