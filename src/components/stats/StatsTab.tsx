import { useMemo, useState } from 'react';
import {
  calcPlayerOverall,
  calcStandingsFromResults,
  formatAvg,
  formatEra,
  formatInnings,
  formatOps,
  formatSalary,
} from '../../engine/ratings';
import type { GameState, LeagueId, Player } from '../../types';
import { AgeBadge, ConditionBadge, PosPill, StarBadge, TeamBadge } from '../common/Badges';
import { PlayerAvatar } from '../common/PlayerAvatar';

interface Props {
  state: GameState;
  onSelectPlayer: (playerId: string) => void;
  onOpenGame: (gameId: string) => void;
}

type StatsSub = 'team' | 'leaders' | 'standings' | 'explorer' | 'games';

export function StatsTab({ state, onSelectPlayer, onOpenGame }: Props) {
  const userTeam = state.teams[state.userTeamId];
  const [sub, setSub] = useState<StatsSub>('team');
  const [teamStatKind, setTeamStatKind] = useState<'batters' | 'pitchers'>('batters');
  const [sortBatKey, setSortBatKey] = useState<'pa' | 'avg' | 'hr' | 'rbi' | 'ops' | 'sb'>('pa');
  const [sortPitKey, setSortPitKey] = useState<'outs' | 'era' | 'wins' | 'saves' | 'holds' | 'so'>('outs');
  const [leaderLeague, setLeaderLeague] = useState<LeagueId>(userTeam.league);
  const [explorerTeamId, setExplorerTeamId] = useState<string>(userTeam.id);
  const [searchQuery, setSearchQuery] = useState('');

  const allActive = useMemo(
    () => Object.values(state.players).filter((p) => p.teamId && p.rosterStatus !== 'retired'),
    [state.players],
  );

  const userBatters = useMemo(() => {
    const list = allActive.filter((p) => p.teamId === userTeam.id && p.primaryPos !== 'P');
    const opsNum = (p: Player) => {
      const b = p.seasonBatting;
      if (b.ab <= 0) return 0;
      const obp = (b.hits + b.bb + b.hbp) / Math.max(1, b.ab + b.bb + b.hbp + b.sf);
      const tb = b.hits + b.doubles + b.triples * 2 + b.hr * 3;
      return obp + tb / b.ab;
    };
    return [...list].sort((a, b) => {
      if (sortBatKey === 'avg') {
        return (
          b.seasonBatting.hits / Math.max(1, b.seasonBatting.ab) -
          a.seasonBatting.hits / Math.max(1, a.seasonBatting.ab)
        );
      }
      if (sortBatKey === 'ops') return opsNum(b) - opsNum(a);
      return b.seasonBatting[sortBatKey] - a.seasonBatting[sortBatKey];
    });
  }, [allActive, userTeam.id, sortBatKey]);

  const userPitchers = useMemo(() => {
    const list = allActive.filter((p) => p.teamId === userTeam.id && p.primaryPos === 'P');
    return [...list].sort((a, b) => {
      if (sortPitKey === 'era') {
        const ea = a.seasonPitching.outs > 0 ? (a.seasonPitching.er * 27) / a.seasonPitching.outs : 99;
        const eb = b.seasonPitching.outs > 0 ? (b.seasonPitching.er * 27) / b.seasonPitching.outs : 99;
        return ea - eb;
      }
      return b.seasonPitching[sortPitKey] - a.seasonPitching[sortPitKey];
    });
  }, [allActive, userTeam.id, sortPitKey]);

  const cStandings = useMemo(
    () => calcStandingsFromResults(state, state.recentResults, 'central'),
    [state],
  );
  const pStandings = useMemo(
    () => calcStandingsFromResults(state, state.recentResults, 'pacific'),
    [state],
  );

  const leaders = useMemo(() => {
    const lgPlayers = allActive.filter((p) => state.teams[p.teamId!]?.league === leaderLeague);
    const maxGames = Math.max(
      1,
      ...((leaderLeague === 'central' ? cStandings : pStandings).map((s) => s.games) ?? [1]),
    );
    const minPa = Math.max(1, Math.floor(maxGames * 3.1));
    const minOuts = Math.max(1, maxGames * 3);

    const batters = lgPlayers.filter((p) => p.primaryPos !== 'P');
    const qualBatters = batters.filter((p) => p.seasonBatting.pa >= minPa);
    const batPool = qualBatters.length > 0 ? qualBatters : batters.filter((p) => p.seasonBatting.pa >= 10);

    const pitchers = lgPlayers.filter((p) => p.primaryPos === 'P');
    const qualPitchers = pitchers.filter((p) => p.seasonPitching.outs >= minOuts);
    const pitPool = qualPitchers.length > 0 ? qualPitchers : pitchers.filter((p) => p.seasonPitching.outs >= 9);

    return {
      avg: [...batPool]
        .sort((a, b) => b.seasonBatting.hits / Math.max(1, b.seasonBatting.ab) - a.seasonBatting.hits / Math.max(1, a.seasonBatting.ab))
        .slice(0, 5),
      hr: [...batters].sort((a, b) => b.seasonBatting.hr - a.seasonBatting.hr).slice(0, 5),
      rbi: [...batters].sort((a, b) => b.seasonBatting.rbi - a.seasonBatting.rbi).slice(0, 5),
      sb: [...batters].sort((a, b) => b.seasonBatting.sb - a.seasonBatting.sb).slice(0, 5),
      era: [...pitPool]
        .sort((a, b) => (a.seasonPitching.er * 27) / Math.max(1, a.seasonPitching.outs) - (b.seasonPitching.er * 27) / Math.max(1, b.seasonPitching.outs))
        .slice(0, 5),
      wins: [...pitchers].sort((a, b) => b.seasonPitching.wins - a.seasonPitching.wins).slice(0, 5),
      so: [...pitchers].sort((a, b) => b.seasonPitching.so - a.seasonPitching.so).slice(0, 5),
      saves: [...pitchers].sort((a, b) => b.seasonPitching.saves - a.seasonPitching.saves).slice(0, 5),
    };
  }, [allActive, state.teams, leaderLeague, cStandings, pStandings]);

  const explorerList = useMemo(() => {
    const q = searchQuery.trim();
    const pool = q
      ? allActive.filter((p) => p.name.includes(q))
      : allActive.filter((p) => p.teamId === explorerTeamId);
    return [...pool].sort((a, b) => calcPlayerOverall(b) - calcPlayerOverall(a)).slice(0, 60);
  }, [allActive, explorerTeamId, searchQuery]);

  const userGames = useMemo(
    () =>
      state.recentResults
        .filter((g) => g.homeTeamId === userTeam.id || g.awayTeamId === userTeam.id)
        .slice(-30)
        .reverse(),
    [state.recentResults, userTeam.id],
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <div className="seg-tabs">
        <button type="button" className={`seg-tab ${sub === 'team' ? 'active' : ''}`} onClick={() => setSub('team')}>自球団成績</button>
        <button type="button" className={`seg-tab ${sub === 'leaders' ? 'active' : ''}`} onClick={() => setSub('leaders')}>タイトル争い</button>
        <button type="button" className={`seg-tab ${sub === 'standings' ? 'active' : ''}`} onClick={() => setSub('standings')}>順位表</button>
        <button type="button" className={`seg-tab ${sub === 'explorer' ? 'active' : ''}`} onClick={() => setSub('explorer')}>全12球団</button>
        <button type="button" className={`seg-tab ${sub === 'games' ? 'active' : ''}`} onClick={() => setSub('games')}>試合履歴</button>
      </div>

      {/* 1. OWN TEAM STATS */}
      {sub === 'team' && (
        <div className="card">
          <div className="card-header">
            <div style={{ display: 'flex', gap: '6px' }}>
              <button
                type="button"
                className={`btn-secondary btn-sm ${teamStatKind === 'batters' ? 'selected-row' : ''}`}
                onClick={() => setTeamStatKind('batters')}
              >
                野手成績
              </button>
              <button
                type="button"
                className={`btn-secondary btn-sm ${teamStatKind === 'pitchers' ? 'selected-row' : ''}`}
                onClick={() => setTeamStatKind('pitchers')}
              >
                投手成績
              </button>
            </div>
            <span className="section-sub">列見出しタップで並替</span>
          </div>

          {teamStatKind === 'batters' ? (
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>選手</th>
                    <th onClick={() => setSortBatKey('pa')}>打席</th>
                    <th onClick={() => setSortBatKey('avg')}>打率</th>
                    <th onClick={() => setSortBatKey('hr')}>本</th>
                    <th onClick={() => setSortBatKey('rbi')}>打点</th>
                    <th onClick={() => setSortBatKey('ops')}>OPS</th>
                    <th onClick={() => setSortBatKey('sb')}>盗塁</th>
                    <th>四球</th>
                    <th>三振</th>
                    <th>失策</th>
                  </tr>
                </thead>
                <tbody>
                  {userBatters.map((p) => {
                    const b = p.seasonBatting;
                    return (
                      <tr key={p.id} className="clickable-row" onClick={() => onSelectPlayer(p.id)}>
                        <td>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                            <PosPill pos={p.primaryPos} />
                            <span style={{ fontWeight: 700, color: 'var(--accent-blue)' }}>{p.name}</span>
                            <AgeBadge age={p.age} />
                            <ConditionBadge condition={p.condition} />
                          </span>
                        </td>
                        <td>{b.pa}</td>
                        <td style={{ fontWeight: 800 }}>{formatAvg(b.hits, b.ab)}</td>
                        <td>{b.hr}</td>
                        <td>{b.rbi}</td>
                        <td>{formatOps(b.hits, b.doubles, b.triples, b.hr, b.bb, b.hbp, b.ab, b.sf)}</td>
                        <td>{b.sb}</td>
                        <td>{b.bb}</td>
                        <td>{b.so}</td>
                        <td>{b.errors}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>投手</th>
                    <th onClick={() => setSortPitKey('era')}>防御率</th>
                    <th onClick={() => setSortPitKey('outs')}>回</th>
                    <th onClick={() => setSortPitKey('wins')}>勝</th>
                    <th>敗</th>
                    <th onClick={() => setSortPitKey('holds')}>H</th>
                    <th onClick={() => setSortPitKey('saves')}>S</th>
                    <th onClick={() => setSortPitKey('so')}>奪三</th>
                    <th>与四</th>
                    <th>被本</th>
                  </tr>
                </thead>
                <tbody>
                  {userPitchers.map((p) => {
                    const pt = p.seasonPitching;
                    return (
                      <tr key={p.id} className="clickable-row" onClick={() => onSelectPlayer(p.id)}>
                        <td>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                            <span style={{ fontSize: '10px', fontWeight: 800, color: 'var(--text-muted)' }}>
                              {p.pitcherRole}
                            </span>
                            <span style={{ fontWeight: 700, color: 'var(--accent-blue)' }}>{p.name}</span>
                            <AgeBadge age={p.age} />
                            <ConditionBadge condition={p.condition} />
                          </span>
                        </td>
                        <td style={{ fontWeight: 800 }}>{formatEra(pt.er, pt.outs)}</td>
                        <td>{formatInnings(pt.outs)}</td>
                        <td>{pt.wins}</td>
                        <td>{pt.losses}</td>
                        <td>{pt.holds}</td>
                        <td>{pt.saves}</td>
                        <td>{pt.so}</td>
                        <td>{pt.bbAllowed}</td>
                        <td>{pt.hrAllowed}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 2. LEADERS */}
      {sub === 'leaders' && (
        <>
          <div className="seg-tabs">
            <button type="button" className={`seg-tab ${leaderLeague === 'central' ? 'active' : ''}`} onClick={() => setLeaderLeague('central')}>
              セ・リーグ
            </button>
            <button type="button" className={`seg-tab ${leaderLeague === 'pacific' ? 'active' : ''}`} onClick={() => setLeaderLeague('pacific')}>
              パ・リーグ
            </button>
          </div>
          {[
            { title: '首位打者', list: leaders.avg, fmt: (p: Player) => formatAvg(p.seasonBatting.hits, p.seasonBatting.ab) },
            { title: '本塁打王', list: leaders.hr, fmt: (p: Player) => `${p.seasonBatting.hr}本` },
            { title: '打点王', list: leaders.rbi, fmt: (p: Player) => `${p.seasonBatting.rbi}打点` },
            { title: '盗塁王', list: leaders.sb, fmt: (p: Player) => `${p.seasonBatting.sb}盗塁` },
            { title: '最優秀防御率', list: leaders.era, fmt: (p: Player) => formatEra(p.seasonPitching.er, p.seasonPitching.outs) },
            { title: '最多勝', list: leaders.wins, fmt: (p: Player) => `${p.seasonPitching.wins}勝` },
            { title: '最多奪三振', list: leaders.so, fmt: (p: Player) => `${p.seasonPitching.so}個` },
            { title: '最多セーブ', list: leaders.saves, fmt: (p: Player) => `${p.seasonPitching.saves}S` },
          ].map((cat) => (
            <div key={cat.title} className="card">
              <div className="card-header" style={{ marginBottom: '6px' }}>
                <h3 className="card-title">{cat.title}</h3>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                {cat.list.map((p, idx) => (
                  <button
                    key={p.id}
                    type="button"
                    className={`player-row ${p.teamId === userTeam.id ? 'selected-row' : ''}`}
                    style={{ width: '100%', textAlign: 'left', padding: '7px 9px' }}
                    onClick={() => onSelectPlayer(p.id)}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span className="tabular" style={{ width: '14px', fontWeight: 900, color: idx === 0 ? '#D97706' : 'var(--text-muted)' }}>
                        {idx + 1}
                      </span>
                      <PlayerAvatar
                        player={p}
                        teamColor={state.teams[p.teamId!]?.color}
                        secondaryColor={state.teams[p.teamId!]?.secondaryColor}
                        size={26}
                      />
                      <TeamBadge team={state.teams[p.teamId!]} />
                      <span style={{ fontWeight: 800 }}>{p.name}</span>
                      <StarBadge player={p} />
                      <AgeBadge age={p.age} />
                    </div>
                    <span className="tabular" style={{ fontWeight: 900 }}>{cat.fmt(p)}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </>
      )}

      {/* 3. STANDINGS */}
      {sub === 'standings' && (
        <>
          {[
            { label: 'セ・リーグ順位表', rows: cStandings },
            { label: 'パ・リーグ順位表', rows: pStandings },
          ].map((blk) => (
            <div key={blk.label} className="card">
              <div className="card-header">
                <h3 className="card-title">{blk.label}</h3>
              </div>
              <div className="table-scroll">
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
                      <th>得点</th>
                      <th>失点</th>
                    </tr>
                  </thead>
                  <tbody>
                    {blk.rows.map((s, idx) => {
                      const t = state.teams[s.teamId];
                      return (
                        <tr key={t.id} className={t.id === userTeam.id ? 'user-row' : ''}>
                          <td>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                              <span style={{ width: '14px', fontWeight: 800 }}>{idx + 1}</span>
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
                          <td>{s.runsScored}</td>
                          <td>{s.runsAllowed}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </>
      )}

      {/* 4. 12-TEAM EXPLORER */}
      {sub === 'explorer' && (
        <div className="card">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '10px' }}>
            <input
              type="text"
              className="input-field"
              placeholder="選手名で全12球団を検索..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {!searchQuery.trim() && (
              <select
                aria-label="球団選択"
                className="select-field"
                value={explorerTeamId}
                onChange={(e) => setExplorerTeamId(e.target.value)}
              >
                {state.teamOrder.map((tid) => (
                  <option key={tid} value={tid}>
                    {state.teams[tid].name}
                  </option>
                ))}
              </select>
            )}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {explorerList.map((p) => (
              <button
                key={p.id}
                type="button"
                className="player-row"
                style={{ width: '100%', textAlign: 'left' }}
                onClick={() => onSelectPlayer(p.id)}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                  <PlayerAvatar
                    player={p}
                    teamColor={state.teams[p.teamId!]?.color}
                    secondaryColor={state.teams[p.teamId!]?.secondaryColor}
                    size={32}
                  />
                  <TeamBadge team={state.teams[p.teamId!]} />
                  <PosPill pos={p.primaryPos} />
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
                      <span style={{ fontWeight: 800 }}>{p.name}</span>
                      <StarBadge player={p} />
                      <AgeBadge age={p.age} />
                    </div>
                    <div className="tabular section-sub">
                      {p.rosterStatus === 'ichigun' ? '1軍' : '2軍'} / {formatSalary(p.contract.salary)}
                    </div>
                  </div>
                </div>
                <span className="tabular" style={{ fontSize: '12px', fontWeight: 800 }}>
                  {p.primaryPos === 'P'
                    ? `防${formatEra(p.seasonPitching.er, p.seasonPitching.outs)}`
                    : `${formatAvg(p.seasonBatting.hits, p.seasonBatting.ab)} ${p.seasonBatting.hr}本`}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 5. GAME LOG */}
      {sub === 'games' && (
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">{userTeam.shortName} 試合結果履歴</h3>
          </div>
          {userGames.length === 0 ? (
            <div className="section-sub">まだ試合が消化されていません。</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {userGames.map((g) => {
                const isHome = g.homeTeamId === userTeam.id;
                const opp = state.teams[isHome ? g.awayTeamId : g.homeTeamId];
                const uScore = isHome ? g.homeScore : g.awayScore;
                const oScore = isHome ? g.awayScore : g.homeScore;
                return (
                  <button
                    key={g.id}
                    type="button"
                    className="player-row"
                    style={{ width: '100%', textAlign: 'left' }}
                    onClick={() => onOpenGame(g.id)}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span className="tabular section-sub">{g.dateLabel}</span>
                      <TeamBadge team={opp} />
                      <span style={{ fontWeight: 800 }}>{isHome ? 'vs' : '@'} {opp.shortName}</span>
                    </div>
                    <span className="tabular" style={{ fontWeight: 900 }}>
                      {uScore} - {oScore} ›
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
