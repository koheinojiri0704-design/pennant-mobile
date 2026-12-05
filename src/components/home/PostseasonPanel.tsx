import { startOffseason } from '../../engine/offseason';
import { advancePostseasonDay } from '../../engine/postseason';
import type { GameState, PlayoffSeries } from '../../types';
import { TeamBadge } from '../common/Badges';

interface Props {
  state: GameState;
  mutateGame: (fn: (draft: GameState) => void) => void;
  onOpenGame: (gameId: string) => void;
}

function SeriesCard({
  series,
  state,
  onOpenGame,
}: {
  series: PlayoffSeries;
  state: GameState;
  onOpenGame: (gameId: string) => void;
}) {
  const high = state.teams[series.higherSeedTeamId];
  const low = state.teams[series.lowerSeedTeamId];
  return (
    <div className="card">
      <div className="card-header">
        <h3 className="card-title">{series.label}</h3>
        <span className="section-sub">{series.targetWins}勝先取</span>
      </div>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr auto 1fr',
          alignItems: 'center',
          gap: '8px',
          padding: '8px 4px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <TeamBadge team={high} />
          <div>
            <div style={{ fontWeight: 800, fontSize: '13px' }}>{high.shortName}</div>
            {series.advantageWin && (
              <div style={{ fontSize: '10px', color: '#D97706', fontWeight: 700 }}>アドバンテージ+1勝</div>
            )}
          </div>
        </div>
        <div className="tabular" style={{ fontSize: '20px', fontWeight: 900 }}>
          {series.higherWins} - {series.lowerWins}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '6px' }}>
          <div style={{ fontWeight: 800, fontSize: '13px', textAlign: 'right' }}>{low.shortName}</div>
          <TeamBadge team={low} />
        </div>
      </div>

      {series.winnerTeamId && (
        <div
          style={{
            marginTop: '4px',
            padding: '6px 10px',
            borderRadius: '8px',
            background: '#FEF3C7',
            color: '#92400E',
            fontSize: '12px',
            fontWeight: 800,
            textAlign: 'center',
          }}
        >
          勝者決定：{state.teams[series.winnerTeamId]?.name}
        </div>
      )}

      {series.games.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '8px' }}>
          {series.games.map((g, i) => (
            <button
              key={g.id}
              type="button"
              className="btn-secondary btn-sm tabular"
              onClick={() => onOpenGame(g.id)}
            >
              第{i + 1}戦 {state.teams[g.awayTeamId].shortName}{g.awayScore}-{g.homeScore}{state.teams[g.homeTeamId].shortName}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function PostseasonPanel({ state, mutateGame, onOpenGame }: Props) {
  const ps = state.postseason;
  const stageTitle =
    state.phase === 'cs_first'
      ? 'クライマックスシリーズ ファーストステージ'
      : state.phase === 'cs_final'
        ? 'クライマックスシリーズ ファイナルステージ'
        : '日本シリーズ';

  const handleOneGame = () => {
    mutateGame((draft) => {
      advancePostseasonDay(draft);
      if (draft.phase === 'offseason') {
        startOffseason(draft);
      }
    });
  };

  const handleFinishStage = () => {
    mutateGame((draft) => {
      const startPhase = draft.phase;
      let guard = 0;
      while (draft.phase === startPhase && guard < 15) {
        advancePostseasonDay(draft);
        guard++;
      }
      if (draft.phase === 'offseason') {
        startOffseason(draft);
      }
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <div className="card" style={{ background: 'linear-gradient(135deg, #0F1D33 0%, #1E3A5F 100%)', color: '#FFFFFF' }}>
        <div style={{ fontSize: '11px', color: '#FBBF24', fontWeight: 800 }}>POSTSEASON</div>
        <h2 style={{ margin: '2px 0 8px', fontSize: '17px', fontWeight: 900 }}>{stageTitle}</h2>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
          <button type="button" className="btn-amber" onClick={handleOneGame}>
            1試合進める
          </button>
          <button
            type="button"
            className="btn-secondary"
            style={{ background: 'rgba(255,255,255,0.14)', color: '#FFF', borderColor: 'rgba(255,255,255,0.28)' }}
            onClick={handleFinishStage}
          >
            このステージを消化
          </button>
        </div>
      </div>

      {ps.japanSeries && (
        <SeriesCard series={ps.japanSeries} state={state} onOpenGame={onOpenGame} />
      )}
      {ps.centralFinal && (
        <SeriesCard series={ps.centralFinal} state={state} onOpenGame={onOpenGame} />
      )}
      {ps.pacificFinal && (
        <SeriesCard series={ps.pacificFinal} state={state} onOpenGame={onOpenGame} />
      )}
      {ps.centralFirst && (
        <SeriesCard series={ps.centralFirst} state={state} onOpenGame={onOpenGame} />
      )}
      {ps.pacificFirst && (
        <SeriesCard series={ps.pacificFirst} state={state} onOpenGame={onOpenGame} />
      )}
    </div>
  );
}
