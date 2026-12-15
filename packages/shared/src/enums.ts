export const RoleValues = ['BATTER', 'BOWLER', 'ALL_ROUNDER', 'WICKET_KEEPER'] as const;
export type Role = (typeof RoleValues)[number];

export const PlayerStatusValues = ['AVAILABLE', 'SOLD', 'UNSOLD', 'WITHDRAWN'] as const;
export type PlayerStatus = (typeof PlayerStatusValues)[number];

export const AuctionModeValues = ['LIVE', 'SIMULATION', 'MULTIPLAYER'] as const;
export type AuctionMode = (typeof AuctionModeValues)[number];

export const AuctionStatusValues = ['SETUP', 'READY', 'RUNNING', 'PAUSED', 'COMPLETE'] as const;
export type AuctionStatus = (typeof AuctionStatusValues)[number];

export const LotStatusValues = ['PENDING', 'OPEN', 'SOLD', 'UNSOLD'] as const;
export type LotStatus = (typeof LotStatusValues)[number];

export const EventSourceValues = ['VERIFIED', 'MANUAL', 'SIMULATED'] as const;
export type EventSource = (typeof EventSourceValues)[number];

export const UserRoleValues = ['GUEST', 'USER', 'MODERATOR', 'ADMIN', 'SUPERADMIN'] as const;
export type UserRole = (typeof UserRoleValues)[number];

export const WithdrawalReasonValues = [
  'OVER_VALUE',
  'PURSE_RESERVE',
  'OVERSEAS_FULL',
  'ROLE_FILLED',
  'SQUAD_FULL',
  'MANUAL_WITHDRAW',
  'DISCONNECT_TIMEOUT',
] as const;
export type WithdrawalReason = (typeof WithdrawalReasonValues)[number];

export interface RealtimeEventEnvelope<TType extends string = string, TPayload = Record<string, unknown>> {
  type: TType;
  seq: number;
  auctionId: string;
  source: EventSource;
  at: string;
  payload: TPayload;
}
