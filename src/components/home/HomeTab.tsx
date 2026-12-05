import { validateUserLineup } from '../../engine/aiManager';
import { calcStandingsFromResults } from '../../engine/ratings';
import { respondToPendingTradeOffer } from '../../engine/rosterActions';
import { dayToDateLabel } from '../../engine/schedule';
import { advanceRegularSeason } from '../../engine/seasonController';
import type { GameState } from '../../types';
import { TeamBadge } from '../common/Badges';
import { PendingTradeOfferCard } from '../common/PendingTradeOfferCard';
import { OffseasonFlow } from './OffseasonFlow';
import { PostseasonPanel } from './PostseasonPanel';

interface Props {
  state: GameState;
  mutateGame: (fn: (draft: GameState) => void) => void;
  onShowDigest: () => void;
  onOpenGame: (gameId: string) => void;
  onSelectPlayer: (playerId: string) => void;
  onGoToFarm: () => void;
  notify: (msg: string) => void;
}

export function HomeTab({
  state,
  mutateGame,
  onShowDigest,
  onOpenGame,
  onSelectPlayer,
  onGoToFarm,
  notify,
}: Props) {
  const userTeam = state.teams[state.userTeamId];

  if (state.phase === 'cs_first' || state.phase === 'cs_final' || state.phase === 'japan_series') {
    return (
      <PostseasonPanel
        state={state}
        mutateGame={mutateGame}
        onOpenGame={onOpenGame}
      />
    );
  }

  if (state.phase === 'offseason') {
    return (
      <OffseasonFlow
        state={state}
        mutateGame={mutateGame}
        onSelectPlayer={onSelectPlayer}
        notify={notify}
      />
    );
  }

  const cStandings = calcStandingsFromResults(state, state.recentResults, 'central');
  const pStandings = calcStandingsFromResults(state, state.recentResults, 'pacific');
  const userStandings = userTeam.league === 'central' ? cStandings : pStandings;
  const userRank = userStandings.findIndex((s) => s.teamId === userTeam.id) + 1;
  const uRec = userStandings.find((s) => s.teamId === userTeam.id);

  // Urgent alerts
  const injuredIchigun = Object.values(state.players).filter(
    (p) => p.teamId === userTeam.id && p.rosterStatus === 'ichigun' && Boolean(p.injury),
  );
  const lineupWarnings = validateUserLineup(userTeam, state.players);

  // Next scheduled user game
  const nextUserGame = state.schedule.find(
    (g) => !g.played && (g.homeTeamId === userTeam.id || g.awayTeamId === userTeam.id),
  );

  // Recent user games
  const recentUserGames = state.recentResults
    .filter((g) => g.homeTeamId === userTeam.id || g.awayTeamId === userTeam.id)
    .slice(-5)
    .reverse();

  const handleAdvance = (maxDays: number, mode: 'days' | 'next_game' | 'next_event') => {
    let showModal = false;
    mutateGame((draft) => {
      const res = advanceRegularSeason(draft, { maxDays, mode });
      if (draft.phase === 'regular' && (maxDays >= 2 || res.stoppedReason) && res.digest) {
        showModal = true;
      }
      if (res.stoppedReason && draft.phase !== 'regular') {
        notify(res.stoppedReason);
      }
    });
    if (showModal) {
      onShowDigest();
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      {/* Primary Advance Hero Card */}
      <div className="card" style={{ padding: '14px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
          <div>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700 }}>
              {dayToDateLabel(state.seasonDay)} ・ 残り {Math.max(0, 143 - (uRec?.games ?? 0))}試合
            </div>
            <div className="tabular" style={{ fontSize: '18px', fontWeight: 900, marginTop: '2px' }}>
              {userTeam.league === 'central' ? 'セ' : 'パ'} {userRank}位 ／ {uRec?.wins ?? 0}勝 {uRec?.losses ?? 0}敗
              {(uRec?.draws ?? 0) > 0 ? ` ${uRec?.draws}分` : ''}
            </div>
          </div>
          {state.lastDigest && (
            <button type="button" className="btn-secondary btn-sm" onClick={onShowDigest}>
              前回報告
            </button>
          )}
        </div>

        <button
          id="advance-week-btn"
          type="button"
          className="btn-primary"
          style={{ width: '100%', fontSize: '16px', minHeight: '52px' }}
          onClick={() => handleAdvance(7, 'days')}
        >
          1週間進める（＋7日）
        </button>

        <div className="quick-advance-grid">
          <button type="button" className="quick-pill" onClick={() => handleAdvance(1, 'days')}>
            1日進める
          </button>
          <button type="button" className="quick-pill" onClick={() => handleAdvance(7, 'next_game')}>
            次の試合
          </button>
          <button type="button" className="quick-pill" onClick={() => handleAdvance(28, 'days')}>
            1ヶ月
          </button>
          <button type="button" className="quick-pill" onClick={() => handleAdvance(220, 'next_event')}>
            イベント迄
          </button>
        </div>
      </div>

      {/* Urgent Alerts */}
      {injuredIchigun.length > 0 && (
        <div className="alert-banner alert-danger">
          <div style={{ fontWeight: 800, fontSize: '13px' }}>
            1軍選手に負傷離脱中がいます（{injuredIchigun.map((p) => p.name).join('・')}）
          </div>
          <button type="button" className="btn-danger btn-sm" style={{ alignSelf: 'flex-start' }} onClick={onGoToFarm}>
            1軍/2軍入れ替え画面へ ›
          </button>
        </div>
      )}

      {lineupWarnings.length > 0 && (
        <div className="alert-banner alert-warning">
          <div style={{ fontWeight: 800, fontSize: '12px' }}>オーダー確認：{lineupWarnings[0]}</div>
        </div>
      )}

      {state.pendingTradeOffer && (
        <PendingTradeOfferCard
          state={state}
          offer={state.pendingTradeOffer}
          onSelectPlayer={onSelectPlayer}
          onAccept={() => {
            mutateGame((draft) => respondToPendingTradeOffer(draft, true));
            notify('トレードが成立しました！');
          }}
          onDecline={() => {
            mutateGame((draft) => respondToPendingTradeOffer(draft, false));
            notify('トレード打診を断りました。');
          }}
        />
      )}

      {/* Next Matchup */}
      {nextUserGame && (
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">次の試合予定</h3>
            <span className="section-sub">
              {nextUserGame.dateLabel} {nextUserGame.useDH ? '・DH制' : '・DHなし'}
              {nextUserGame.isInterleague ? '・交流戦' : ''}
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '4px 0' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <TeamBadge team={state.teams[nextUserGame.awayTeamId]} />
              <span style={{ fontWeight: 800 }}>{state.teams[nextUserGame.awayTeamId].shortName}</span>
            </div>
            <span style={{ fontWeight: 900, color: 'var(--text-muted)' }}>vs</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontWeight: 800 }}>{state.teams[nextUserGame.homeTeamId].shortName}</span>
              <TeamBadge team={state.teams[nextUserGame.homeTeamId]} />
            </div>
          </div>
          <div className="section-sub" style={{ textAlign: 'center', marginTop: '4px' }}>
            球場：{state.teams[nextUserGame.homeTeamId].stadium.name}
          </div>
        </div>
      )}

      {/* Recent Results */}
      {recentUserGames.length > 0 && (
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">直近の試合結果</h3>
            <span className="section-sub">タップで詳細スコア</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {recentUserGames.map((g) => {
              const isHome = g.homeTeamId === userTeam.id;
              const opp = state.teams[isHome ? g.awayTeamId : g.homeTeamId];
              const uScore = isHome ? g.homeScore : g.awayScore;
              const oScore = isHome ? g.awayScore : g.homeScore;
              const win = uScore > oScore;
              const loss = uScore < oScore;
              return (
                <button
                  key={g.id}
                  type="button"
                  className="player-row"
                  style={{ width: '100%', textAlign: 'left' }}
                  onClick={() => onOpenGame(g.id)}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span
                      style={{
                        width: '22px',
                        height: '22px',
                        borderRadius: '6px',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontWeight: 900,
                        fontSize: '12px',
                        background: win ? '#FEE2E2' : loss ? '#E0F2FE' : '#F1F5F9',
                        color: win ? '#DC2626' : loss ? '#0369A1' : '#475569',
                      }}
                    >
                      {win ? '○' : loss ? '●' : '△'}
                    </span>
                    <span className="tabular section-sub">{g.dateLabel}</span>
                    <TeamBadge team={opp} />
                    <span style={{ fontWeight: 800 }}>{isHome ? 'vs' : '@'} {opp.shortName}</span>
                  </div>
                  <div className="tabular" style={{ fontWeight: 900 }}>
                    {uScore} - {oScore} ›
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Compact Standings */}
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">{userTeam.league === 'central' ? 'セ・リーグ' : 'パ・リーグ'} 順位表</h3>
          <span className="section-sub">上位3チームCS進出</span>
        </div>
        <table className="data-table">
          <thead>
            <tr>
              <th>球団</th>
              <th>試</th>
              <th>勝</th>
              <th>敗</th>
              <th>分</th>
              <th>勝率</th>
              <th>差</th>
            </tr>
          </thead>
          <tbody>
            {userStandings.map((s, idx) => {
              const t = state.teams[s.teamId];
              const isUser = t.id === userTeam.id;
              return (
                <tr key={t.id} className={isUser ? 'user-row' : ''}>
                  <td>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                      <span style={{ width: '14px', fontWeight: 800, color: idx < 3 ? '#D97706' : 'var(--text-muted)' }}>
                        {idx + 1}
                      </span>
                      <TeamBadge team={t} />
                      <span>{t.shortName}</span>
                    </span>
                  </td>
                  <td>{s.games}</td>
                  <td>{s.wins}</td>
                  <td>{s.losses}</td>
                  <td>{s.draws}</td>
                  <td>{s.games > 0 ? s.pct.toFixed(3).replace(/^0/, '') : '.---'}</td>
                  <td>{idx === 0 ? '-' : s.gb.toFixed(1)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Latest News */}
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">球界ニュース（覚醒・ケガ・移籍）</h3>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '7px' }}>
          {state.news.slice(0, 8).map((n) => {
            const hasPlayer = Boolean(n.playerId && state.players[n.playerId]);
            const boxStyle = {
              padding: '6px 8px',
              borderRadius: '8px',
              background:
                n.category === 'awakening'
                  ? '#FFFBEB'
                  : n.category === 'injury'
                    ? '#FEF2F2'
                    : 'var(--bg-subtle)',
              border: '1px solid var(--border-color)',
              fontSize: '12px',
              width: '100%',
              textAlign: 'left' as const,
            };
            const inner = (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                  <span style={{ fontWeight: 800 }}>{n.headline}</span>
                  <span className="section-sub" style={{ whiteSpace: 'nowrap', flexShrink: 0 }}>
                    {n.dateLabel}{hasPlayer ? ' ›' : ''}
                  </span>
                </div>
                <div className="section-sub" style={{ marginTop: '2px' }}>{n.detail}</div>
              </>
            );
            return hasPlayer ? (
              <button
                key={n.id}
                type="button"
                style={boxStyle}
                onClick={() => onSelectPlayer(n.playerId!)}
              >
                {inner}
              </button>
            ) : (
              <div key={n.id} style={boxStyle}>
                {inner}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
