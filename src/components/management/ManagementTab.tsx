import { useState } from 'react';
import {
  FACILITY_DESCRIPTIONS,
  FACILITY_MAINTENANCE_PER_LV,
  FACILITY_UPGRADE_COSTS,
} from '../../engine/finance';
import { signForeignCandidate } from '../../engine/offseason';
import { calcPlayerOverall, formatFunds, formatSalary } from '../../engine/ratings';
import {
  respondToPendingTradeOffer,
  upgradeUserFacility,
} from '../../engine/rosterActions';
import { TRADE_DEADLINE_DAY } from '../../engine/seasonController';
import { evaluateTradeProposal, executeTrade } from '../../engine/trade';
import type { GameState, TeamFacilities } from '../../types';
import { AgeBadge, PosPill, RankBadge, StarBadge, TeamBadge } from '../common/Badges';
import { PendingTradeOfferCard } from '../common/PendingTradeOfferCard';
import { PlayerAvatar } from '../common/PlayerAvatar';
import { PositionNeedStrip } from '../roster/PositionNeedStrip';

interface Props {
  state: GameState;
  mutateGame: (fn: (draft: GameState) => void) => void;
  onSelectPlayer: (playerId: string) => void;
  notify: (msg: string) => void;
}

type MgmtSub = 'finance' | 'facilities' | 'trade' | 'market' | 'history';

export function ManagementTab({ state, mutateGame, onSelectPlayer, notify }: Props) {
  const userTeam = state.teams[state.userTeamId];
  const [sub, setSub] = useState<MgmtSub>('finance');

  // Trade builder state
  const cpuTeams = state.teamOrder.filter((id) => id !== userTeam.id);
  const [partnerId, setPartnerId] = useState<string>(cpuTeams[0]);
  const [userGiveIds, setUserGiveIds] = useState<string[]>([]);
  const [cpuGiveIds, setCpuGiveIds] = useState<string[]>([]);
  const [cashFromUser, setCashFromUser] = useState<number>(0);

  const teamPlayers = Object.values(state.players)
    .filter((p) => p.teamId === userTeam.id && p.rosterStatus !== 'retired')
    .sort((a, b) => calcPlayerOverall(b) - calcPlayerOverall(a));
  const partnerPlayers = Object.values(state.players)
    .filter((p) => p.teamId === partnerId && p.rosterStatus !== 'retired')
    .sort((a, b) => calcPlayerOverall(b) - calcPlayerOverall(a));

  const payrollTotal = teamPlayers.reduce((sum, p) => sum + p.contract.salary, 0);
  const maintenanceAnnual =
    (userTeam.facilities.scout +
      userTeam.facilities.training +
      userTeam.facilities.medical +
      userTeam.facilities.marketing) *
    FACILITY_MAINTENANCE_PER_LV;

  const isPastDeadline = state.phase === 'regular' && state.seasonDay > TRADE_DEADLINE_DAY;
  const partnerTeam = state.teams[partnerId];

  const tradeEval = evaluateTradeProposal(
    userTeam,
    partnerTeam,
    userGiveIds,
    cpuGiveIds,
    cashFromUser,
    state.players,
  );

  const freeAgents = Object.values(state.players)
    .filter((p) => p.rosterStatus === 'free_agent')
    .sort((a, b) => calcPlayerOverall(b) - calcPlayerOverall(a));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      <div className="seg-tabs">
        <button type="button" className={`seg-tab ${sub === 'finance' ? 'active' : ''}`} onClick={() => setSub('finance')}>収支・予算</button>
        <button type="button" className={`seg-tab ${sub === 'facilities' ? 'active' : ''}`} onClick={() => setSub('facilities')}>設備投資</button>
        <button type="button" className={`seg-tab ${sub === 'trade' ? 'active' : ''}`} onClick={() => setSub('trade')}>トレード</button>
        <button type="button" className={`seg-tab ${sub === 'market' ? 'active' : ''}`} onClick={() => setSub('market')}>補強</button>
        <button type="button" className={`seg-tab ${sub === 'history' ? 'active' : ''}`} onClick={() => setSub('history')}>球団史</button>
      </div>

      {/* 1. FINANCE */}
      {sub === 'finance' && (
        <>
          <div className="card" style={{ background: 'linear-gradient(135deg, #0F1D33 0%, #1E293B 100%)', color: '#FFFFFF' }}>
            <div style={{ fontSize: '11px', color: '#CBD5E1' }}>現在の球団資金</div>
            <div className="tabular" style={{ fontSize: '24px', fontWeight: 900, marginTop: '2px' }}>
              {formatFunds(userTeam.funds)}
            </div>
            <div className="tabular" style={{ fontSize: '12px', color: '#93C5FD', marginTop: '6px' }}>
              支配下 {teamPlayers.length}/70名 ・ 推定年俸総額 {formatFunds(payrollTotal)} ・ 設備維持費 {formatFunds(maintenanceAnnual)}/年
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <h3 className="card-title">{state.year}年 シーズン収支経過</h3>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '7px', fontSize: '13px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>主催試合観客動員（{userTeam.seasonFinance.homeGamesPlayed}試合）</span>
                <strong className="tabular">{userTeam.seasonFinance.totalAttendance.toLocaleString()}人</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>入場料・球場収益</span>
                <strong className="tabular" style={{ color: '#16A34A' }}>
                  +{formatFunds(userTeam.seasonFinance.ticketRevenue)}
                </strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>グッズ・飲食収益</span>
                <strong className="tabular" style={{ color: '#16A34A' }}>
                  +{formatFunds(userTeam.seasonFinance.merchRevenue)}
                </strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>設備投資・獲得費</span>
                <strong className="tabular" style={{ color: '#DC2626' }}>
                  -{formatFunds(userTeam.seasonFinance.upgradeExpense + userTeam.seasonFinance.signingExpense)}
                </strong>
              </div>
              <div className="section-sub" style={{ borderTop: '1px solid var(--border-color)', paddingTop: '6px' }}>
                ※ スポンサー収入・順位賞金・年俸総額・設備維持費はシーズン終了時の年間決算で一括精算されます。
              </div>
            </div>
          </div>
        </>
      )}

      {/* 2. FACILITIES */}
      {sub === 'facilities' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {(Object.keys(FACILITY_DESCRIPTIONS) as (keyof TeamFacilities)[]).map((key) => {
            const info = FACILITY_DESCRIPTIONS[key];
            const lv = userTeam.facilities[key];
            const cost = lv < 5 ? FACILITY_UPGRADE_COSTS[lv] : 0;
            return (
              <div key={key} className="card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontWeight: 900, fontSize: '15px' }}>
                      {info.label} <span style={{ color: 'var(--accent-blue)' }}>Lv.{lv}</span> / 5
                    </div>
                    <div style={{ fontSize: '12px', fontWeight: 700, marginTop: '2px' }}>{info.shortDesc}</div>
                  </div>
                  {lv < 5 ? (
                    <button
                      type="button"
                      className="btn-primary btn-sm"
                      style={{ minHeight: '38px' }}
                      disabled={userTeam.funds < cost}
                      onClick={() => {
                        let res = { ok: false, error: '' };
                        mutateGame((draft) => {
                          const r = upgradeUserFacility(draft, key);
                          res = { ok: r.ok, error: r.error ?? '' };
                        });
                        if (!res.ok && res.error) notify(res.error);
                        else notify(`${info.label}を Lv.${lv + 1} に強化しました！`);
                      }}
                    >
                      強化 ({formatFunds(cost)})
                    </button>
                  ) : (
                    <span style={{ display: 'inline-flex', alignItems: 'center', padding: '3px 9px', borderRadius: '6px', background: '#FEF3C7', border: '1px solid #F59E0B', color: '#92400E', fontWeight: 900, fontSize: '11px' }}>
                      MAX
                    </span>
                  )}
                </div>
                <div className="section-sub" style={{ marginTop: '6px' }}>{info.effectPerLv}</div>
              </div>
            );
          })}
        </div>
      )}

      {/* 3. TRADE */}
      {sub === 'trade' && (
        <>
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

          {isPastDeadline ? (
            <div className="alert-banner alert-warning">
              <div style={{ fontWeight: 800 }}>今季のトレード期限（7月31日）を過ぎています。</div>
              <div className="section-sub">オフシーズンに再び補強できます。</div>
            </div>
          ) : (
            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div className="card-header" style={{ marginBottom: 0 }}>
                <h3 className="card-title">トレード交渉（最大3対3＋金銭）</h3>
              </div>

              <PositionNeedStrip state={state} />

              <div>
                <label htmlFor="trade-partner" className="section-sub" style={{ display: 'block', marginBottom: '4px' }}>
                  交渉相手球団
                </label>
                <select
                  id="trade-partner"
                  className="select-field"
                  value={partnerId}
                  onChange={(e) => {
                    setPartnerId(e.target.value);
                    setCpuGiveIds([]);
                  }}
                >
                  {cpuTeams.map((tid) => (
                    <option key={tid} value={tid}>
                      {state.teams[tid].name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Own players to send */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
                  <span style={{ fontSize: '12px', fontWeight: 800 }}>
                    放出する自球団選手（{userGiveIds.length}/3）
                  </span>
                  <span className="section-sub">タップで詳細・右で選択</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', maxHeight: '190px', overflowY: 'auto' }}>
                  {teamPlayers.map((p) => {
                    const sel = userGiveIds.includes(p.id);
                    return (
                      <div
                        key={p.id}
                        className={`player-row ${sel ? 'selected-row' : ''}`}
                        style={{ padding: '6px 8px' }}
                      >
                        <button
                          type="button"
                          style={{ display: 'flex', alignItems: 'center', gap: '6px', textAlign: 'left', flex: 1, minWidth: 0 }}
                          onClick={() => onSelectPlayer(p.id)}
                        >
                          <PlayerAvatar
                            player={p}
                            teamColor={userTeam.color}
                            secondaryColor={userTeam.secondaryColor}
                            size={28}
                          />
                          <PosPill pos={p.primaryPos} />
                          <div style={{ minWidth: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
                              <span style={{ fontWeight: 800, fontSize: '12px' }}>{p.name}</span>
                              <StarBadge player={p} />
                              <AgeBadge age={p.age} />
                            </div>
                            <div className="tabular section-sub">
                              {p.rosterStatus === 'ichigun' ? '1軍' : '2軍'} / {formatSalary(p.contract.salary)}
                            </div>
                          </div>
                        </button>
                        <button
                          type="button"
                          className={sel ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'}
                          style={{ minHeight: '30px', padding: '4px 9px', fontSize: '11px', whiteSpace: 'nowrap', flexShrink: 0 }}
                          disabled={!sel && userGiveIds.length >= 3}
                          onClick={() => {
                            if (sel) setUserGiveIds(userGiveIds.filter((id) => id !== p.id));
                            else if (userGiveIds.length < 3) setUserGiveIds([...userGiveIds, p.id]);
                          }}
                        >
                          {sel ? '✓ 選択中' : '選択'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Partner players to acquire */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
                  <span style={{ fontSize: '12px', fontWeight: 800 }}>
                    獲得したい相手選手（{cpuGiveIds.length}/3）
                  </span>
                  <span className="section-sub">タップで詳細・右で選択</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', maxHeight: '190px', overflowY: 'auto' }}>
                  {partnerPlayers.map((p) => {
                    const sel = cpuGiveIds.includes(p.id);
                    return (
                      <div
                        key={p.id}
                        className={`player-row ${sel ? 'selected-row' : ''}`}
                        style={{ padding: '6px 8px' }}
                      >
                        <button
                          type="button"
                          style={{ display: 'flex', alignItems: 'center', gap: '6px', textAlign: 'left', flex: 1, minWidth: 0 }}
                          onClick={() => onSelectPlayer(p.id)}
                        >
                          <PlayerAvatar
                            player={p}
                            teamColor={partnerTeam.color}
                            secondaryColor={partnerTeam.secondaryColor}
                            size={28}
                          />
                          <PosPill pos={p.primaryPos} />
                          <div style={{ minWidth: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
                              <span style={{ fontWeight: 800, fontSize: '12px' }}>{p.name}</span>
                              <StarBadge player={p} />
                              <AgeBadge age={p.age} />
                            </div>
                            <div className="tabular section-sub">
                              {p.rosterStatus === 'ichigun' ? '1軍' : '2軍'} / {formatSalary(p.contract.salary)}
                            </div>
                          </div>
                        </button>
                        <button
                          type="button"
                          className={sel ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'}
                          style={{ minHeight: '30px', padding: '4px 9px', fontSize: '11px', whiteSpace: 'nowrap', flexShrink: 0 }}
                          disabled={!sel && cpuGiveIds.length >= 3}
                          onClick={() => {
                            if (sel) setCpuGiveIds(cpuGiveIds.filter((id) => id !== p.id));
                            else if (cpuGiveIds.length < 3) setCpuGiveIds([...cpuGiveIds, p.id]);
                          }}
                        >
                          {sel ? '✓ 選択中' : '選択'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Cash adjustment */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
                <span style={{ fontSize: '12px', fontWeight: 800 }}>金銭上乗せ：</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    onClick={() => setCashFromUser((c) => c - 1000)}
                  >
                    -1000万
                  </button>
                  <span className="tabular" style={{ fontWeight: 800, fontSize: '12px', minWidth: '82px', textAlign: 'center' }}>
                    {cashFromUser >= 0 ? `支払 ${cashFromUser.toLocaleString()}万` : `受取 ${Math.abs(cashFromUser).toLocaleString()}万`}
                  </span>
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    onClick={() => setCashFromUser((c) => c + 1000)}
                  >
                    +1000万
                  </button>
                </div>
              </div>

              {/* Real-time AI evaluation */}
              <div
                style={{
                  padding: '8px 10px',
                  borderRadius: '8px',
                  background: tradeEval.accepted ? '#ECFDF5' : '#F8FAFC',
                  border: `1px solid ${tradeEval.accepted ? '#6EE7B7' : 'var(--border-color)'}`,
                  fontSize: '12px',
                }}
              >
                <div style={{ fontWeight: 800, color: tradeEval.accepted ? '#047857' : 'var(--text-primary)' }}>
                  {tradeEval.feedback}
                </div>
                <div className="tabular section-sub" style={{ marginTop: '3px' }}>
                  自球団提示評価：{tradeEval.userOfferValue} / 相手要求ライン：{tradeEval.cpuDemandValue}
                </div>
              </div>

              <button
                type="button"
                className="btn-primary"
                disabled={!tradeEval.accepted}
                onClick={() => {
                  mutateGame((draft) => {
                    executeTrade(
                      draft,
                      draft.userTeamId,
                      partnerId,
                      userGiveIds,
                      cpuGiveIds,
                      cashFromUser,
                    );
                  });
                  setUserGiveIds([]);
                  setCpuGiveIds([]);
                  setCashFromUser(0);
                  notify('トレードが成立しました！');
                }}
              >
                この条件でトレード成立させる
              </button>
            </div>
          )}
        </>
      )}

      {/* 4. MID-SEASON MARKET */}
      {sub === 'market' && (
        <>
          {isPastDeadline ? (
            <div className="alert-banner alert-warning">
              <div style={{ fontWeight: 800 }}>今季の新規支配下補強期限（7月31日）を過ぎています。</div>
            </div>
          ) : (
            <>
              <div className="card">
                <div className="card-header">
                  <h3 className="card-title">新外国人調査リスト</h3>
                  <span className="section-sub">途中入団可</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '7px' }}>
                  {state.foreignScoutPool.filter((c) => !c.signedByTeamId).map((cand) => (
                    <div key={cand.id} className="player-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '5px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <PlayerAvatar player={cand.truePlayer} teamColor="#334155" secondaryColor="#0F172A" size={28} />
                          <PosPill pos={cand.primaryPos} />
                          <strong>{cand.name}</strong>
                          <AgeBadge age={cand.age} />
                          <span className="section-sub">{cand.originCountry}</span>
                        </div>
                        <span className="tabular" style={{ fontWeight: 800 }}>{formatSalary(cand.askingSalary)}</span>
                      </div>
                      <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                        <RankBadge rank={cand.displayedGrades.main1} />
                        <RankBadge rank={cand.displayedGrades.main2} />
                        <RankBadge rank={cand.displayedGrades.main3} />
                        <span className="section-sub">{cand.scoutComment}</span>
                      </div>
                      <button
                        type="button"
                        className="btn-secondary btn-sm"
                        onClick={() => {
                          let res = { success: false, message: '' };
                          mutateGame((draft) => {
                            res = signForeignCandidate(draft, cand.id, draft.userTeamId);
                          });
                          notify(res.message);
                        }}
                      >
                        獲得する
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="card">
                <div className="card-header">
                  <h3 className="card-title">自由契約選手リスト（{freeAgents.length}名）</h3>
                </div>
                {freeAgents.length === 0 ? (
                  <div className="section-sub">現在、獲得可能な自由契約選手はいません。</div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '280px', overflowY: 'auto' }}>
                    {freeAgents.slice(0, 25).map((p) => (
                      <div key={p.id} className="player-row">
                        <button type="button" style={{ display: 'flex', alignItems: 'center', gap: '7px', textAlign: 'left' }} onClick={() => onSelectPlayer(p.id)}>
                          <PlayerAvatar player={p} teamColor="#64748B" secondaryColor="#334155" size={30} />
                          <PosPill pos={p.primaryPos} />
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
                              <span style={{ fontWeight: 800 }}>{p.name}</span>
                              <StarBadge player={p} />
                              <AgeBadge age={p.age} />
                            </div>
                            <div className="tabular section-sub">年俸目安 {formatSalary(Math.max(800, Math.round(p.contract.salary * 0.7)))}</div>
                          </div>
                        </button>
                        <button
                          type="button"
                          className="btn-primary btn-sm"
                          style={{ minHeight: '34px' }}
                          onClick={() => {
                            const cost = Math.max(800, Math.round((p.contract.salary * 0.7) / 100) * 100);
                            if (userTeam.funds < cost) {
                              notify('資金が不足しています');
                              return;
                            }
                            mutateGame((draft) => {
                              const pl = draft.players[p.id];
                              const tm = draft.teams[draft.userTeamId];
                              pl.teamId = tm.id;
                              pl.rosterStatus = 'nigun';
                              pl.contract.salary = cost;
                              tm.funds -= cost;
                              tm.seasonFinance.signingExpense += cost;
                            });
                            notify(`${p.name}を支配下獲得しました！`);
                          }}
                        >
                          獲得
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </>
      )}

      {/* 5. HISTORY */}
      {sub === 'history' && (
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">球団記録・シーズン歴代史</h3>
          </div>
          <div className="section-sub" style={{ marginBottom: '8px' }}>
            通算 リーグ優勝 {userTeam.pennants}回 ／ 日本一 {userTeam.championships}回
          </div>
          {state.history.length === 0 ? (
            <div className="section-sub">1年目のペナント終了後に歴代記録が追加されます。</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {state.history.map((h) => (
                <div key={h.year} className="player-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '4px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong>{h.year}年シーズン</strong>
                    <span className="tabular" style={{ fontWeight: 800, color: 'var(--accent-blue)' }}>
                      {userTeam.shortName}：{h.userRank}位（{h.userWins}勝{h.userLosses}敗）
                    </span>
                  </div>
                  <div className="section-sub" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span>日本一：</span>
                    <TeamBadge team={state.teams[h.japanChampionId]} />
                    <span>{state.teams[h.japanChampionId]?.name}</span>
                  </div>
                  <div className="section-sub">
                    MVP：セ {h.centralMvpName} ／ パ {h.pacificMvpName}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
