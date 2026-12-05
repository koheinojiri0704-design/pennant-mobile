import { useState } from 'react';
import { MAX_ICHIGUN_FOREIGN, MAX_ICHIGUN_PLAYERS } from '../../engine/aiManager';
import {
  calcDefenseAtPos,
  calcPlayerOverall,
  formatAvg,
  formatEra,
  formatInnings,
  posLabelJa,
  velocityToRank,
} from '../../engine/ratings';
import {
  assignBenchPlayerToLineupSlot,
  autoOptimizeUserIchigunRoster,
  autoOptimizeUserLineups,
  autoOptimizeUserPitching,
  demotePlayerToNigun,
  promotePlayerToIchigun,
  setLineupSlotPosition,
  swapUserLineupSlot,
  updateUserStrategy,
} from '../../engine/rosterActions';
import type { GameState, Player, Position } from '../../types';
import { AgeBadge, ConditionBadge, InjuryPill, MiniRankStat, PosPill, StarBadge } from '../common/Badges';
import { PlayerAvatar } from '../common/PlayerAvatar';
import { FieldDiamond } from './FieldDiamond';
import { TeamAnalysisView } from './TeamAnalysisView';

interface Props {
  state: GameState;
  subTab: 'lineup' | 'pitching' | 'farm' | 'analysis' | 'strategy';
  setSubTab: (t: 'lineup' | 'pitching' | 'farm' | 'analysis' | 'strategy') => void;
  mutateGame: (fn: (draft: GameState) => void) => void;
  onSelectPlayer: (playerId: string) => void;
  notify: (msg: string) => void;
}

const POS_OPTIONS: (Position | 'DH')[] = ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'DH'];

export function RosterTab({
  state,
  subTab,
  setSubTab,
  mutateGame,
  onSelectPlayer,
  notify,
}: Props) {
  const userTeam = state.teams[state.userTeamId];
  const [useDH, setUseDH] = useState<boolean>(userTeam.league === 'pacific');
  const [swapSourceIdx, setSwapSourceIdx] = useState<number | null>(null);
  const [farmFilter, setFarmFilter] = useState<'all' | 'P' | 'B'>('all');
  const [pitchSwapIdx, setPitchSwapIdx] = useState<number | null>(null);

  const teamPlayers = Object.values(state.players).filter(
    (p) => p.teamId === userTeam.id && p.rosterStatus !== 'retired',
  );
  const ichigun = teamPlayers.filter((p) => p.rosterStatus === 'ichigun');
  const nigun = teamPlayers.filter((p) => p.rosterStatus === 'nigun');

  const activeLineup = useDH ? userTeam.lineupDH : userTeam.lineupNoDH;
  const starterIds = new Set(activeLineup.map((s) => s.playerId));
  const benchBatters = ichigun
    .filter((p) => p.primaryPos !== 'P' && !p.injury && !starterIds.has(p.id))
    .sort((a, b) => calcPlayerOverall(b) - calcPlayerOverall(a));

  const igPitchers = ichigun
    .filter((p) => p.primaryPos === 'P' && !p.injury)
    .sort((a, b) => calcPlayerOverall(b) - calcPlayerOverall(a));
  const rotSet = new Set(userTeam.rotation);
  const relievers = igPitchers.filter((p) => !rotSet.has(p.id));

  const setBullpenRole = (pid: string, role: 'CL' | 'SU' | 'MR' | 'LR') => {
    mutateGame((draft) => {
      const t = draft.teams[draft.userTeamId];
      // Remove from rotation & all bullpen arrays
      t.rotation = t.rotation.filter((id) => id !== pid);
      if (t.bullpen.closerId === pid) t.bullpen.closerId = null;
      t.bullpen.setupIds = t.bullpen.setupIds.filter((id) => id !== pid);
      t.bullpen.middleIds = t.bullpen.middleIds.filter((id) => id !== pid);
      t.bullpen.longIds = t.bullpen.longIds.filter((id) => id !== pid);

      if (role === 'CL') {
        if (t.bullpen.closerId) t.bullpen.setupIds.push(t.bullpen.closerId);
        t.bullpen.closerId = pid;
      } else if (role === 'SU') {
        t.bullpen.setupIds.push(pid);
      } else if (role === 'MR') {
        t.bullpen.middleIds.push(pid);
      } else {
        t.bullpen.longIds.push(pid);
      }
    });
  };

  const getBullpenRole = (pid: string): 'CL' | 'SU' | 'MR' | 'LR' => {
    if (userTeam.bullpen.closerId === pid) return 'CL';
    if (userTeam.bullpen.setupIds.includes(pid)) return 'SU';
    if (userTeam.bullpen.middleIds.includes(pid)) return 'MR';
    return 'LR';
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <div className="seg-tabs">
        <button type="button" className={`seg-tab ${subTab === 'lineup' ? 'active' : ''}`} onClick={() => setSubTab('lineup')}>
          スタメン
        </button>
        <button type="button" className={`seg-tab ${subTab === 'pitching' ? 'active' : ''}`} onClick={() => setSubTab('pitching')}>
          投手起用
        </button>
        <button type="button" className={`seg-tab ${subTab === 'farm' ? 'active' : ''}`} onClick={() => setSubTab('farm')}>
          1軍/2軍
        </button>
        <button type="button" className={`seg-tab ${subTab === 'analysis' ? 'active' : ''}`} onClick={() => setSubTab('analysis')}>
          戦力分析
        </button>
        <button type="button" className={`seg-tab ${subTab === 'strategy' ? 'active' : ''}`} onClick={() => setSubTab('strategy')}>
          采配・育成
        </button>
      </div>

      {/* SUBTAB 1: LINEUP */}
      {subTab === 'lineup' && (
        <>
          <div className="card">
            <div className="card-header">
              <div style={{ display: 'flex', gap: '6px' }}>
                <button
                  type="button"
                  className={`btn-secondary btn-sm ${!useDH ? 'selected-row' : ''}`}
                  style={{ borderColor: !useDH ? 'var(--accent-blue)' : undefined }}
                  onClick={() => {
                    setUseDH(false);
                    setSwapSourceIdx(null);
                  }}
                >
                  DHなし
                </button>
                <button
                  type="button"
                  className={`btn-secondary btn-sm ${useDH ? 'selected-row' : ''}`}
                  style={{ borderColor: useDH ? 'var(--accent-blue)' : undefined }}
                  onClick={() => {
                    setUseDH(true);
                    setSwapSourceIdx(null);
                  }}
                >
                  DHあり
                </button>
              </div>
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={() => {
                  mutateGame((draft) => autoOptimizeUserLineups(draft));
                  setSwapSourceIdx(null);
                  notify('最適オーダーに自動編成しました');
                }}
              >
                おまかせ編成
              </button>
            </div>

            <FieldDiamond
              lineup={activeLineup}
              players={state.players}
              useDH={useDH}
              onSelectPlayer={onSelectPlayer}
            />

            <div className="section-sub" style={{ textAlign: 'center', marginTop: '8px' }}>
              {swapSourceIdx !== null
                ? `${swapSourceIdx + 1}番と入れ替える選手（打順または控え）をタップ`
                : '「入替」ボタンで打順入れ替え・控えとの交代ができます'}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginTop: '8px' }}>
              {activeLineup.map((slot, idx) => {
                if (slot.position === 'P' || slot.playerId === 'PITCHER_SLOT') {
                  return (
                    <div key={`slot_${idx}`} className="player-row" style={{ background: '#F8FAFC' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span className="tabular" style={{ width: '18px', fontWeight: 900 }}>{idx + 1}</span>
                        <PosPill pos="P" />
                        <span style={{ fontWeight: 700, color: 'var(--text-secondary)' }}>先発投手（自動登板）</span>
                      </div>
                    </div>
                  );
                }

                const pl = state.players[slot.playerId];
                if (!pl) return null;
                const isSelected = swapSourceIdx === idx;
                const def = calcDefenseAtPos(pl, slot.position);

                return (
                  <div key={`slot_${idx}`} className={`player-row ${isSelected ? 'selected-row' : ''}`}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0, flex: 1 }}>
                      <span className="tabular" style={{ width: '14px', fontWeight: 900, fontSize: '13px', flexShrink: 0 }}>
                        {idx + 1}
                      </span>
                      <select
                        aria-label={`${idx + 1}番守備位置`}
                        className="select-field"
                        style={{ width: '48px', minHeight: '30px', padding: '2px 3px', fontSize: '11px', fontWeight: 800, flexShrink: 0 }}
                        value={slot.position}
                        onChange={(e) => {
                          const pos = e.target.value as Position | 'DH';
                          mutateGame((draft) => setLineupSlotPosition(draft, useDH, idx, pos));
                        }}
                      >
                        {POS_OPTIONS.filter((po) => useDH || po !== 'DH').map((po) => (
                          <option key={po} value={po}>
                            {posLabelJa(po)}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        style={{ display: 'flex', alignItems: 'center', gap: '7px', textAlign: 'left', minWidth: 0, flex: 1 }}
                        onClick={() => onSelectPlayer(pl.id)}
                      >
                        <PlayerAvatar
                          player={pl}
                          teamColor={userTeam.color}
                          secondaryColor={userTeam.secondaryColor}
                          size={32}
                        />
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
                            <span style={{ fontWeight: 800, fontSize: '13px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {pl.name}
                            </span>
                            <AgeBadge age={pl.age} />
                            <StarBadge player={pl} />
                            <ConditionBadge condition={pl.condition} />
                          </div>
                          <div className="tabular section-sub" style={{ display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap', marginTop: '2px' }}>
                            <span>{formatAvg(pl.seasonBatting.hits, pl.seasonBatting.ab)}</span>
                            <span>{pl.seasonBatting.hr}本</span>
                            <MiniRankStat label="ミ" value={pl.batter.contact} />
                            <MiniRankStat label="パ" value={pl.batter.power} />
                            <MiniRankStat label="走" value={pl.batter.speed} />
                            {def.proficiency < 75 && slot.position !== 'DH' && (
                              <span style={{ color: '#D97706', fontWeight: 800 }}>適{def.proficiency}%</span>
                            )}
                          </div>
                        </div>
                      </button>
                    </div>
                    <button
                      type="button"
                      className={`btn-secondary btn-sm ${isSelected ? 'selected-row' : ''}`}
                      onClick={() => {
                        if (swapSourceIdx === null) {
                          setSwapSourceIdx(idx);
                        } else if (swapSourceIdx === idx) {
                          setSwapSourceIdx(null);
                        } else {
                          const fromIdx = swapSourceIdx;
                          mutateGame((draft) => swapUserLineupSlot(draft, useDH, fromIdx, idx));
                          setSwapSourceIdx(null);
                        }
                      }}
                    >
                      {isSelected ? '選択中' : '入替'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <h3 className="card-title">1軍控え野手（{benchBatters.length}名）</h3>
              <span className="section-sub">スタメン入替中にタップで交代</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {benchBatters.map((pl) => (
                <div key={pl.id} className="player-row">
                  <button
                    type="button"
                    style={{ display: 'flex', alignItems: 'center', gap: '7px', textAlign: 'left', flex: 1, minWidth: 0 }}
                    onClick={() => onSelectPlayer(pl.id)}
                  >
                    <PlayerAvatar
                      player={pl}
                      teamColor={userTeam.color}
                      secondaryColor={userTeam.secondaryColor}
                      size={32}
                    />
                    <PosPill pos={pl.primaryPos} />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
                        <span style={{ fontWeight: 800 }}>{pl.name}</span>
                        <AgeBadge age={pl.age} />
                        <StarBadge player={pl} />
                        <ConditionBadge condition={pl.condition} />
                      </div>
                      <div className="tabular section-sub" style={{ display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap', marginTop: '2px' }}>
                        <span>{formatAvg(pl.seasonBatting.hits, pl.seasonBatting.ab)} {pl.seasonBatting.hr}本</span>
                        <MiniRankStat label="ミ" value={pl.batter.contact} />
                        <MiniRankStat label="パ" value={pl.batter.power} />
                        <MiniRankStat label="走" value={pl.batter.speed} />
                      </div>
                    </div>
                  </button>
                  {swapSourceIdx !== null && (
                    <button
                      type="button"
                      className="btn-primary btn-sm"
                      style={{ minHeight: '32px' }}
                      onClick={() => {
                        const targetIdx = swapSourceIdx;
                        mutateGame((draft) => assignBenchPlayerToLineupSlot(draft, useDH, targetIdx, pl.id));
                        setSwapSourceIdx(null);
                      }}
                    >
                      投入
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {/* SUBTAB 2: PITCHING STAFF */}
      {subTab === 'pitching' && (
        <>
          <div className="card">
            <div className="card-header">
              <h3 className="card-title">先発ローテーション（{userTeam.rotation.length}名）</h3>
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={() => {
                  mutateGame((draft) => autoOptimizeUserPitching(draft));
                  setPitchSwapIdx(null);
                  notify('投手起用を自動編成しました');
                }}
              >
                おまかせ起用
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {userTeam.rotation.map((pid, idx) => {
                const p = state.players[pid];
                if (!p) return null;
                const isNext = idx === userTeam.rotationIndex % Math.max(1, userTeam.rotation.length);
                const isSel = pitchSwapIdx === idx;
                return (
                  <div key={pid} className={`player-row ${isSel ? 'selected-row' : ''}`}>
                    <button
                      type="button"
                      style={{ display: 'flex', alignItems: 'center', gap: '7px', textAlign: 'left', flex: 1, minWidth: 0 }}
                      onClick={() => onSelectPlayer(p.id)}
                    >
                      <span className="tabular" style={{ width: '14px', fontWeight: 900, flexShrink: 0 }}>{idx + 1}</span>
                      <PlayerAvatar
                        player={p}
                        teamColor={userTeam.color}
                        secondaryColor={userTeam.secondaryColor}
                        size={32}
                      />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
                          <span style={{ fontWeight: 800 }}>{p.name}</span>
                          <StarBadge player={p} />
                          <AgeBadge age={p.age} />
                          {isNext && (
                            <span style={{ fontSize: '10px', fontWeight: 800, background: '#DBEAFE', color: '#1E40AF', padding: '1px 5px', borderRadius: '4px' }}>
                              次戦先発
                            </span>
                          )}
                          <ConditionBadge condition={p.condition} />
                        </div>
                        <div className="tabular section-sub" style={{ display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap', marginTop: '2px' }}>
                          <MiniRankStat
                            label="球"
                            rankOverride={velocityToRank(p.pitcher.velocity)}
                            displayText={`${p.pitcher.velocity}km`}
                          />
                          <MiniRankStat label="コ" value={p.pitcher.control} />
                          <MiniRankStat label="ス" value={p.pitcher.stamina} />
                          <span>防{formatEra(p.seasonPitching.er, p.seasonPitching.outs)}</span>
                          <span>疲{p.fatigue}%</span>
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      className="btn-secondary btn-sm"
                      onClick={() => {
                        if (pitchSwapIdx === null) {
                          setPitchSwapIdx(idx);
                        } else if (pitchSwapIdx === idx) {
                          setPitchSwapIdx(null);
                        } else {
                          const a = pitchSwapIdx;
                          mutateGame((draft) => {
                            const rot = [...draft.teams[draft.userTeamId].rotation];
                            const tmp = rot[a];
                            rot[a] = rot[idx];
                            rot[idx] = tmp;
                            draft.teams[draft.userTeamId].rotation = rot;
                          });
                          setPitchSwapIdx(null);
                        }
                      }}
                    >
                      {isSel ? '選択中' : '順替'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <h3 className="card-title">中継ぎ・抑え・ローテ入替（{relievers.length}名）</h3>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {relievers.map((p) => {
                const role = getBullpenRole(p.id);
                return (
                  <div key={p.id} className="player-row">
                    <button
                      type="button"
                      style={{ display: 'flex', alignItems: 'center', gap: '7px', textAlign: 'left', flex: 1, minWidth: 0 }}
                      onClick={() => onSelectPlayer(p.id)}
                    >
                      <PlayerAvatar
                        player={p}
                        teamColor={userTeam.color}
                        secondaryColor={userTeam.secondaryColor}
                        size={32}
                      />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
                          <span style={{ fontWeight: 800 }}>{p.name}</span>
                          <StarBadge player={p} />
                          <AgeBadge age={p.age} />
                          <ConditionBadge condition={p.condition} />
                        </div>
                        <div className="tabular section-sub" style={{ display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap', marginTop: '2px' }}>
                          <MiniRankStat
                            label="球"
                            rankOverride={velocityToRank(p.pitcher.velocity)}
                            displayText={`${p.pitcher.velocity}km`}
                          />
                          <MiniRankStat label="コ" value={p.pitcher.control} />
                          <span>防{formatEra(p.seasonPitching.er, p.seasonPitching.outs)} {p.seasonPitching.holds}H {p.seasonPitching.saves}S</span>
                        </div>
                      </div>
                    </button>
                    <select
                      aria-label={`${p.name}の役割`}
                      className="select-field"
                      style={{ width: '92px', minHeight: '34px', padding: '2px 6px', fontSize: '11px', fontWeight: 700 }}
                      value={role}
                      onChange={(e) => setBullpenRole(p.id, e.target.value as 'CL' | 'SU' | 'MR' | 'LR')}
                    >
                      <option value="CL">抑え</option>
                      <option value="SU">勝ちパ</option>
                      <option value="MR">中継ぎ</option>
                      <option value="LR">ロング</option>
                    </select>
                    {pitchSwapIdx !== null && (
                      <button
                        type="button"
                        className="btn-primary btn-sm"
                        style={{ minHeight: '34px' }}
                        onClick={() => {
                          const targetIdx = pitchSwapIdx;
                          mutateGame((draft) => {
                            const t = draft.teams[draft.userTeamId];
                            const oldSpId = t.rotation[targetIdx];
                            t.rotation[targetIdx] = p.id;
                            t.bullpen.setupIds = t.bullpen.setupIds.filter((id) => id !== p.id);
                            t.bullpen.middleIds = t.bullpen.middleIds.filter((id) => id !== p.id);
                            t.bullpen.longIds = t.bullpen.longIds.filter((id) => id !== p.id);
                            if (t.bullpen.closerId === p.id) t.bullpen.closerId = null;
                            if (oldSpId) t.bullpen.longIds.push(oldSpId);
                          });
                          setPitchSwapIdx(null);
                        }}
                      >
                        先発へ
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}

      {/* SUBTAB 3: 1軍 / 2軍 */}
      {subTab === 'farm' && (
        <>
          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 800, fontSize: '13px' }}>
                  1軍登録：<span className="tabular">{ichigun.length}/{MAX_ICHIGUN_PLAYERS}人</span>
                  （外国人 <span className="tabular">{ichigun.filter((p) => p.isForeign).length}/{MAX_ICHIGUN_FOREIGN}人</span>）
                </div>
                <div className="section-sub">抹消後10日間再登録不可</div>
              </div>
              <button
                type="button"
                className="btn-secondary btn-sm"
                style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
                onClick={() => {
                  let msg = '1軍/2軍をおまかせ入替しました';
                  mutateGame((draft) => {
                    const res = autoOptimizeUserIchigunRoster(draft);
                    msg = res.message;
                  });
                  notify(msg);
                }}
              >
                おまかせ入替
              </button>
            </div>
            <div className="seg-tabs">
              <button type="button" className={`seg-tab ${farmFilter === 'all' ? 'active' : ''}`} onClick={() => setFarmFilter('all')}>
                全員
              </button>
              <button type="button" className={`seg-tab ${farmFilter === 'P' ? 'active' : ''}`} onClick={() => setFarmFilter('P')}>
                投手
              </button>
              <button type="button" className={`seg-tab ${farmFilter === 'B' ? 'active' : ''}`} onClick={() => setFarmFilter('B')}>
                野手
              </button>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <h3 className="card-title">1軍メンバー（{ichigun.length}名）</h3>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {ichigun
                .filter((p) => (farmFilter === 'P' ? p.primaryPos === 'P' : farmFilter === 'B' ? p.primaryPos !== 'P' : true))
                .sort((a, b) => (b.injury ? 1 : 0) - (a.injury ? 1 : 0) || calcPlayerOverall(b) - calcPlayerOverall(a))
                .map((p: Player) => (
                  <div key={p.id} className="player-row">
                    <button
                      type="button"
                      style={{ display: 'flex', alignItems: 'center', gap: '7px', textAlign: 'left', flex: 1, minWidth: 0 }}
                      onClick={() => onSelectPlayer(p.id)}
                    >
                      <PlayerAvatar
                        player={p}
                        teamColor={userTeam.color}
                        secondaryColor={userTeam.secondaryColor}
                        size={32}
                      />
                      <PosPill pos={p.primaryPos} />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
                          <span style={{ fontWeight: 800 }}>{p.name}</span>
                          <StarBadge player={p} />
                          <AgeBadge age={p.age} />
                          {p.isForeign && <span className="section-sub">(外)</span>}
                          <ConditionBadge condition={p.condition} />
                          <InjuryPill player={p} />
                        </div>
                        <div className="tabular section-sub">
                          {p.primaryPos === 'P'
                            ? `防${formatEra(p.seasonPitching.er, p.seasonPitching.outs)} ${p.seasonPitching.wins}勝${p.seasonPitching.losses}敗 / 疲労${p.fatigue}%`
                            : `${formatAvg(p.seasonBatting.hits, p.seasonBatting.ab)} ${p.seasonBatting.hr}本 ${p.seasonBatting.rbi}点`}
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      className="btn-danger btn-sm"
                      onClick={() => {
                        let res = { ok: false, error: '' };
                        mutateGame((draft) => {
                          const r = demotePlayerToNigun(draft, p.id);
                          res = { ok: r.ok, error: r.error ?? '' };
                        });
                        if (!res.ok && res.error) notify(res.error);
                        else notify(`${p.name}を2軍へ登録抹消しました`);
                      }}
                    >
                      抹消
                    </button>
                  </div>
                ))}
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <h3 className="card-title">2軍メンバー（{nigun.length}名）</h3>
              <span className="section-sub">2軍成績もリアルタイム更新</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {nigun
                .filter((p) => (farmFilter === 'P' ? p.primaryPos === 'P' : farmFilter === 'B' ? p.primaryPos !== 'P' : true))
                .sort((a, b) => calcPlayerOverall(b) - calcPlayerOverall(a))
                .map((p: Player) => {
                  const cooldownLeft =
                    state.phase === 'regular' ? Math.max(0, p.demotedUntilDay - state.seasonDay) : 0;
                  return (
                    <div key={p.id} className="player-row">
                      <button
                        type="button"
                        style={{ display: 'flex', alignItems: 'center', gap: '7px', textAlign: 'left', flex: 1, minWidth: 0 }}
                        onClick={() => onSelectPlayer(p.id)}
                      >
                        <PlayerAvatar
                          player={p}
                          teamColor={userTeam.color}
                          secondaryColor={userTeam.secondaryColor}
                          size={32}
                        />
                        <PosPill pos={p.primaryPos} />
                        <div style={{ minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
                            <span style={{ fontWeight: 800 }}>{p.name}</span>
                            <StarBadge player={p} />
                            <AgeBadge age={p.age} />
                            <ConditionBadge condition={p.condition} />
                            <InjuryPill player={p} />
                            {cooldownLeft > 0 && (
                              <span style={{ fontSize: '10px', color: '#D97706', fontWeight: 800 }}>
                                あと{cooldownLeft}日
                              </span>
                            )}
                          </div>
                          <div className="tabular section-sub">
                            2軍：
                            {p.primaryPos === 'P'
                              ? `${formatInnings(p.farmStats.outs)}回 防${formatEra(p.farmStats.er, p.farmStats.outs)} ${p.farmStats.pSo}奪三`
                              : `${formatAvg(p.farmStats.hits, p.farmStats.ab)} ${p.farmStats.hr}本 ${p.farmStats.rbi}点`}
                          </div>
                        </div>
                      </button>
                      <button
                        type="button"
                        className="btn-primary btn-sm"
                        style={{ minHeight: '34px' }}
                        disabled={Boolean(p.injury) || cooldownLeft > 0}
                        onClick={() => {
                          let res = { ok: false, error: '' };
                          mutateGame((draft) => {
                            const r = promotePlayerToIchigun(draft, p.id);
                            res = { ok: r.ok, error: r.error ?? '' };
                          });
                          if (!res.ok && res.error) notify(res.error);
                          else notify(`${p.name}を1軍登録しました`);
                        }}
                      >
                        1軍昇格
                      </button>
                    </div>
                  );
                })}
            </div>
          </div>
        </>
      )}

      {/* SUBTAB 3.5: ROSTER ANALYSIS */}
      {subTab === 'analysis' && (
        <TeamAnalysisView state={state} onSelectPlayer={onSelectPlayer} />
      )}

      {/* SUBTAB 4: STRATEGY & PRACTICE */}
      {subTab === 'strategy' && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <h3 className="card-title">監督采配・チーム練習方針</h3>

          <div>
            <label htmlFor="strat-hook" className="section-sub" style={{ display: 'block', marginBottom: '4px' }}>
              投手継投タイミング
            </label>
            <select
              id="strat-hook"
              className="select-field"
              value={userTeam.strategy.pitchingHook}
              onChange={(e) =>
                mutateGame((draft) =>
                  updateUserStrategy(draft, {
                    pitchingHook: e.target.value as typeof userTeam.strategy.pitchingHook,
                  }),
                )
              }
            >
              <option value="aggressive">早め（スタミナ消耗前に積極的に継投）</option>
              <option value="normal">標準</option>
              <option value="patient">先発引っ張る（球数多めで完投重視）</option>
            </select>
          </div>

          <div>
            <label htmlFor="strat-steal" className="section-sub" style={{ display: 'block', marginBottom: '4px' }}>
              盗塁積極度
            </label>
            <select
              id="strat-steal"
              className="select-field"
              value={userTeam.strategy.stealAggression}
              onChange={(e) =>
                mutateGame((draft) =>
                  updateUserStrategy(draft, {
                    stealAggression: e.target.value as typeof userTeam.strategy.stealAggression,
                  }),
                )
              }
            >
              <option value="high">積極的（俊足選手が積極的に走る）</option>
              <option value="normal">標準</option>
              <option value="low">慎重（盗塁死を抑える）</option>
            </select>
          </div>

          <div>
            <label htmlFor="strat-bunt" className="section-sub" style={{ display: 'block', marginBottom: '4px' }}>
              送りバント頻度
            </label>
            <select
              id="strat-bunt"
              className="select-field"
              value={userTeam.strategy.buntFreq}
              onChange={(e) =>
                mutateGame((draft) =>
                  updateUserStrategy(draft, {
                    buntFreq: e.target.value as typeof userTeam.strategy.buntFreq,
                  }),
                )
              }
            >
              <option value="high">バント多用（終盤接戦・投手打席で確実に送る）</option>
              <option value="normal">標準</option>
              <option value="low">強攻策（強打を優先）</option>
            </select>
          </div>

          <div>
            <label htmlFor="strat-prac" className="section-sub" style={{ display: 'block', marginBottom: '4px' }}>
              チーム全体練習方針
            </label>
            <select
              id="strat-prac"
              className="select-field"
              value={userTeam.strategy.teamPractice}
              onChange={(e) =>
                mutateGame((draft) =>
                  updateUserStrategy(draft, {
                    teamPractice: e.target.value as typeof userTeam.strategy.teamPractice,
                  }),
                )
              }
            >
              <option value="balanced">バランス練習（全体を満遍なく育成）</option>
              <option value="batting">打撃強化</option>
              <option value="pitching">投手強化</option>
              <option value="defense">守備・走塁強化</option>
              <option value="conditioning">コンディショニング重視（疲労回復↑・ケガ予防）</option>
            </select>
          </div>
        </div>
      )}
    </div>
  );
}
