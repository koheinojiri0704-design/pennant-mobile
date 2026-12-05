import { NewGameScreen } from './components/NewGameScreen';
import { TeamBadge } from './components/common/Badges';
import { HomeTab } from './components/home/HomeTab';
import { ManagementTab } from './components/management/ManagementTab';
import { GameBoxScoreModal } from './components/modals/GameBoxScoreModal';
import { InstallGuideModal } from './components/modals/InstallGuideModal';
import { PlayerDetailModal } from './components/modals/PlayerDetailModal';
import { WeeklyDigestModal } from './components/modals/WeeklyDigestModal';
import { RosterTab } from './components/roster/RosterTab';
import { SettingsTab } from './components/settings/SettingsTab';
import { StatsTab } from './components/stats/StatsTab';
import { formatFunds } from './engine/ratings';
import { setUserPlayerTrainingFocus } from './engine/rosterActions';
import { dayToDateLabel } from './engine/schedule';
import { useGameState } from './hooks/useGameState';

export default function App() {
  const {
    gameState,
    loading,
    activeTab,
    setActiveTab,
    rosterSubTab,
    setRosterSubTab,
    selectedPlayerId,
    setSelectedPlayerId,
    selectedGameId,
    setSelectedGameId,
    showDigestModal,
    setShowDigestModal,
    showInstallGuide,
    setShowInstallGuide,
    saveSlots,
    toastMsg,
    notify,
    startNewFranchise,
    mutateGame,
    saveToNamedSlot,
    loadFromSlot,
    removeSlot,
    clearCurrentSession,
  } = useGameState();

  if (loading) {
    return (
      <div className="app-shell" style={{ justifyContent: 'center', alignItems: 'center', padding: '24px' }}>
        <div style={{ fontWeight: 900, fontSize: '16px', color: 'var(--bg-navy)' }}>
          ペナントデータを読み込み中...
        </div>
      </div>
    );
  }

  if (!gameState) {
    return (
      <>
        <NewGameScreen
          saveSlots={saveSlots}
          onStartNew={startNewFranchise}
          onLoadSlot={loadFromSlot}
          onOpenInstallGuide={() => setShowInstallGuide(true)}
        />
        {showInstallGuide && <InstallGuideModal onClose={() => setShowInstallGuide(false)} />}
      </>
    );
  }

  const userTeam = gameState.teams[gameState.userTeamId];
  const selectedPlayer = selectedPlayerId ? gameState.players[selectedPlayerId] : null;
  const selectedGame = selectedGameId
    ? gameState.recentResults.find((g) => g.id === selectedGameId) ??
      gameState.postseason.centralFirst?.games.find((g) => g.id === selectedGameId) ??
      gameState.postseason.pacificFirst?.games.find((g) => g.id === selectedGameId) ??
      gameState.postseason.centralFinal?.games.find((g) => g.id === selectedGameId) ??
      gameState.postseason.pacificFinal?.games.find((g) => g.id === selectedGameId) ??
      gameState.postseason.japanSeries?.games.find((g) => g.id === selectedGameId) ??
      null
    : null;

  const phaseLabel =
    gameState.phase === 'regular'
      ? dayToDateLabel(gameState.seasonDay)
      : gameState.phase === 'cs_first'
        ? 'CS 1st'
        : gameState.phase === 'cs_final'
          ? 'CS Final'
          : gameState.phase === 'japan_series'
            ? '日本シリーズ'
            : 'オフシーズン';

  return (
    <div className="app-shell">
      {/* Sticky Top Scoreboard HUD */}
      <header className="top-hud">
        <div className="top-hud-row">
          <div className="top-hud-team">
            <TeamBadge team={userTeam} />
            <div className="top-hud-title">{userTeam.name}</div>
          </div>
          <div className="top-hud-pill tabular">
            {gameState.year}年 ・ {phaseLabel}
          </div>
        </div>
        <div className="top-hud-meta tabular">
          <span>資金 {formatFunds(userTeam.funds)}</span>
          <span>•</span>
          <span>{userTeam.league === 'central' ? 'セ・リーグ' : 'パ・リーグ'}</span>
          <span>•</span>
          <span>日本一 {userTeam.championships}回</span>
        </div>
      </header>

      {/* Main Content */}
      <main className="main-content">
        {activeTab === 'home' && (
          <HomeTab
            state={gameState}
            mutateGame={mutateGame}
            onShowDigest={() => setShowDigestModal(true)}
            onOpenGame={(gid) => setSelectedGameId(gid)}
            onSelectPlayer={(pid) => setSelectedPlayerId(pid)}
            onGoToFarm={() => {
              setRosterSubTab('farm');
              setActiveTab('roster');
            }}
            notify={notify}
          />
        )}
        {activeTab === 'roster' && (
          <RosterTab
            state={gameState}
            subTab={rosterSubTab}
            setSubTab={setRosterSubTab}
            mutateGame={mutateGame}
            onSelectPlayer={(pid) => setSelectedPlayerId(pid)}
            notify={notify}
          />
        )}
        {activeTab === 'stats' && (
          <StatsTab
            state={gameState}
            onSelectPlayer={(pid) => setSelectedPlayerId(pid)}
            onOpenGame={(gid) => setSelectedGameId(gid)}
          />
        )}
        {activeTab === 'management' && (
          <ManagementTab
            state={gameState}
            mutateGame={mutateGame}
            onSelectPlayer={(pid) => setSelectedPlayerId(pid)}
            notify={notify}
          />
        )}
        {activeTab === 'settings' && (
          <SettingsTab
            state={gameState}
            saveSlots={saveSlots}
            mutateGame={mutateGame}
            onSaveSlot={saveToNamedSlot}
            onLoadSlot={loadFromSlot}
            onDeleteSlot={removeSlot}
            onImportState={startNewFranchise}
            onNewGameReset={clearCurrentSession}
            onOpenInstallGuide={() => setShowInstallGuide(true)}
            notify={notify}
          />
        )}
      </main>

      {/* Toast Notification */}
      {toastMsg && (
        <div
          style={{
            position: 'fixed',
            bottom: 'calc(76px + var(--safe-bottom))',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 90,
            background: 'rgba(15, 29, 51, 0.94)',
            color: '#FFFFFF',
            padding: '8px 16px',
            borderRadius: '999px',
            fontSize: '12px',
            fontWeight: 700,
            boxShadow: 'var(--shadow-lg)',
            maxWidth: '90vw',
            textAlign: 'center',
          }}
        >
          {toastMsg}
        </div>
      )}

      {/* Sticky 5-Tab Bottom Navigation */}
      <nav className="bottom-nav" aria-label="メインナビゲーション">
        {(
          [
            { id: 'home', label: 'ホーム', icon: '⚾' },
            { id: 'roster', label: 'オーダー', icon: '📋' },
            { id: 'stats', label: '選手・成績', icon: '📊' },
            { id: 'management', label: '球団経営', icon: '🏢' },
            { id: 'settings', label: '設定', icon: '⚙️' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={`nav-item ${activeTab === tab.id ? 'active' : ''}`}
            onClick={() => setActiveTab(tab.id)}
          >
            <span className="nav-icon">{tab.icon}</span>
            <span>{tab.label}</span>
          </button>
        ))}
      </nav>

      {/* Modals */}
      {selectedPlayer && (
        <PlayerDetailModal
          player={selectedPlayer}
          state={gameState}
          onClose={() => setSelectedPlayerId(null)}
          onChangeTrainingFocus={(pid, focus) => {
            mutateGame((draft) => setUserPlayerTrainingFocus(draft, pid, focus));
            notify('練習方針を変更しました');
          }}
        />
      )}

      {selectedGame && (
        <GameBoxScoreModal
          game={selectedGame}
          state={gameState}
          onClose={() => setSelectedGameId(null)}
          onSelectPlayer={(pid) => setSelectedPlayerId(pid)}
        />
      )}

      {showDigestModal && gameState.lastDigest && (
        <WeeklyDigestModal
          digest={gameState.lastDigest}
          state={gameState}
          onClose={() => setShowDigestModal(false)}
          onOpenGame={(gid) => setSelectedGameId(gid)}
          onOpenPlayer={(pid) => setSelectedPlayerId(pid)}
        />
      )}

      {showInstallGuide && <InstallGuideModal onClose={() => setShowInstallGuide(false)} />}
    </div>
  );
}
