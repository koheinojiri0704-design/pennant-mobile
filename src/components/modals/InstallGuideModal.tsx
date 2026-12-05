interface Props {
  onClose: () => void;
}

export function InstallGuideModal({ onClose }: Props) {
  const isStandalone =
    typeof window !== 'undefined' &&
    (window.matchMedia('(display-mode: standalone)').matches ||
      Boolean((window.navigator as unknown as { standalone?: boolean }).standalone));

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ fontWeight: 900, fontSize: '16px' }}>iPhoneホーム画面への追加方法</div>
          <button type="button" className="modal-close-btn" onClick={onClose} aria-label="閉じる">
            ✕
          </button>
        </div>

        <div className="modal-body">
          {isStandalone ? (
            <div className="alert-banner alert-info">
              <div style={{ fontWeight: 800 }}>現在、ホーム画面アプリ（スタンドアロン）モードで起動中です！</div>
              <div style={{ fontSize: '12px' }}>フルスクリーンで快適にプレイできます。</div>
            </div>
          ) : (
            <div className="alert-banner alert-info">
              <div style={{ fontWeight: 800 }}>アプリのように全画面＆オフラインで遊べます</div>
              <div style={{ fontSize: '12px' }}>
                iPhoneのSafariで開いた状態で、下の3ステップを行うとホーム画面に専用アイコンが追加されます。
              </div>
            </div>
          )}

          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: '28px', height: '28px', borderRadius: '999px', background: '#1D4ED8', color: '#FFFFFF', fontWeight: 900, fontSize: '13px', flexShrink: 0 }}>
                1
              </span>
              <div>
                <div style={{ fontWeight: 800 }}>Safari画面下の「共有」ボタンをタップ</div>
                <div className="section-sub">四角から上向き矢印（↑）が出ているアイコンです。</div>
              </div>
            </div>
            <div style={{ display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: '28px', height: '28px', borderRadius: '999px', background: '#1D4ED8', color: '#FFFFFF', fontWeight: 900, fontSize: '13px', flexShrink: 0 }}>
                2
              </span>
              <div>
                <div style={{ fontWeight: 800 }}>メニューをスクロールし「ホーム画面に追加」を選択</div>
                <div className="section-sub">「＋」マークが付いた項目をタップしてください。</div>
              </div>
            </div>
            <div style={{ display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: '28px', height: '28px', borderRadius: '999px', background: '#16A34A', color: '#FFFFFF', fontWeight: 900, fontSize: '13px', flexShrink: 0 }}>
                3
              </span>
              <div>
                <div style={{ fontWeight: 800 }}>右上の「追加」をタップして完了！</div>
                <div className="section-sub">セーブデータは端末内のIndexedDBに自動保存されます。</div>
              </div>
            </div>
          </div>

          <button type="button" className="btn-primary" style={{ width: '100%' }} onClick={onClose}>
            わかりました
          </button>
        </div>
      </div>
    </div>
  );
}
