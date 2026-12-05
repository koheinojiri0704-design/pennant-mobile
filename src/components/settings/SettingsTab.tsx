import { useState } from 'react';
import {
  exportGameStateJson,
  importGameStateJson,
  type SaveSlotMeta,
} from '../../storage/saveStore';
import type { GameState } from '../../types';

interface Props {
  state: GameState;
  saveSlots: SaveSlotMeta[];
  mutateGame: (fn: (draft: GameState) => void) => void;
  onSaveSlot: (slotId: string, label: string) => void;
  onLoadSlot: (slotId: string) => void;
  onDeleteSlot: (slotId: string) => void;
  onImportState: (imported: GameState) => void;
  onNewGameReset: () => void;
  onOpenInstallGuide: () => void;
  notify: (msg: string) => void;
}

export function SettingsTab({
  state,
  saveSlots,
  mutateGame,
  onSaveSlot,
  onLoadSlot,
  onDeleteSlot,
  onImportState,
  onNewGameReset,
  onOpenInstallGuide,
  notify,
}: Props) {
  const userTeam = state.teams[state.userTeamId];
  const [teamNameEdit, setTeamNameEdit] = useState(userTeam.name);
  const [selectedEditPlayerId, setSelectedEditPlayerId] = useState<string>('');
  const [playerNameEdit, setPlayerNameEdit] = useState('');
  const [importJsonText, setImportJsonText] = useState('');

  const userRoster = Object.values(state.players)
    .filter((p) => p.teamId === userTeam.id && p.rosterStatus !== 'retired')
    .sort((a, b) => a.uniformNumber - b.uniformNumber);

  const handleDownloadBackup = () => {
    const json = exportGameStateJson(state);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `pennant_${state.year}_${userTeam.code}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('セーブデータをJSONファイルで書き出しました');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      {/* iPhone PWA Install Card */}
      <div className="card" style={{ background: '#EFF6FF', borderColor: '#BFDBFE' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
          <div>
            <div style={{ fontWeight: 900, fontSize: '14px', color: '#1E3A8A' }}>
              iPhoneホーム画面にアプリとして追加
            </div>
            <div className="section-sub">オフライン動作・フルスクリーン表示に対応</div>
          </div>
          <button type="button" className="btn-primary btn-sm" style={{ minHeight: '36px' }} onClick={onOpenInstallGuide}>
            手順を見る
          </button>
        </div>
      </div>

      {/* Auto-stop settings */}
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">日程進行の自動停止設定</h3>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '13px' }}>
          {(
            [
              ['onIchigunInjury', '1軍選手がケガで離脱した時に停止'],
              ['onTradeOffer', '他球団からトレード打診が届いた時に停止'],
              ['onTradeDeadline', '補強期限（7月31日）に停止'],
              ['onInterleagueStart', 'セ・パ交流戦の開幕日に停止'],
              ['onSeasonEnd', 'シーズン終了（CS進出決定）時に停止'],
            ] as const
          ).map(([key, label]) => (
            <label key={key} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
              <span style={{ fontWeight: 700 }}>{label}</span>
              <input
                type="checkbox"
                checked={state.autoStop[key]}
                onChange={(e) =>
                  mutateGame((draft) => {
                    draft.autoStop[key] = e.target.checked;
                  })
                }
                style={{ width: '20px', height: '20px' }}
              />
            </label>
          ))}
        </div>
      </div>

      {/* Save Slots */}
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">セーブスロット管理</h3>
          <span className="section-sub">自動セーブ対応</span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {[
            { id: 'slot1', label: 'セーブ枠 1' },
            { id: 'slot2', label: 'セーブ枠 2' },
            { id: 'slot3', label: 'セーブ枠 3' },
          ].map((s) => {
            const meta = saveSlots.find((m) => m.slotId === s.id);
            return (
              <div key={s.id} className="player-row">
                <div>
                  <div style={{ fontWeight: 800 }}>{s.label}</div>
                  <div className="section-sub">
                    {meta ? `${meta.teamName} (${meta.year}年 ${meta.seasonDay}日目)` : '空きスロット'}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '5px' }}>
                  <button
                    type="button"
                    className="btn-primary btn-sm"
                    style={{ minHeight: '34px' }}
                    onClick={() => onSaveSlot(s.id, s.label)}
                  >
                    保存
                  </button>
                  {meta && (
                    <>
                      <button
                        type="button"
                        className="btn-secondary btn-sm"
                        style={{ minHeight: '34px' }}
                        onClick={() => onLoadSlot(s.id)}
                      >
                        読込
                      </button>
                      <button
                        type="button"
                        className="btn-danger btn-sm"
                        style={{ minHeight: '34px' }}
                        onClick={() => onDeleteSlot(s.id)}
                      >
                        削除
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Team & Player Name Customization */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <h3 className="card-title">球団名・選手名カスタマイズ</h3>
        <div style={{ display: 'flex', gap: '6px' }}>
          <input
            type="text"
            className="input-field"
            value={teamNameEdit}
            onChange={(e) => setTeamNameEdit(e.target.value)}
            maxLength={18}
          />
          <button
            type="button"
            className="btn-secondary"
            style={{ flexShrink: 0 }}
            onClick={() => {
              const trimmed = teamNameEdit.trim();
              if (!trimmed) return;
              mutateGame((draft) => {
                draft.teams[draft.userTeamId].name = trimmed;
                draft.teams[draft.userTeamId].shortName = trimmed.slice(0, 3);
              });
              notify('球団名を変更しました');
            }}
          >
            球団名変更
          </button>
        </div>

        <select
          aria-label="名前を変更する選手"
          className="select-field"
          value={selectedEditPlayerId}
          onChange={(e) => {
            const id = e.target.value;
            setSelectedEditPlayerId(id);
            setPlayerNameEdit(state.players[id]?.name ?? '');
          }}
        >
          <option value="">選手名を変更する場合は選択...</option>
          {userRoster.map((p) => (
            <option key={p.id} value={p.id}>
              #{p.uniformNumber} {p.name} ({p.primaryPos})
            </option>
          ))}
        </select>

        {selectedEditPlayerId && (
          <div style={{ display: 'flex', gap: '6px' }}>
            <input
              type="text"
              className="input-field"
              value={playerNameEdit}
              onChange={(e) => setPlayerNameEdit(e.target.value)}
              maxLength={16}
            />
            <button
              type="button"
              className="btn-secondary"
              style={{ flexShrink: 0 }}
              onClick={() => {
                const trimmed = playerNameEdit.trim();
                if (!trimmed) return;
                mutateGame((draft) => {
                  if (draft.players[selectedEditPlayerId]) {
                    draft.players[selectedEditPlayerId].name = trimmed;
                  }
                });
                notify('選手名を変更しました');
              }}
            >
              変更
            </button>
          </div>
        )}
      </div>

      {/* JSON Export / Import */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <h3 className="card-title">データのバックアップ書き出し / 復元</h3>
        <button type="button" className="btn-secondary" onClick={handleDownloadBackup}>
          JSONバックアップファイルを保存
        </button>
        <input
          type="text"
          className="input-field"
          placeholder="書き出したJSON文字列を貼り付けて復元..."
          value={importJsonText}
          onChange={(e) => setImportJsonText(e.target.value)}
        />
        {importJsonText.trim() && (
          <button
            type="button"
            className="btn-primary btn-sm"
            onClick={() => {
              try {
                const parsed = importGameStateJson(importJsonText);
                onImportState(parsed);
                setImportJsonText('');
                notify('バックアップから復元しました');
              } catch (err) {
                notify(err instanceof Error ? err.message : '復元に失敗しました');
              }
            }}
          >
            貼り付けたJSONから復元する
          </button>
        )}
      </div>

      {/* New Franchise */}
      <button type="button" className="btn-danger" style={{ minHeight: '44px' }} onClick={onNewGameReset}>
        球団選択画面に戻る（新しいペナントを始める）
      </button>
    </div>
  );
}
