import { formatAvg, formatEra, formatSalary } from '../../engine/ratings';
import type { GameState, Player, TradeOffer } from '../../types';
import { AgeBadge, ConditionBadge, PosPill, StarBadge, TeamBadge } from './Badges';
import { PlayerAvatar } from './PlayerAvatar';

interface Props {
  state: GameState;
  offer: TradeOffer;
  onSelectPlayer: (playerId: string) => void;
  onAccept: () => void;
  onDecline: () => void;
}

export function PendingTradeOfferCard({
  state,
  offer,
  onSelectPlayer,
  onAccept,
  onDecline,
}: Props) {
  const fromTeam = state.teams[offer.fromTeamId];
  const userTeam = state.teams[state.userTeamId];
  const givePlayers = offer.givePlayerIds
    .map((id) => state.players[id])
    .filter((p): p is Player => Boolean(p));
  const receivePlayers = offer.receivePlayerIds
    .map((id) => state.players[id])
    .filter((p): p is Player => Boolean(p));

  const renderPlayerCard = (p: Player, teamObj: GameState['teams'][string] | undefined) => (
    <button
      key={p.id}
      type="button"
      className="player-row"
      style={{ width: '100%', textAlign: 'left', padding: '7px 9px', background: '#FFFFFF' }}
      onClick={() => onSelectPlayer(p.id)}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '7px', minWidth: 0, flex: 1 }}>
        <PlayerAvatar
          player={p}
          teamColor={teamObj?.color}
          secondaryColor={teamObj?.secondaryColor}
          size={30}
        />
        <PosPill pos={p.primaryPos} />
        <div style={{ minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
            <span style={{ fontWeight: 800, fontSize: '12.5px' }}>{p.name}</span>
            <StarBadge player={p} />
            <AgeBadge age={p.age} />
            <ConditionBadge condition={p.condition} />
          </div>
          <div className="tabular section-sub">
            {p.rosterStatus === 'ichigun' ? '1軍' : '2軍'} / {formatSalary(p.contract.salary)} /{' '}
            {p.primaryPos === 'P'
              ? `防${formatEra(p.seasonPitching.er, p.seasonPitching.outs)}`
              : `${formatAvg(p.seasonBatting.hits, p.seasonBatting.ab)} ${p.seasonBatting.hr}本`}
          </div>
        </div>
      </div>
      <span style={{ color: 'var(--text-muted)', fontWeight: 800, fontSize: '13px', flexShrink: 0 }}>›</span>
    </button>
  );

  return (
    <div className="alert-banner alert-info" style={{ gap: '8px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 900, fontSize: '13px' }}>
          {fromTeam && <TeamBadge team={fromTeam} />}
          <span>{fromTeam?.name ?? ''}からのトレード打診</span>
        </div>
        <span className="section-sub">選手タップで能力確認</span>
      </div>

      <div style={{ fontSize: '12px', lineHeight: 1.45 }}>{offer.message}</div>

      {givePlayers.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <div style={{ fontSize: '11px', fontWeight: 800, color: '#0369A1' }}>
            獲得する選手（相手提示）
          </div>
          {givePlayers.map((p) => renderPlayerCard(p, fromTeam))}
          {offer.cashFromCpu > 0 && (
            <div style={{ fontSize: '11px', fontWeight: 800, color: '#047857' }}>
              ＋ 金銭 {offer.cashFromCpu.toLocaleString()}万円
            </div>
          )}
        </div>
      )}

      {receivePlayers.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <div style={{ fontSize: '11px', fontWeight: 800, color: '#B45309' }}>
            放出する自球団選手
          </div>
          {receivePlayers.map((p) => renderPlayerCard(p, userTeam))}
        </div>
      )}

      <div style={{ display: 'flex', gap: '8px', marginTop: '2px' }}>
        <button
          type="button"
          className="btn-primary btn-sm"
          style={{ minHeight: '34px', flex: 1 }}
          onClick={onAccept}
        >
          承諾する
        </button>
        <button
          type="button"
          className="btn-secondary btn-sm"
          style={{ minHeight: '34px', flex: 1 }}
          onClick={onDecline}
        >
          断る
        </button>
      </div>
    </div>
  );
}
