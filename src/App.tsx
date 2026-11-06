/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { Header, TabKey } from './components/Header';
import { ReviewSimulator } from './components/ReviewSimulator';
import { IntegrityAuditor } from './components/IntegrityAuditor';
import { TestRunnerTab } from './components/TestRunnerTab';
import { TechnicalResearchTab } from './components/TechnicalResearchTab';
import { PackageDownloaderTab } from './components/PackageDownloaderTab';
import { GuidesTab } from './components/GuidesTab';
import { getSampleDeck, calculateDayCutoffMs, getStudiedCardsToday } from './utils/dayReviewEngine';
import { ShieldCheck, Heart } from 'lucide-react';

export default function App() {
  const [deckData, setDeckData] = useState(() => getSampleDeck());
  const [rolloverHour, setRolloverHour] = useState<number>(4);
  const [activeTab, setActiveTab] = useState<TabKey>('simulator');

  // Cálculo de tarjetas estudiadas hoy para el contador del header
  const dayCutoffMs = calculateDayCutoffMs(Date.now(), rolloverHour);
  const studiedCardIds = getStudiedCardsToday(deckData.revlog, dayCutoffMs);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col font-sans">
      <Header
        activeTab={activeTab}
        onTabChange={setActiveTab}
        studiedCount={studiedCardIds.length}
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

      <footer className="border-t border-slate-200 bg-white py-6 text-xs text-slate-500">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            <span className="font-semibold text-slate-700">Anki Day Review v1.0.0</span>
            <span>—</span>
            <span>Repaso adicional diario sin alterar la repetición espaciada</span>
          </div>

          <div className="flex items-center gap-4 text-slate-400">
            <span>Compatibilidad: Anki Desktop 2.1.50+ • AnkiDroid Companion</span>
            <span>•</span>
            <span>100% Local y Privado</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
