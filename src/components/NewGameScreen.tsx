import { useMemo, useState } from 'react';
import { TEAM_TEMPLATES } from '../data/teams';
import { formatFunds } from '../engine/ratings';
import { createNewGame } from '../engine/seasonController';
import type { SaveSlotMeta } from '../storage/saveStore';
import type { GameState } from '../types';

interface Props {
  saveSlots: SaveSlotMeta[];
  onStartNew: (state: GameState) => void;
  onLoadSlot: (slotId: string) => void;
  onOpenInstallGuide: () => void;
}

export function NewGameScreen({
  saveSlots,
  onStartNew,
  onLoadSlot,
  onOpenInstallGuide,
}: Props) {
  const [leagueTab, setLeagueTab] = useState<'central' | 'pacific'>('central');
  const [selectedId, setSelectedId] = useState<string>('tokyo_emp');
  const [customName, setCustomName] = useState<string>('');

  const filteredTeams = useMemo(
    () => TEAM_TEMPLATES.filter((t) => t.league === leagueTab),
    [leagueTab],
  );
  const selectedTemplate =
    TEAM_TEMPLATES.find((t) => t.id === selectedId) ?? TEAM_TEMPLATES[0];

  const handleStart = () => {
    const newState = createNewGame(selectedTemplate.id, customName);
    onStartNew(newState);
  };

  return (
    <div className="app-shell">
      <header className="top-hud">
        <div className="top-hud-row">
          <div>
            <h1 style={{ margin: 0, fontSize: '18px', fontWeight: 900 }}>
              プロ野球ペナント
            </h1>
            <div style={{ fontSize: '11px', color: '#CBD5E1' }}>
              確率打席エンジン × 本格球団経営シミュレーション
            </div>
          </div>
          <button
            type="button"
            className="top-hud-pill"
            onClick={onOpenInstallGuide}
          >
            📲 ホーム画面に追加
          </button>
        </div>
      </header>

      <main className="main-content" style={{ paddingBottom: '28px' }}>
        {saveSlots.length > 0 && (
          <div className="card">
            <div className="card-header">
              <h2 className="card-title">前回の続きから再開</h2>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {saveSlots.map((slot) => (
                <button
                  key={slot.slotId}
                  type="button"
                  className="player-row"
                  style={{ width: '100%', textAlign: 'left' }}
                  onClick={() => onLoadSlot(slot.slotId)}
                >
                  <div>
                    <div style={{ fontWeight: 800 }}>
                      {slot.teamName}（{slot.year}年）
                    </div>
                    <div className="section-sub">
                      {slot.label}・
                      {slot.phase === 'regular'
                        ? `シーズン ${slot.seasonDay}日目`
                        : slot.phase === 'offseason'
                          ? 'オフシーズン'
                          : 'ポストシーズン'}
                    </div>
                  </div>
                  <span style={{ color: 'var(--accent-blue)', fontWeight: 800, fontSize: '12px' }}>
                    再開 ›
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="card">
          <div className="card-header">
            <h2 className="card-title">指揮する球団を選択</h2>
            <span className="section-sub">全12球団・143試合</span>
          </div>

          <div className="seg-tabs" style={{ marginBottom: '10px' }}>
            <button
              type="button"
              className={`seg-tab ${leagueTab === 'central' ? 'active' : ''}`}
              onClick={() => {
                setLeagueTab('central');
                setSelectedId('tokyo_emp');
              }}
            >
              セ・リーグ（DHなし）
            </button>
            <button
              type="button"
              className={`seg-tab ${leagueTab === 'pacific' ? 'active' : ''}`}
              onClick={() => {
                setLeagueTab('pacific');
                setSelectedId('fukuoka_hawks');
              }}
            >
              パ・リーグ（DHあり）
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '7px' }}>
            {filteredTeams.map((t) => {
              const isSelected = t.id === selectedId;
              const styleLabel =
                t.teamStyle === 'sluggers'
                  ? '強打型'
                  : t.teamStyle === 'pitching'
                    ? '投手力型'
                    : t.teamStyle === 'speed_defense'
                      ? '機動力・守備型'
                      : t.teamStyle === 'young_rebuilding'
                        ? '若手育成型'
                        : t.teamStyle === 'veteran_contender'
                          ? '常勝軍団'
                          : 'バランス型';

              const parkTag =
                t.stadium.hrFactor >= 1.08
                  ? '打者天国'
                  : t.stadium.hrFactor <= 0.88
                    ? '投手有利'
                    : '標準球場';

              return (
                <button
                  key={t.id}
                  type="button"
                  className={`player-row ${isSelected ? 'selected-row' : ''}`}
                  style={{ width: '100%', textAlign: 'left', padding: '10px 12px' }}
                  onClick={() => setSelectedId(t.id)}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                    <span
                      className="team-code-badge"
                      style={{
                        backgroundColor: t.color,
                        width: '40px',
                        height: '32px',
                        fontSize: '12px',
                      }}
                    >
                      {t.code}
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 900, fontSize: '14px' }}>{t.name}</div>
                      <div className="section-sub">
                        {t.stadium.name}（{parkTag} / 収容{t.stadium.capacity.toLocaleString()}）
                      </div>
                    </div>
                  </div>
                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <div style={{ fontSize: '11px', fontWeight: 800, color: 'var(--accent-blue)' }}>
                      {styleLabel}
                    </div>
                    <div className="tabular section-sub">資金 {formatFunds(t.funds)}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="card">
          <label
            htmlFor="custom-team-name"
            style={{ display: 'block', fontSize: '12px', fontWeight: 800, marginBottom: '6px' }}
          >
            球団名カスタマイズ（任意・設定からいつでも変更可能）
          </label>
          <input
            id="custom-team-name"
            type="text"
            className="input-field"
            placeholder={`空欄で「${selectedTemplate.name}」のまま開始`}
            value={customName}
            onChange={(e) => setCustomName(e.target.value)}
            maxLength={18}
          />
          <button
            type="button"
            className="btn-primary"
            style={{ width: '100%', marginTop: '12px' }}
            onClick={handleStart}
          >
            {customName.trim() || selectedTemplate.name} でペナント開幕！
          </button>
        </div>
      </main>
    </div>
  );
}
