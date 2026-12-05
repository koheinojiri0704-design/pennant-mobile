import type { GameState, WeeklyDigest } from '../../types';
import { StarBadge } from '../common/Badges';
import { PlayerAvatar } from '../common/PlayerAvatar';

interface Props {
  digest: WeeklyDigest;
  state: GameState;
  onClose: () => void;
  onOpenGame: (gameId: string) => void;
  onOpenPlayer: (playerId: string) => void;
}

export function WeeklyDigestModal({ digest, state, onClose, onOpenGame, onOpenPlayer }: Props) {
  const userTeam = state.teams[state.userTeamId];
  const batMvp = digest.topBatter ? state.players[digest.topBatter.playerId] : null;
  const pitMvp = digest.topPitcher ? state.players[digest.topPitcher.playerId] : null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700 }}>
              日程ダイジェスト
            </div>
            <div style={{ fontSize: '16px', fontWeight: 900 }}>{digest.dateRangeLabel}</div>
          </div>
          <button type="button" className="modal-close-btn" onClick={onClose} aria-label="閉じる">
            ✕
          </button>
        </div>

        <div className="modal-body">
          {digest.stoppedReason && (
            <div className="alert-banner alert-warning">
              <div style={{ fontWeight: 800, fontSize: '13px' }}>{digest.stoppedReason}</div>
            </div>
          )}

          {/* Record summary */}
          <div
            style={{
              background: 'linear-gradient(135deg, #0F1D33 0%, #1E3A5F 100%)',
              color: '#FFFFFF',
              borderRadius: '12px',
              padding: '12px 14px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <div>
              <div style={{ fontSize: '11px', color: '#CBD5E1' }}>この期間の成績</div>
              <div className="tabular" style={{ fontSize: '20px', fontWeight: 900 }}>
                {digest.wins}勝 {digest.losses}敗 {digest.draws > 0 ? `${digest.draws}分` : ''}
              </div>
            </div>
            <div style={{ fontSize: '12px', color: '#93C5FD', fontWeight: 700 }}>
              {digest.games.length}試合消化
            </div>
          </div>

          {/* Game score chips */}
          {digest.games.length > 0 && (
            <div className="card" style={{ padding: '10px 12px' }}>
              <div className="card-title" style={{ marginBottom: '8px' }}>試合結果（タップで詳細）</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {digest.games.map((g) => (
                  <button
                    key={g.gameId}
                    type="button"
                    className="player-row"
                    style={{ width: '100%', textAlign: 'left' }}
                    onClick={() => {
                      onClose();
                      onOpenGame(g.gameId);
                    }}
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
                          background:
                            g.outcome === 'W'
                              ? '#FEE2E2'
                              : g.outcome === 'L'
                                ? '#E0F2FE'
                                : '#F1F5F9',
                          color:
                            g.outcome === 'W'
                              ? '#DC2626'
                              : g.outcome === 'L'
                                ? '#0369A1'
                                : '#475569',
                        }}
                      >
                        {g.outcome === 'W' ? '○' : g.outcome === 'L' ? '●' : '△'}
                      </span>
                      <span className="tabular" style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                        {g.dateLabel}
                      </span>
                      <span style={{ fontWeight: 800 }}>
                        {g.isHome ? 'vs' : '@'} {g.opponentShort}
                      </span>
                    </div>
                    <div className="tabular" style={{ fontWeight: 900, fontSize: '14px' }}>
                      {g.userScore} - {g.oppScore} ›
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Top Standouts */}
          {(digest.topBatter || digest.topPitcher) && (
            <div className="card" style={{ padding: '10px 12px' }}>
              <div className="card-title" style={{ marginBottom: '8px' }}>週間ピックアップ選手</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {digest.topBatter && (
                  <button
                    type="button"
                    className="player-row"
                    style={{ width: '100%', textAlign: 'left' }}
                    onClick={() => {
                      onClose();
                      onOpenPlayer(digest.topBatter!.playerId);
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      {batMvp && (
                        <PlayerAvatar
                          player={batMvp}
                          teamColor={userTeam?.color}
                          secondaryColor={userTeam?.secondaryColor}
                          size={34}
                        />
                      )}
                      <div>
                        <div style={{ fontSize: '10px', color: '#D97706', fontWeight: 800 }}>週間打撃MVP</div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                          <span style={{ fontWeight: 800 }}>{digest.topBatter.name}</span>
                          {batMvp && <StarBadge player={batMvp} />}
                        </div>
                      </div>
                    </div>
                    <div className="tabular" style={{ fontSize: '12px', fontWeight: 700 }}>
                      {digest.topBatter.summary}
                    </div>
                  </button>
                )}
                {digest.topPitcher && (
                  <button
                    type="button"
                    className="player-row"
                    style={{ width: '100%', textAlign: 'left' }}
                    onClick={() => {
                      onClose();
                      onOpenPlayer(digest.topPitcher!.playerId);
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      {pitMvp && (
                        <PlayerAvatar
                          player={pitMvp}
                          teamColor={userTeam?.color}
                          secondaryColor={userTeam?.secondaryColor}
                          size={34}
                        />
                      )}
                      <div>
                        <div style={{ fontSize: '10px', color: '#1D4ED8', fontWeight: 800 }}>週間投手MVP</div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                          <span style={{ fontWeight: 800 }}>{digest.topPitcher.name}</span>
                          {pitMvp && <StarBadge player={pitMvp} />}
                        </div>
                      </div>
                    </div>
                    <div className="tabular" style={{ fontSize: '12px', fontWeight: 700 }}>
                      {digest.topPitcher.summary}
                    </div>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Events (Awakenings, Injuries, Trades) */}
          {digest.events.length > 0 && (
            <div className="card" style={{ padding: '10px 12px' }}>
              <div className="card-title" style={{ marginBottom: '6px' }}>発生イベント・ニュース</div>
              {digest.events.map((ev, i) => (
                <div key={i} style={{ fontSize: '12px', padding: '4px 0', borderBottom: '1px solid var(--border-color)' }}>
                  {ev}
                </div>
              ))}
            </div>
          )}

          <button type="button" className="btn-primary" style={{ width: '100%' }} onClick={onClose}>
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
}
