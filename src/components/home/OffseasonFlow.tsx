import { useState } from 'react';
import { getDraftSigningBonus } from '../../engine/finance';
import {
  advanceDraftToNextUserTurn,
  autoAcceptAllFairContracts,
  bidOnFreeAgent,
  executeActiveDraft,
  finishOffseasonAndStartNextSeason,
  finishUserDrafting,
  getEligibleActiveDraftPlayers,
  getUserPostingEligiblePlayers,
  initiateUserPosting,
  proceedFromAwardsToCuts,
  releaseUserPlayer,
  resolvePendingFaCompensation,
  resolveRemainingCpuFreeAgentsAndAdvance,
  respondToContractOffer,
  respondToPostingRequest,
  signForeignCandidate,
  signMlbReturnee,
  startActiveDraftPhase,
  startDraftPhase,
  startFreeAgencyPhase,
  submitRound1DraftPick,
  submitUserDraftPick,
} from '../../engine/offseason';
import { calcPlayerOverall, formatFunds, formatSalary } from '../../engine/ratings';
import { estimatePostingFee } from '../../engine/scouting';
import type { GameState } from '../../types';
import { AgeBadge, PosPill, RankBadge, StarBadge, TeamBadge } from '../common/Badges';
import { PositionNeedStrip } from '../roster/PositionNeedStrip';
import { PlayerAvatar } from '../common/PlayerAvatar';

interface Props {
  state: GameState;
  mutateGame: (fn: (draft: GameState) => void) => void;
  onSelectPlayer: (playerId: string) => void;
  notify: (msg: string) => void;
}

const STEP_LABELS: Record<string, string> = {
  awards: '1. タイトル表彰・年間決算',
  cuts: '2. 戦力外通告・退団整理',
  draft: '3. ドラフト会議',
  contracts: '4. 契約更改',
  active_draft: '5. 現役ドラフト',
  free_agency: '6. FA・ポスティング／MLB移籍',
  foreign_pickup: '7. 新外国人獲得・来季始動',
};

export function OffseasonFlow({ state, mutateGame, onSelectPlayer, notify }: Props) {
  const os = state.offseason;
  const userTeam = state.teams[state.userTeamId];
  const [cutFilter, setCutFilter] = useState<'all' | 'P' | 'B'>('all');
  const [draftPosFilter, setDraftPosFilter] = useState<'all' | 'P' | 'B'>('all');
  const [selectedR1Id, setSelectedR1Id] = useState<string>('');
  const [contractEditMap, setContractEditMap] = useState<Record<string, { salary: number; years: number }>>({});
  const [nomIds, setNomIds] = useState<string[] | null>(null);
  const [faBidSal, setFaBidSal] = useState<Record<string, number>>({});
  const [faBidYrs, setFaBidYrs] = useState<Record<string, number>>({});
  const [protectedSet, setProtectedSet] = useState<string[] | null>(null);
  const [showProactivePosting, setShowProactivePosting] = useState<boolean>(false);

  if (!os) return null;

  const activeNomIds = nomIds ?? os.activeDraftNominations;

  const userRoster = Object.values(state.players)
    .filter((p) => p.teamId === state.userTeamId && p.rosterStatus !== 'retired')
    .sort((a, b) => calcPlayerOverall(b) - calcPlayerOverall(a));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      {/* Offseason Banner */}
      <div className="card" style={{ background: 'linear-gradient(135deg, #0F1D33 0%, #1E293B 100%)', color: '#FFFFFF' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: '11px', color: '#FBBF24', fontWeight: 800 }}>
            OFFSEASON ({state.year}年オフ)
          </span>
          <span className="tabular" style={{ fontSize: '11px', color: '#CBD5E1' }}>
            球団資金 {formatFunds(userTeam.funds)} / 枠 {userRoster.length}/70
          </span>
        </div>
        <h2 style={{ margin: '4px 0 0', fontSize: '16px', fontWeight: 900 }}>
          {STEP_LABELS[os.step] ?? 'オフシーズン'}
        </h2>
      </div>

      {/* STEP 1: AWARDS & ANNUAL P&L */}
      {os.step === 'awards' && os.awards && (
        <>
          <div className="card">
            <div className="card-header">
              <h3 className="card-title">{os.awards.year}年 チーム表彰・個人タイトル</h3>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '12px' }}>
              <div className="player-row">
                <span style={{ fontWeight: 800, color: '#B45309' }}>日本一</span>
                <strong>{state.teams[os.awards.japanSeriesChampId]?.name}</strong>
              </div>
              <div className="player-row">
                <span style={{ fontWeight: 800 }}>セ・MVP</span>
                <button type="button" style={{ fontWeight: 800, color: 'var(--accent-blue)' }} onClick={() => onSelectPlayer(os.awards!.centralMvpId)}>
                  {state.players[os.awards.centralMvpId]?.name ?? '-'}
                </button>
              </div>
              <div className="player-row">
                <span style={{ fontWeight: 800 }}>パ・MVP</span>
                <button type="button" style={{ fontWeight: 800, color: 'var(--accent-blue)' }} onClick={() => onSelectPlayer(os.awards!.pacificMvpId)}>
                  {state.players[os.awards.pacificMvpId]?.name ?? '-'}
                </button>
              </div>
              {os.awards.sawamuraId && (
                <div className="player-row">
                  <span style={{ fontWeight: 800 }}>沢村賞</span>
                  <button type="button" style={{ fontWeight: 800, color: 'var(--accent-blue)' }} onClick={() => onSelectPlayer(os.awards!.sawamuraId!)}>
                    {state.players[os.awards.sawamuraId]?.name ?? '-'}
                  </button>
                </div>
              )}
            </div>

            <div style={{ marginTop: '10px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
              {os.awards.titles.map((t, i) => (
                <button
                  key={i}
                  type="button"
                  className="player-row"
                  style={{ flexDirection: 'column', alignItems: 'flex-start', gap: '2px', textAlign: 'left' }}
                  onClick={() => onSelectPlayer(t.playerId)}
                >
                  <span style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 700 }}>
                    {t.league === 'central' ? 'セ' : 'パ'}・{t.label}
                  </span>
                  <span style={{ fontWeight: 800, fontSize: '12px' }}>{t.playerName}</span>
                  <span className="tabular" style={{ fontSize: '11px', color: 'var(--accent-blue)', fontWeight: 800 }}>
                    {t.valueText}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <h3 className="card-title">{userTeam.shortName} 年間収支決算</h3>
            </div>
            {(() => {
              const sf = userTeam.seasonFinance;
              const rev =
                sf.ticketRevenue +
                sf.merchRevenue +
                sf.sponsorRevenue +
                sf.prizeRevenue +
                (sf.postingRevenue ?? 0);
              const exp =
                sf.payrollExpense +
                sf.facilityMaintenance +
                sf.upgradeExpense +
                sf.signingExpense +
                (sf.draftBonusExpense ?? 0);
              const net = rev - exp;
              return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '12px' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
                    <div>チケット収入：<strong className="tabular">{formatFunds(sf.ticketRevenue)}</strong></div>
                    <div>グッズ・スポンサー：<strong className="tabular">{formatFunds(sf.merchRevenue + sf.sponsorRevenue)}</strong></div>
                    <div>賞金収入：<strong className="tabular">{formatFunds(sf.prizeRevenue)}</strong></div>
                    <div>観客動員：<strong className="tabular">{sf.totalAttendance.toLocaleString()}人</strong></div>
                    <div style={{ color: '#DC2626' }}>年俸総額：<strong className="tabular">{formatFunds(sf.payrollExpense)}</strong></div>
                    <div style={{ color: '#DC2626' }}>設備維持・投資：<strong className="tabular">{formatFunds(sf.facilityMaintenance + sf.upgradeExpense)}</strong></div>
                    <div style={{ color: '#DC2626' }}>補強・契約金：<strong className="tabular">{formatFunds(sf.signingExpense + (sf.draftBonusExpense ?? 0))}</strong></div>
                    {(sf.postingRevenue ?? 0) > 0 && (
                      <div style={{ color: '#3730A3' }}>譲渡金収入：<strong className="tabular">+{formatFunds(sf.postingRevenue ?? 0)}</strong></div>
                    )}
                  </div>
                  <div
                    className="pl-total-row"
                    style={{
                      padding: '6px 8px',
                      borderRadius: '7px',
                      borderTop: 'none',
                      background: net >= 0 ? '#ECFDF5' : '#FEF2F2',
                      color: net >= 0 ? '#047857' : '#B91C1C',
                    }}
                  >
                    <span>年間純損益（収入 {formatFunds(rev)} − 支出 {formatFunds(exp)}）</span>
                    <span className="tabular">{net >= 0 ? '+' : ''}{formatFunds(net)}</span>
                  </div>
                </div>
              );
            })()}
          </div>

          <button
            type="button"
            className="btn-primary"
            onClick={() => mutateGame((draft) => proceedFromAwardsToCuts(draft))}
          >
            戦力外通告・退団整理へ進む ›
          </button>
        </>
      )}

      {/* STEP 2: CUTS */}
      {os.step === 'cuts' && (
        <>
          <div className="card">
            <div className="card-header">
              <h3 className="card-title">支配下枠整理（現在 {userRoster.length} / 70人）</h3>
              <span className="section-sub">ドラフト指名分の枠を確保</span>
            </div>
            <div style={{ marginBottom: '8px' }}>
              <PositionNeedStrip state={state} />
            </div>
            <div className="seg-tabs" style={{ marginBottom: '8px' }}>
              <button type="button" className={`seg-tab ${cutFilter === 'all' ? 'active' : ''}`} onClick={() => setCutFilter('all')}>全員</button>
              <button type="button" className={`seg-tab ${cutFilter === 'P' ? 'active' : ''}`} onClick={() => setCutFilter('P')}>投手</button>
              <button type="button" className={`seg-tab ${cutFilter === 'B' ? 'active' : ''}`} onClick={() => setCutFilter('B')}>野手</button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '380px', overflowY: 'auto' }}>
              {userRoster
                .filter((p) => (cutFilter === 'P' ? p.primaryPos === 'P' : cutFilter === 'B' ? p.primaryPos !== 'P' : true))
                .reverse()
                .map((p) => (
                  <div key={p.id} className="player-row">
                    <button
                      type="button"
                      style={{ display: 'flex', alignItems: 'center', gap: '7px', textAlign: 'left', flex: 1 }}
                      onClick={() => onSelectPlayer(p.id)}
                    >
                      <PlayerAvatar
                        player={p}
                        teamColor={userTeam.color}
                        secondaryColor={userTeam.secondaryColor}
                        size={30}
                      />
                      <PosPill pos={p.primaryPos} />
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
                          <span style={{ fontWeight: 800, fontSize: '13px' }}>{p.name}</span>
                          <StarBadge player={p} />
                          <AgeBadge age={p.age} />
                        </div>
                        <div className="tabular section-sub">{formatSalary(p.contract.salary)}</div>
                      </div>
                    </button>
                    <button
                      type="button"
                      className="btn-danger btn-sm"
                      disabled={userRoster.length <= 42}
                      onClick={() => mutateGame((draft) => releaseUserPlayer(draft, p.id))}
                    >
                      戦力外
                    </button>
                  </div>
                ))}
            </div>
          </div>

          <button
            type="button"
            className="btn-primary"
            onClick={() => mutateGame((draft) => startDraftPhase(draft))}
          >
            ドラフト会議を開始する ›
          </button>
        </>
      )}

      {/* STEP 3: DRAFT */}
      {os.step === 'draft' && os.draft && (
        <>
          {os.draft.round === 1 && os.draft.r1Step === 'nominate' && (
            <div className="card">
              <div className="card-header">
                <h3 className="card-title">ドラフト1巡目・入札指名</h3>
                <span className="tabular section-sub">
                  契約金 {formatFunds(getDraftSigningBonus(1))}・競合時は抽選
                </span>
              </div>
              <div style={{ marginBottom: '8px' }}>
                <PositionNeedStrip state={state} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '7px', maxHeight: '420px', overflowY: 'auto' }}>
                {os.draft.prospects.slice(0, 28).map((pr) => {
                  const sel = selectedR1Id === pr.id;
                  return (
                    <button
                      key={pr.id}
                      type="button"
                      className={`player-row ${sel ? 'selected-row' : ''}`}
                      style={{ width: '100%', textAlign: 'left', flexDirection: 'column', alignItems: 'stretch' }}
                      onClick={() => setSelectedR1Id(pr.id)}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <PlayerAvatar player={pr.truePlayer} teamColor="#334155" secondaryColor="#0F172A" size={28} />
                          <PosPill pos={pr.primaryPos} />
                          <span style={{ fontWeight: 900 }}>{pr.name}</span>
                          <AgeBadge age={pr.age} />
                          <span className="section-sub">{pr.origin}・{pr.schoolOrOrg}</span>
                        </div>
                        <span style={{ fontSize: '11px', fontWeight: 800, color: '#D97706' }}>
                          将来性 {pr.displayedGrades.potentialRank}
                        </span>
                      </div>
                      <div style={{ display: 'flex', gap: '6px', marginTop: '4px', alignItems: 'center', fontSize: '11px' }}>
                        <span>{pr.isPitcher ? '制' : 'ミ'}<RankBadge rank={pr.displayedGrades.contactOrControl} /></span>
                        <span>{pr.isPitcher ? 'ス' : 'パ'}<RankBadge rank={pr.displayedGrades.powerOrStamina} /></span>
                        <span>{pr.isPitcher ? '球' : '走'}<RankBadge rank={pr.displayedGrades.speedOrVel} /></span>
                        <span>{pr.isPitcher ? '総' : '守'}<RankBadge rank={pr.displayedGrades.defenseOrStuff} /></span>
                      </div>
                      <div className="section-sub" style={{ marginTop: '3px' }}>{pr.scoutComment}</div>
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                className="btn-primary"
                style={{ width: '100%', marginTop: '10px' }}
                disabled={!selectedR1Id}
                onClick={() => mutateGame((draft) => submitRound1DraftPick(draft, selectedR1Id))}
              >
                この選手を1位入札する！
              </button>
            </div>
          )}

          {os.draft.round === 1 && os.draft.r1Step === 'lottery_result' && (
            <div className="card">
              <div className="card-header">
                <h3 className="card-title">1巡目 競合・抽選結果</h3>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {os.draft.r1Log.map((line, i) => (
                  <div
                    key={i}
                    style={{
                      padding: '8px 10px',
                      borderRadius: '8px',
                      background: line.includes(userTeam.shortName) ? '#EFF6FF' : 'var(--bg-subtle)',
                      border: '1px solid var(--border-color)',
                      fontSize: '12px',
                      fontWeight: line.includes(userTeam.shortName) ? 800 : 600,
                    }}
                  >
                    {line}
                  </div>
                ))}
              </div>
              <button
                type="button"
                className="btn-primary"
                style={{ width: '100%', marginTop: '10px' }}
                onClick={() => mutateGame((draft) => advanceDraftToNextUserTurn(draft))}
              >
                2巡目以降のウェーバー指名へ ›
              </button>
            </div>
          )}

          {os.draft.round >= 2 && os.draft.round <= 5 && (
            <div className="card">
              <div className="card-header">
                <h3 className="card-title">第{os.draft.round}巡目 {userTeam.shortName}の指名番</h3>
                <span className="tabular section-sub">
                  契約金 {formatFunds(getDraftSigningBonus(os.draft.round))} ・ 枠 {userRoster.length}/70
                </span>
              </div>
              <div style={{ marginBottom: '8px' }}>
                <PositionNeedStrip state={state} />
              </div>
              <div className="seg-tabs" style={{ marginBottom: '8px' }}>
                <button type="button" className={`seg-tab ${draftPosFilter === 'all' ? 'active' : ''}`} onClick={() => setDraftPosFilter('all')}>全員</button>
                <button type="button" className={`seg-tab ${draftPosFilter === 'P' ? 'active' : ''}`} onClick={() => setDraftPosFilter('P')}>投手</button>
                <button type="button" className={`seg-tab ${draftPosFilter === 'B' ? 'active' : ''}`} onClick={() => setDraftPosFilter('B')}>野手</button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '360px', overflowY: 'auto' }}>
                {os.draft.prospects
                  .filter((p) => !p.draftedByTeamId && (draftPosFilter === 'P' ? p.isPitcher : draftPosFilter === 'B' ? !p.isPitcher : true))
                  .slice(0, 30)
                  .map((pr) => (
                    <div key={pr.id} className="player-row">
                      <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                        <PlayerAvatar player={pr.truePlayer} teamColor="#334155" secondaryColor="#0F172A" size={28} />
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <PosPill pos={pr.primaryPos} />
                            <strong style={{ fontSize: '13px' }}>{pr.name}</strong>
                            <AgeBadge age={pr.age} />
                            <span className="section-sub">{pr.origin}</span>
                          </div>
                          <div style={{ display: 'flex', gap: '6px', marginTop: '3px', fontSize: '11px', alignItems: 'center' }}>
                            <span>将来:{pr.displayedGrades.potentialRank}</span>
                            <RankBadge rank={pr.displayedGrades.contactOrControl} />
                            <RankBadge rank={pr.displayedGrades.powerOrStamina} />
                            <RankBadge rank={pr.displayedGrades.speedOrVel} />
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn-primary btn-sm"
                        style={{ minHeight: '34px' }}
                        onClick={() => mutateGame((draft) => submitUserDraftPick(draft, pr.id))}
                      >
                        指名
                      </button>
                    </div>
                  ))}
              </div>
              <button
                type="button"
                className="btn-secondary"
                style={{ width: '100%', marginTop: '10px' }}
                onClick={() => mutateGame((draft) => finishUserDrafting(draft))}
              >
                ここで選択終了して契約更改へ進む
              </button>
            </div>
          )}

          {os.draft.round > 5 && (
            <button
              type="button"
              className="btn-primary"
              onClick={() => mutateGame((draft) => finishUserDrafting(draft))}
            >
              ドラフト終了 → 契約更改へ進む ›
            </button>
          )}
        </>
      )}

      {/* STEP 4: CONTRACTS */}
      {os.step === 'contracts' && (
        <>
          <div className="card">
            <div className="card-header">
              <h3 className="card-title">契約更改交渉</h3>
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={() => mutateGame((draft) => autoAcceptAllFairContracts(draft))}
              >
                適正額で一括更改
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '460px', overflowY: 'auto' }}>
              {os.contracts.map((c) => {
                const edit = contractEditMap[c.playerId] ?? { salary: c.offerSalary, years: c.offerYears };
                const settled = c.status === 'accepted' || c.status === 'released';
                return (
                  <div key={c.playerId} className="player-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '6px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <button
                        type="button"
                        style={{ display: 'flex', alignItems: 'center', gap: '6px', textAlign: 'left' }}
                        onClick={() => onSelectPlayer(c.playerId)}
                      >
                        <PosPill pos={c.pos} />
                        <strong>{c.playerName}</strong>
                        <AgeBadge age={c.age} />
                      </button>
                      <span className="tabular section-sub">
                        前季 {formatSalary(c.prevSalary)} → 適正 {formatSalary(c.fairSalary)}
                      </span>
                    </div>

                    <div style={{ fontSize: '11px', color: c.status === 'accepted' ? '#16A34A' : c.status === 'held_out' ? '#DC2626' : 'var(--text-secondary)', fontWeight: 700 }}>
                      {c.message}
                    </div>

                    {!settled && (
                      <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="btn-secondary btn-sm"
                          onClick={() =>
                            setContractEditMap((m) => ({
                              ...m,
                              [c.playerId]: { ...edit, salary: Math.max(500, Math.round((edit.salary * 0.9) / 100) * 100) },
                            }))
                          }
                        >
                          -10%
                        </button>
                        <span className="tabular" style={{ fontWeight: 800, minWidth: '88px', textAlign: 'center' }}>
                          {formatSalary(edit.salary)}
                        </span>
                        <button
                          type="button"
                          className="btn-secondary btn-sm"
                          onClick={() =>
                            setContractEditMap((m) => ({
                              ...m,
                              [c.playerId]: { ...edit, salary: Math.round((edit.salary * 1.1) / 100) * 100 },
                            }))
                          }
                        >
                          +10%
                        </button>
                        <select
                          className="select-field"
                          style={{ width: '76px', minHeight: '34px', padding: '2px 6px' }}
                          value={edit.years}
                          onChange={(e) =>
                            setContractEditMap((m) => ({
                              ...m,
                              [c.playerId]: { ...edit, years: Number(e.target.value) },
                            }))
                          }
                        >
                          <option value={1}>1年</option>
                          <option value={2}>2年</option>
                          <option value={3}>3年</option>
                          <option value={4}>4年</option>
                        </select>
                        <button
                          type="button"
                          className="btn-primary btn-sm"
                          style={{ minHeight: '34px' }}
                          onClick={() =>
                            mutateGame((draft) =>
                              respondToContractOffer(draft, c.playerId, edit.salary, edit.years, 'offer'),
                            )
                          }
                        >
                          提示
                        </button>
                        <button
                          type="button"
                          className="btn-danger btn-sm"
                          style={{ minHeight: '34px' }}
                          onClick={() =>
                            mutateGame((draft) =>
                              respondToContractOffer(draft, c.playerId, edit.salary, edit.years, 'release'),
                            )
                          }
                        >
                          自由契約
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            className="btn-primary"
            onClick={() => {
              setNomIds(null);
              setSelectedR1Id('');
              setProtectedSet(null);
              mutateGame((draft) => startActiveDraftPhase(draft));
            }}
          >
            現役ドラフトへ進む ›
          </button>
        </>
      )}

      {/* STEP 5: ACTIVE DRAFT */}
      {os.step === 'active_draft' && (
        <>
          {!os.activeDraftDone ? (
            <div className="card">
              <div className="card-header">
                <h3 className="card-title">現役ドラフト対象選手を2名提出</h3>
                <span className="section-sub">選択 {activeNomIds.length}/2名</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '380px', overflowY: 'auto' }}>
                {getEligibleActiveDraftPlayers(state, state.userTeamId)
                  .sort((a, b) => calcPlayerOverall(a) - calcPlayerOverall(b))
                  .map((p) => {
                    const checked = activeNomIds.includes(p.id);
                    return (
                      <div
                        key={p.id}
                        className={`player-row ${checked ? 'selected-row' : ''}`}
                      >
                        <button
                          type="button"
                          style={{ display: 'flex', alignItems: 'center', gap: '7px', textAlign: 'left', flex: 1, minWidth: 0 }}
                          onClick={() => onSelectPlayer(p.id)}
                        >
                          <PlayerAvatar
                            player={p}
                            teamColor={userTeam.color}
                            secondaryColor={userTeam.secondaryColor}
                            size={30}
                          />
                          <PosPill pos={p.primaryPos} />
                          <div style={{ minWidth: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
                              <span style={{ fontWeight: 800 }}>{p.name}</span>
                              <StarBadge player={p} />
                              <AgeBadge age={p.age} />
                            </div>
                            <div className="tabular section-sub">{formatSalary(p.contract.salary)}</div>
                          </div>
                        </button>
                        <button
                          type="button"
                          className={checked ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'}
                          style={{ minHeight: '30px', padding: '4px 9px', fontSize: '11px', whiteSpace: 'nowrap', flexShrink: 0 }}
                          disabled={!checked && activeNomIds.length >= 2}
                          onClick={() => {
                            if (checked) {
                              setNomIds(activeNomIds.filter((id) => id !== p.id));
                            } else if (activeNomIds.length < 2) {
                              setNomIds([...activeNomIds, p.id]);
                            }
                          }}
                        >
                          {checked ? '✓ 提出' : '選択'}
                        </button>
                      </div>
                    );
                  })}
              </div>
              <button
                type="button"
                className="btn-primary"
                style={{ width: '100%', marginTop: '10px' }}
                disabled={activeNomIds.length !== 2}
                onClick={() => {
                  const chosen = [...activeNomIds];
                  setNomIds(null);
                  mutateGame((draft) => executeActiveDraft(draft, chosen));
                }}
              >
                現役ドラフトを実行する！
              </button>
            </div>
          ) : (
            <div className="card">
              <div className="card-header">
                <h3 className="card-title">現役ドラフト 結果発表</h3>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {os.activeDraftResults.map((r, i) => {
                  const isUser = r.acquiredByTeamId === state.userTeamId || r.releasedFromTeamId === state.userTeamId;
                  return (
                    <div key={i} className={`player-row ${isUser ? 'selected-row' : ''}`}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px' }}>
                        <TeamBadge team={state.teams[r.releasedFromTeamId]} />
                        <span>→</span>
                        <TeamBadge team={state.teams[r.acquiredByTeamId]} />
                        <button
                          type="button"
                          style={{ fontWeight: 800, color: 'var(--accent-blue)' }}
                          onClick={() => onSelectPlayer(r.playerId)}
                        >
                          {r.playerName}
                        </button>
                      </div>
                      <AgeBadge age={r.age} />
                    </div>
                  );
                })}
              </div>
              <button
                type="button"
                className="btn-primary"
                style={{ width: '100%', marginTop: '10px' }}
                onClick={() => mutateGame((draft) => startFreeAgencyPhase(draft))}
              >
                FA交渉フェーズへ進む ›
              </button>
            </div>
          )}
        </>
      )}

      {/* STEP 6: FREE AGENCY + PROTECTION / COMPENSATION */}
      {os.step === 'free_agency' && (
        <>
          {os.pendingCompensation ? (
            <div className="card">
              <div className="card-header">
                <h3 className="card-title">
                  {os.pendingCompensation.mode === 'user_must_protect'
                    ? 'プロテクトリスト28名を選択（人的補償対策）'
                    : 'FA人的補償・金銭補償を選択'}
                </h3>
              </div>
              {os.pendingCompensation.mode === 'user_must_protect' ? (
                <>
                  {(() => {
                    const comp = os.pendingCompensation;
                    const activeProt = protectedSet ?? comp.protectedIds;
                    const candidates = userRoster.filter((p) => !p.isForeign && p.id !== comp.faPlayerId);
                    return (
                      <>
                        <div className="section-sub" style={{ marginBottom: '8px' }}>
                          プロテクト中: {activeProt.length} / 28名（外れた選手から1名が相手球団に指名される場合があります）
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', maxHeight: '360px', overflowY: 'auto' }}>
                          {candidates.map((p) => {
                            const isProt = activeProt.includes(p.id);
                            return (
                              <div
                                key={p.id}
                                className={`player-row ${isProt ? 'selected-row' : ''}`}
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
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap', minWidth: 0 }}>
                                    <span style={{ fontWeight: 800 }}>{p.name}</span>
                                    <StarBadge player={p} />
                                    <AgeBadge age={p.age} />
                                  </div>
                                </button>
                                <button
                                  type="button"
                                  className={isProt ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'}
                                  style={{ minHeight: '30px', padding: '4px 9px', fontSize: '11px', whiteSpace: 'nowrap', flexShrink: 0 }}
                                  disabled={!isProt && activeProt.length >= 28}
                                  onClick={() => {
                                    if (isProt) {
                                      setProtectedSet(activeProt.filter((id) => id !== p.id));
                                    } else if (activeProt.length < 28) {
                                      setProtectedSet([...activeProt, p.id]);
                                    }
                                  }}
                                >
                                  {isProt ? '🔒 保護' : '保護外'}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                        <button
                          type="button"
                          className="btn-primary"
                          style={{ width: '100%', marginTop: '10px' }}
                          onClick={() => {
                            let resMsg = '';
                            mutateGame((draft) => {
                              resMsg = resolvePendingFaCompensation(draft, { protectedIds: activeProt });
                            });
                            setProtectedSet(null);
                            if (resMsg) notify(resMsg);
                          }}
                        >
                          プロテクトリストを確定する
                        </button>
                      </>
                    );
                  })()}
                </>
              ) : (
                <>
                  {(() => {
                    const comp = os.pendingCompensation;
                    const protSet = new Set(comp.protectedIds);
                    const unprot = Object.values(state.players)
                      .filter((p) => p.teamId === comp.toTeamId && !p.isForeign && p.id !== comp.faPlayerId && !protSet.has(p.id))
                      .sort((a, b) => calcPlayerOverall(b) - calcPlayerOverall(a));
                    return (
                      <>
                        <div className="section-sub" style={{ marginBottom: '8px' }}>
                          相手球団のプロテクト外選手から人的補償を1名獲得するか、金銭補償を選択できます。
                        </div>
                        <button
                          type="button"
                          className="btn-secondary"
                          style={{ width: '100%', marginBottom: '8px' }}
                          onClick={() => {
                            let msg = '';
                            mutateGame((draft) => {
                              msg = resolvePendingFaCompensation(draft, { pickedPlayerId: 'cash' });
                            });
                            if (msg) notify(msg);
                          }}
                        >
                          金銭補償のみを受け取る
                        </button>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', maxHeight: '340px', overflowY: 'auto' }}>
                          {unprot.map((p) => (
                            <div key={p.id} className="player-row">
                              <button type="button" style={{ display: 'flex', alignItems: 'center', gap: '7px', textAlign: 'left' }} onClick={() => onSelectPlayer(p.id)}>
                                <PlayerAvatar
                                  player={p}
                                  teamColor={state.teams[comp.toTeamId]?.color}
                                  secondaryColor={state.teams[comp.toTeamId]?.secondaryColor}
                                  size={28}
                                />
                                <PosPill pos={p.primaryPos} />
                                <div>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
                                    <span style={{ fontWeight: 800 }}>{p.name}</span>
                                    <StarBadge player={p} />
                                    <AgeBadge age={p.age} />
                                  </div>
                                  <div className="section-sub">{formatSalary(p.contract.salary)}</div>
                                </div>
                              </button>
                              <button
                                type="button"
                                className="btn-primary btn-sm"
                                style={{ minHeight: '34px' }}
                                onClick={() => {
                                  let msg = '';
                                  mutateGame((draft) => {
                                    msg = resolvePendingFaCompensation(draft, { pickedPlayerId: p.id });
                                  });
                                  if (msg) notify(msg);
                                }}
                              >
                                獲得
                              </button>
                            </div>
                          ))}
                        </div>
                      </>
                    );
                  })()}
                </>
              )}
            </div>
          ) : (
            <>
              {/* MLB Posting & Overseas FA Card */}
              {(() => {
                const postReqs = os.postingRequests ?? [];
                const eligiblePosters = getUserPostingEligiblePlayers(state);
                const pendingUserReqs = postReqs.filter(
                  (r) => r.originTeamId === state.userTeamId && r.status === 'pending',
                );
                const otherMoves = postReqs.filter((r) => r.status !== 'pending');
                return (
                  <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <div className="card-header" style={{ marginBottom: 0 }}>
                      <h3 className="card-title">🌎 ポスティング・海外FA移籍</h3>
                      {eligiblePosters.length > 0 && (
                        <button
                          type="button"
                          className="btn-secondary btn-sm"
                          style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
                          onClick={() => setShowProactivePosting((v) => !v)}
                        >
                          {showProactivePosting ? '閉じる' : `容認対象 (${eligiblePosters.length})`}
                        </button>
                      )}
                    </div>

                    {pendingUserReqs.length === 0 && otherMoves.length === 0 && !showProactivePosting && (
                      <div className="section-sub">
                        今オフのポスティング申請・海外FAでのMLB挑戦はまだありません。
                      </div>
                    )}

                    {pendingUserReqs.map((req) => {
                      const pl = state.players[req.playerId];
                      return (
                        <div
                          key={req.playerId}
                          className="player-row"
                          style={{ flexDirection: 'column', alignItems: 'stretch', gap: '6px', background: '#EEF2FF', borderColor: '#C7D2FE' }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                            <button
                              type="button"
                              style={{ display: 'flex', alignItems: 'center', gap: '6px', textAlign: 'left', flex: 1, minWidth: 0 }}
                              onClick={() => onSelectPlayer(req.playerId)}
                            >
                              {pl && (
                                <PlayerAvatar player={pl} teamColor={userTeam.color} secondaryColor={userTeam.secondaryColor} size={28} />
                              )}
                              <PosPill pos={req.pos} />
                              <strong style={{ fontSize: '13px' }}>{req.playerName}</strong>
                              <AgeBadge age={req.age} />
                            </button>
                            <span className="mlb-chip tabular">譲渡金見込 {formatFunds(req.estimatedFee)}</span>
                          </div>
                          <div style={{ fontSize: '11.5px', color: '#1E3A8A' }}>
                            {req.message}（{req.mlbClubName}・{req.mlbContractLabel}）
                          </div>
                          <div style={{ display: 'flex', gap: '8px' }}>
                            <button
                              type="button"
                              className="btn-primary btn-sm"
                              style={{ flex: 1, minHeight: '34px' }}
                              onClick={() => {
                                let msg = '';
                                mutateGame((draft) => {
                                  msg = respondToPostingRequest(draft, req.playerId, true).message;
                                });
                                if (msg) notify(msg);
                              }}
                            >
                              容認する (+{formatFunds(req.estimatedFee)})
                            </button>
                            <button
                              type="button"
                              className="btn-secondary btn-sm"
                              style={{ flex: 1, minHeight: '34px' }}
                              onClick={() => {
                                let msg = '';
                                mutateGame((draft) => {
                                  msg = respondToPostingRequest(draft, req.playerId, false).message;
                                });
                                if (msg) notify(msg);
                              }}
                            >
                              見送る（残留）
                            </button>
                          </div>
                        </div>
                      );
                    })}

                    {showProactivePosting && eligiblePosters.length > 0 && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', padding: '8px', borderRadius: '8px', background: '#F8FAFC', border: '1px solid #CBD5E1' }}>
                        <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#3730A3' }}>
                          自球団からポスティングを容認してMLBへ送り出す（在籍4年以上・32歳以下・OVR70+）
                        </div>
                        {eligiblePosters.map((p) => {
                          const estFee = estimatePostingFee(p);
                          return (
                            <div key={p.id} className="player-row" style={{ padding: '6px 8px' }}>
                              <button
                                type="button"
                                style={{ display: 'flex', alignItems: 'center', gap: '6px', textAlign: 'left', flex: 1, minWidth: 0 }}
                                onClick={() => onSelectPlayer(p.id)}
                              >
                                <PlayerAvatar player={p} teamColor={userTeam.color} secondaryColor={userTeam.secondaryColor} size={26} />
                                <PosPill pos={p.primaryPos} />
                                <div style={{ minWidth: 0 }}>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
                                    <span style={{ fontWeight: 800, fontSize: '12px' }}>{p.name}</span>
                                    <StarBadge player={p} />
                                    <AgeBadge age={p.age} />
                                  </div>
                                  <div className="tabular section-sub">想定譲渡金 +{formatFunds(estFee)}</div>
                                </div>
                              </button>
                              <button
                                type="button"
                                className="btn-primary btn-sm"
                                style={{ whiteSpace: 'nowrap', flexShrink: 0, minHeight: '30px', fontSize: '11px' }}
                                onClick={() => {
                                  let msg = '';
                                  mutateGame((draft) => {
                                    msg = initiateUserPosting(draft, p.id).message;
                                  });
                                  if (msg) notify(msg);
                                }}
                              >
                                ポスティング容認
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {otherMoves.length > 0 && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                        {otherMoves.map((m) => (
                          <button
                            key={m.playerId}
                            type="button"
                            className="player-row"
                            style={{ width: '100%', textAlign: 'left', padding: '6px 8px' }}
                            onClick={() => onSelectPlayer(m.playerId)}
                          >
                            <div style={{ minWidth: 0 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' }}>
                                <TeamBadge team={state.teams[m.originTeamId]} />
                                <PosPill pos={m.pos} />
                                <strong style={{ fontSize: '12px' }}>{m.playerName}</strong>
                                <AgeBadge age={m.age} />
                              </div>
                              <div className="section-sub" style={{ marginTop: '2px' }}>{m.message}</div>
                            </div>
                            <span className="mlb-chip" style={{ flexShrink: 0 }}>
                              {m.status === 'approved_mlb' ? 'MLB決' : m.status === 'rejected' ? '残留' : '破談'}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* MLB Returnees */}
              {(os.mlbReturnees ?? []).length > 0 && (
                <div className="card">
                  <div className="card-header">
                    <h3 className="card-title">🇯🇵 メジャー帰国選手（NPB復帰交渉）</h3>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {(os.mlbReturnees ?? []).map((ret) => {
                      const pl = state.players[ret.playerId];
                      if (!pl) return null;
                      return (
                        <div key={ret.playerId} className="player-row">
                          <button
                            type="button"
                            style={{ display: 'flex', alignItems: 'center', gap: '6px', textAlign: 'left', flex: 1, minWidth: 0 }}
                            onClick={() => onSelectPlayer(pl.id)}
                          >
                            <PlayerAvatar player={pl} teamColor="#1E3A8A" secondaryColor="#334155" size={28} />
                            <PosPill pos={pl.primaryPos} />
                            <div style={{ minWidth: 0 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
                                <strong style={{ fontSize: '12.5px' }}>{pl.name}</strong>
                                <StarBadge player={pl} />
                                <AgeBadge age={pl.age} />
                              </div>
                              <div className="tabular section-sub">
                                元{ret.prevMlbClub} / 希望年俸 {formatSalary(ret.askingSalary)}
                              </div>
                            </div>
                          </button>
                          {ret.signedTeamId ? (
                            <span style={{ fontSize: '11px', fontWeight: 800, color: '#16A34A', whiteSpace: 'nowrap' }}>
                              {state.teams[ret.signedTeamId]?.shortName}契約
                            </span>
                          ) : (
                            <button
                              type="button"
                              className="btn-primary btn-sm"
                              style={{ minHeight: '32px', whiteSpace: 'nowrap', flexShrink: 0 }}
                              onClick={() => {
                                let msg = '';
                                mutateGame((draft) => {
                                  msg = signMlbReturnee(draft, pl.id).message;
                                });
                                if (msg) notify(msg);
                              }}
                            >
                              獲得する
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="card">
                <div className="card-header">
                  <h3 className="card-title">FA宣言選手リスト（{os.faListings.length}名）</h3>
                </div>
                {os.faListings.length === 0 ? (
                  <div className="section-sub">今オフはFA宣言した選手がいませんでした。</div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {os.faListings.map((fa) => {
                      const p = state.players[fa.playerId];
                      if (!p) return null;
                      const sal = faBidSal[p.id] ?? fa.askingSalary;
                      const yrs = faBidYrs[p.id] ?? fa.askingYears;
                      const isOwn = fa.originTeamId === state.userTeamId;
                      return (
                        <div key={p.id} className="player-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '6px' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <button type="button" style={{ display: 'flex', alignItems: 'center', gap: '6px', textAlign: 'left' }} onClick={() => onSelectPlayer(p.id)}>
                              <PlayerAvatar
                                player={p}
                                teamColor={state.teams[fa.originTeamId]?.color}
                                secondaryColor={state.teams[fa.originTeamId]?.secondaryColor}
                                size={28}
                              />
                              <TeamBadge team={state.teams[fa.originTeamId]} />
                              <PosPill pos={p.primaryPos} />
                              <strong>{p.name}</strong>
                              <StarBadge player={p} />
                              <AgeBadge age={p.age} />
                            </button>
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                padding: '2px 7px',
                                borderRadius: '5px',
                                fontSize: '11px',
                                fontWeight: 900,
                                background: fa.rank === 'A' ? '#FCE7F3' : fa.rank === 'B' ? '#FEF3C7' : '#DCFCE7',
                                color: fa.rank === 'A' ? '#9D174D' : fa.rank === 'B' ? '#92400E' : '#166534',
                                border: '1px solid rgba(0,0,0,0.08)',
                              }}
                            >
                              FA-{fa.rank}
                            </span>
                          </div>
                          <div className="section-sub">
                            希望：{formatSalary(fa.askingSalary)}・{fa.askingYears}年 /{' '}
                            {isOwn ? '自球団選手（宣言残留可）' : `ランク${fa.rank}（${fa.rank === 'C' ? '補償なし' : '人的/金銭補償対象'}）`}
                          </div>
                          {fa.signedTeamId ? (
                            <div style={{ fontSize: '12px', fontWeight: 800, color: '#16A34A' }}>
                              契約決定：{state.teams[fa.signedTeamId]?.name}
                            </div>
                          ) : (
                            <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
                              <button
                                type="button"
                                className="btn-secondary btn-sm"
                                onClick={() => setFaBidSal((m) => ({ ...m, [p.id]: Math.max(2000, sal - 1000) }))}
                              >
                                -1000万
                              </button>
                              <span className="tabular" style={{ fontWeight: 800 }}>{formatSalary(sal)}</span>
                              <button
                                type="button"
                                className="btn-secondary btn-sm"
                                onClick={() => setFaBidSal((m) => ({ ...m, [p.id]: sal + 1000 }))}
                              >
                                +1000万
                              </button>
                              <select
                                className="select-field"
                                style={{ width: '74px', minHeight: '34px', padding: '2px 6px' }}
                                value={yrs}
                                onChange={(e) => setFaBidYrs((m) => ({ ...m, [p.id]: Number(e.target.value) }))}
                              >
                                <option value={2}>2年</option>
                                <option value={3}>3年</option>
                                <option value={4}>4年</option>
                              </select>
                              <button
                                type="button"
                                className="btn-primary btn-sm"
                                style={{ minHeight: '34px' }}
                                onClick={() => {
                                  let res = { success: false, message: '' };
                                  mutateGame((draft) => {
                                    res = bidOnFreeAgent(draft, p.id, sal, yrs);
                                  });
                                  notify(res.message);
                                }}
                              >
                                {isOwn ? '残留交渉' : '獲得オファー'}
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <button
                type="button"
                className="btn-primary"
                onClick={() => mutateGame((draft) => resolveRemainingCpuFreeAgentsAndAdvance(draft))}
              >
                FA交渉を締め切り、新外国人獲得へ進む ›
              </button>
            </>
          )}
        </>
      )}

      {/* STEP 7: FOREIGN PICKUP & SPRING CAMP */}
      {os.step === 'foreign_pickup' && (
        <>
          <div className="card">
            <div className="card-header">
              <h3 className="card-title">新外国人スカウトリスト</h3>
              <span className="section-sub">1軍登録は4名まで（保有は何名でも可）</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '7px', maxHeight: '420px', overflowY: 'auto' }}>
              {os.foreignPool.map((cand) => (
                <div key={cand.id} className="player-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: '5px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <PlayerAvatar player={cand.truePlayer} teamColor="#334155" secondaryColor="#0F172A" size={28} />
                      <PosPill pos={cand.primaryPos} />
                      <strong>{cand.name}</strong>
                      <AgeBadge age={cand.age} />
                      <span className="section-sub">{cand.originCountry}</span>
                    </div>
                    <span className="tabular" style={{ fontWeight: 800, fontSize: '12px' }}>
                      {formatSalary(cand.askingSalary)}
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center', fontSize: '11px' }}>
                    <RankBadge rank={cand.displayedGrades.main1} />
                    <RankBadge rank={cand.displayedGrades.main2} />
                    <RankBadge rank={cand.displayedGrades.main3} />
                    <span className="section-sub">{cand.scoutComment}</span>
                  </div>
                  {cand.signedByTeamId ? (
                    <div style={{ fontSize: '11px', fontWeight: 800, color: '#16A34A' }}>
                      入団決定：{state.teams[cand.signedByTeamId]?.name}
                    </div>
                  ) : (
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
                      この外国人選手を獲得する
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <button
            type="button"
            className="btn-primary"
            onClick={() => mutateGame((draft) => finishOffseasonAndStartNextSeason(draft))}
          >
            春季キャンプを経て {state.year + 1}年シーズンを開幕する！
          </button>
        </>
      )}
    </div>
  );
}
