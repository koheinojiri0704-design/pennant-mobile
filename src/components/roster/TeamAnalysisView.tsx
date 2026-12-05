import { useMemo, useState } from 'react';
import { formatSalary } from '../../engine/ratings';
import { analyzeTeamRoster, type PositionBucketKey } from '../../engine/teamAnalysis';
import type { GameState } from '../../types';
import { AgeBadge, ConditionBadge, InjuryPill, PosPill, StarBadge } from '../common/Badges';
import { PlayerAvatar } from '../common/PlayerAvatar';

interface Props {
  state: GameState;
  onSelectPlayer: (playerId: string) => void;
}

function heatBg(val: number, kind: 'young' | 'prime' | 'mid' | 'vet'): string {
  if (val === 0) return '#F8FAFC';
  if (kind === 'young') return val >= 3 ? '#BAE6FD' : '#E0F2FE';
  if (kind === 'prime') return val >= 3 ? '#A7F3D0' : '#ECFDF5';
  if (kind === 'mid') return val >= 3 ? '#FDE68A' : '#FEF3C7';
  return val >= 2 ? '#FECACA' : '#FEE2E2';
}

export function TeamAnalysisView({ state, onSelectPlayer }: Props) {
  const [selectedTeamId, setSelectedTeamId] = useState<string>(state.userTeamId);
  const [selectedPosKey, setSelectedPosKey] = useState<PositionBucketKey>('SP');

  const team = state.teams[selectedTeamId] ?? state.teams[state.userTeamId];

  const analysis = useMemo(() => {
    const roster = Object.values(state.players).filter(
      (p) => p.teamId === team.id && p.rosterStatus !== 'retired',
    );
    return analyzeTeamRoster(roster);
  }, [state.players, team.id]);

  const activeBucket =
    analysis.buckets.find((b) => b.key === selectedPosKey) ?? analysis.buckets[0];

  const maxBandTotal = Math.max(1, ...analysis.ageBands.map((b) => b.total));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      {/* Team Selector & Summary KPIs */}
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">戦力・年齢構成分析</h3>
          <span className="section-sub">トレード・ドラフト戦略用</span>
        </div>

        <select
          aria-label="分析する球団を選択"
          className="select-field"
          style={{ marginBottom: '10px' }}
          value={team.id}
          onChange={(e) => setSelectedTeamId(e.target.value)}
        >
          {state.teamOrder.map((tid) => (
            <option key={tid} value={tid}>
              {state.teams[tid].name}
              {tid === state.userTeamId ? '（自球団）' : ''}
            </option>
          ))}
        </select>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, 1fr)',
            gap: '6px',
            background: 'var(--bg-subtle)',
            padding: '8px 6px',
            borderRadius: '10px',
            border: '1px solid var(--border-color)',
            textAlign: 'center',
          }}
        >
          <div>
            <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>支配下</div>
            <div className="tabular" style={{ fontWeight: 900, fontSize: '14px' }}>
              {analysis.totalCount}人
            </div>
            <div className="tabular" style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
              投{analysis.pitcherCount}/野{analysis.batterCount}
            </div>
          </div>
          <div>
            <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>全体平均</div>
            <div className="tabular" style={{ fontWeight: 900, fontSize: '14px' }}>
              {analysis.avgAge}歳
            </div>
          </div>
          <div>
            <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>主力平均</div>
            <div className="tabular" style={{ fontWeight: 900, fontSize: '14px', color: analysis.coreAvgAge >= 30 ? '#B45309' : 'var(--text-primary)' }}>
              {analysis.coreAvgAge}歳
            </div>
          </div>
          <div>
            <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>平均★</div>
            <div className="tabular" style={{ fontWeight: 900, fontSize: '14px', color: '#D97706' }}>
              ★{analysis.avgStar}
            </div>
          </div>
        </div>
      </div>

      {/* GM Insights */}
      <div className="card">
        <div className="card-header" style={{ marginBottom: '6px' }}>
          <h3 className="card-title">編成診断コメント</h3>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {analysis.insights.map((ins, i) => {
            const cls =
              ins.severity === 'danger'
                ? 'alert-danger'
                : ins.severity === 'warning'
                  ? 'alert-warning'
                  : 'alert-info';
            return (
              <div
                key={i}
                className={`alert-banner ${cls}`}
                style={{ padding: '7px 10px', fontSize: '12px', fontWeight: 700 }}
              >
                {ins.text}
              </div>
            );
          })}
        </div>
      </div>

      {/* Position × Age Heatmap Matrix */}
      <div className="card">
        <div className="card-header" style={{ marginBottom: '6px' }}>
          <h3 className="card-title">ポジション × 年齢層 マトリクス</h3>
          <span className="section-sub">行タップで選手表示</span>
        </div>

        <table className="analysis-matrix">
          <thead>
            <tr>
              <th>守備</th>
              <th>〜22</th>
              <th>23-28</th>
              <th>29-33</th>
              <th>34〜</th>
              <th>計</th>
              <th>平均</th>
              <th>診断</th>
            </tr>
          </thead>
          <tbody>
            {analysis.buckets.map((b) => {
              const isSelected = b.key === activeBucket.key;
              const statusBg =
                b.status === 'short'
                  ? '#FEE2E2'
                  : b.status === 'aging'
                    ? '#FEF3C7'
                    : b.status === 'surplus'
                      ? '#DBEAFE'
                      : '#ECFDF5';
              const statusColor =
                b.status === 'short'
                  ? '#B91C1C'
                  : b.status === 'aging'
                    ? '#B45309'
                    : b.status === 'surplus'
                      ? '#1D4ED8'
                      : '#047857';

              return (
                <tr
                  key={b.key}
                  className={isSelected ? 'selected-matrix-row' : ''}
                  style={{ cursor: 'pointer' }}
                  onClick={() => setSelectedPosKey(b.key)}
                >
                  <td>
                    <span style={{ color: isSelected ? 'var(--accent-blue)' : 'var(--text-primary)' }}>
                      {b.label.replace('投手', '').replace('手', '')}
                    </span>
                  </td>
                  <td>
                    <span className="heat-cell" style={{ background: heatBg(b.young, 'young'), color: b.young === 0 ? '#CBD5E1' : '#0369A1' }}>
                      {b.young}
                    </span>
                  </td>
                  <td>
                    <span className="heat-cell" style={{ background: heatBg(b.prime, 'prime'), color: b.prime === 0 ? '#CBD5E1' : '#047857' }}>
                      {b.prime}
                    </span>
                  </td>
                  <td>
                    <span className="heat-cell" style={{ background: heatBg(b.mid, 'mid'), color: b.mid === 0 ? '#CBD5E1' : '#B45309' }}>
                      {b.mid}
                    </span>
                  </td>
                  <td>
                    <span className="heat-cell" style={{ background: heatBg(b.vet, 'vet'), color: b.vet === 0 ? '#CBD5E1' : '#B91C1C' }}>
                      {b.vet}
                    </span>
                  </td>
                  <td style={{ fontWeight: 900 }}>{b.count}</td>
                  <td>{b.count > 0 ? `${b.avgAge}` : '-'}</td>
                  <td>
                    <span
                      style={{
                        display: 'inline-block',
                        padding: '1px 5px',
                        borderRadius: '4px',
                        fontSize: '10px',
                        fontWeight: 800,
                        background: statusBg,
                        color: statusColor,
                      }}
                    >
                      {b.statusLabel}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Selected Position Player Drill-down */}
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">
            {activeBucket.label} 一覧（{activeBucket.count}名 / 目安 {activeBucket.minTarget}〜{activeBucket.maxIdeal}名）
          </h3>
          <span className="section-sub">平均 {activeBucket.avgAge}歳</span>
        </div>

        {activeBucket.players.length === 0 ? (
          <div className="section-sub">該当ポジションの選手はいません。</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {activeBucket.players.map((p) => (
              <button
                key={p.id}
                type="button"
                className="player-row"
                style={{ width: '100%', textAlign: 'left' }}
                onClick={() => onSelectPlayer(p.id)}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '7px', minWidth: 0 }}>
                  <PlayerAvatar
                    player={p}
                    teamColor={team.color}
                    secondaryColor={team.secondaryColor}
                    size={30}
                  />
                  <PosPill pos={p.primaryPos} />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
                      <span style={{ fontWeight: 800 }}>{p.name}</span>
                      <AgeBadge age={p.age} />
                      <StarBadge player={p} />
                      <ConditionBadge condition={p.condition} />
                      <InjuryPill player={p} />
                    </div>
                    <div className="tabular section-sub">
                      {p.rosterStatus === 'ichigun' ? '1軍' : '2軍'} / {formatSalary(p.contract.salary)}
                    </div>
                  </div>
                </div>
                <span style={{ color: 'var(--text-muted)', fontSize: '13px', fontWeight: 800 }}>›</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 5-Band Age Distribution Chart */}
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">年代別 選手層グラフ</h3>
          <span className="section-sub">
            <span style={{ color: '#2563EB', fontWeight: 800 }}>■ 投手</span>{' '}
            <span style={{ color: '#16A34A', fontWeight: 800 }}>■ 野手</span>
          </span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '7px' }}>
          {analysis.ageBands.map((band) => {
            const pWidth = (band.pitchers / maxBandTotal) * 100;
            const bWidth = (band.batters / maxBandTotal) * 100;
            return (
              <div key={band.label} className="age-bar-row">
                <span style={{ fontWeight: 800, color: 'var(--text-secondary)' }}>{band.label}</span>
                <div
                  style={{
                    height: '14px',
                    background: '#F1F5F9',
                    borderRadius: '999px',
                    overflow: 'hidden',
                    display: 'flex',
                  }}
                >
                  <div style={{ width: `${pWidth}%`, background: '#3B82F6', height: '100%' }} />
                  <div style={{ width: `${bWidth}%`, background: '#22C55E', height: '100%' }} />
                </div>
                <span className="tabular" style={{ textAlign: 'right', fontWeight: 800 }}>
                  {band.total}人
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
