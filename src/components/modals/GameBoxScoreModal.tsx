import { formatInnings } from '../../engine/ratings';
import type { GameResult, GameState } from '../../types';
import { TeamBadge } from '../common/Badges';

interface Props {
  game: GameResult;
  state: GameState;
  onClose: () => void;
  onSelectPlayer: (playerId: string) => void;
}

export function GameBoxScoreModal({ game, state, onClose, onSelectPlayer }: Props) {
  const away = state.teams[game.awayTeamId];
  const home = state.teams[game.homeTeamId];
  const maxInn = Math.max(9, game.awayInnings.length, game.homeInnings.length);
  const innNums = Array.from({ length: maxInn }, (_, i) => i + 1);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 700 }}>
              {game.dateLabel} {game.isInterleague ? '・セパ交流戦' : ''} {game.useDH ? '・DH制' : ''}
            </div>
            <div style={{ fontSize: '16px', fontWeight: 900, marginTop: '2px' }}>
              {away.shortName} {game.awayScore} - {game.homeScore} {home.shortName}
            </div>
          </div>
          <button type="button" className="modal-close-btn" onClick={onClose} aria-label="閉じる">
            ✕
          </button>
        </div>

        <div className="modal-body">
          {/* Scoreboard */}
          <div className="card" style={{ padding: '10px' }}>
            <div className="table-scroll">
              <table className="data-table" style={{ fontSize: '11px' }}>
                <thead>
                  <tr>
                    <th>チーム</th>
                    {innNums.map((n) => (
                      <th key={n}>{n}</th>
                    ))}
                    <th style={{ color: '#0F172A' }}>R</th>
                    <th>H</th>
                    <th>E</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td style={{ fontWeight: 800 }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                        <TeamBadge team={away} />
                        {away.shortName}
                      </span>
                    </td>
                    {innNums.map((_, idx) => (
                      <td key={idx}>{game.awayInnings[idx] ?? '-'}</td>
                    ))}
                    <td style={{ fontWeight: 900 }}>{game.awayScore}</td>
                    <td>{game.awayHits}</td>
                    <td>{game.awayErrors}</td>
                  </tr>
                  <tr>
                    <td style={{ fontWeight: 800 }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                        <TeamBadge team={home} />
                        {home.shortName}
                      </span>
                    </td>
                    {innNums.map((_, idx) => (
                      <td key={idx}>{game.homeInnings[idx] ?? (idx < game.awayInnings.length ? 'x' : '-')}</td>
                    ))}
                    <td style={{ fontWeight: 900 }}>{game.homeScore}</td>
                    <td>{game.homeHits}</td>
                    <td>{game.homeErrors}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div style={{ marginTop: '8px', fontSize: '11px', color: 'var(--text-secondary)', display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
              <span>球場：{home.stadium.name}</span>
              <span className="tabular">観客：{game.attendance.toLocaleString()}人</span>
            </div>
          </div>

          {game.highlights.length > 0 && (
            <div className="card" style={{ padding: '10px 12px' }}>
              <div className="card-title" style={{ marginBottom: '4px' }}>主なハイライト</div>
              {game.highlights.map((hl, i) => (
                <div key={i} style={{ fontSize: '12px', color: '#B45309', fontWeight: 700 }}>
                  • {hl}
                </div>
              ))}
            </div>
          )}

          {/* Away & Home Batting/Pitching Tables */}
          {[
            { label: `${away.name}（先攻）`, batters: game.awayBatters, pitchers: game.awayPitchers },
            { label: `${home.name}（後攻）`, batters: game.homeBatters, pitchers: game.homePitchers },
          ].map((side) => (
            <div key={side.label} className="card" style={{ padding: '10px' }}>
              <div className="card-title" style={{ marginBottom: '6px' }}>{side.label}</div>
              <div className="table-scroll">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>打順・選手</th>
                      <th>打数</th>
                      <th>安打</th>
                      <th>打点</th>
                      <th>本</th>
                      <th>四球</th>
                      <th>三振</th>
                      <th>盗</th>
                    </tr>
                  </thead>
                  <tbody>
                    {side.batters.map((b, idx) => (
                      <tr
                        key={`${b.playerId}_${idx}`}
                        className="clickable-row"
                        onClick={() => onSelectPlayer(b.playerId)}
                      >
                        <td>
                          <span style={{ color: 'var(--text-muted)', marginRight: '4px' }}>({b.pos})</span>
                          <span style={{ fontWeight: 700, color: 'var(--accent-blue)' }}>{b.playerName}</span>
                        </td>
                        <td>{b.ab}</td>
                        <td style={{ fontWeight: b.hits > 0 ? 800 : 400 }}>{b.hits}</td>
                        <td>{b.rbi}</td>
                        <td style={{ color: b.hr > 0 ? '#DC2626' : undefined, fontWeight: b.hr > 0 ? 800 : 400 }}>{b.hr}</td>
                        <td>{b.bb}</td>
                        <td>{b.so}</td>
                        <td>{b.sb}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="table-scroll" style={{ marginTop: '10px' }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>投手</th>
                      <th>回</th>
                      <th>球数</th>
                      <th>被安</th>
                      <th>奪三</th>
                      <th>与四</th>
                      <th>自責</th>
                    </tr>
                  </thead>
                  <tbody>
                    {side.pitchers.map((p, idx) => (
                      <tr
                        key={`${p.playerId}_${idx}`}
                        className="clickable-row"
                        onClick={() => onSelectPlayer(p.playerId)}
                      >
                        <td>
                          {p.decision && (
                            <span
                              style={{
                                display: 'inline-block',
                                marginRight: '4px',
                                padding: '0 4px',
                                borderRadius: '4px',
                                fontSize: '10px',
                                fontWeight: 800,
                                background:
                                  p.decision === 'W'
                                    ? '#FEE2E2'
                                    : p.decision === 'S'
                                      ? '#FEF3C7'
                                      : '#E2E8F0',
                                color:
                                  p.decision === 'W'
                                    ? '#DC2626'
                                    : p.decision === 'S'
                                      ? '#B45309'
                                      : '#334155',
                              }}
                            >
                              {p.decision === 'W' ? '勝' : p.decision === 'L' ? '敗' : 'S'}
                            </span>
                          )}
                          <span style={{ fontWeight: 700, color: 'var(--accent-blue)' }}>{p.playerName}</span>
                        </td>
                        <td>{formatInnings(p.outs)}</td>
                        <td>{p.pitches}</td>
                        <td>{p.hits}</td>
                        <td>{p.so}</td>
                        <td>{p.bb}</td>
                        <td>{p.er}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
