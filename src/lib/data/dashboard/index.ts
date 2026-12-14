/**
 * Club, public read-model and admin finance data access, split by concern.
 * Import from `$lib/data/dashboard`.
 * - shared: query helpers and club/roster types
 * - club: club and roster reads and admin roster commands
 * - history / players / fund: public read models
 * - finance: admin fee, payment and expense commands
 * - prefetch: route-level cache warming
 */
export type { Club, RosterPlayer } from './shared';
export { invalidatePublicData } from './shared';
export * from './club';
export * from './history';
export * from './players';
export * from './fund';
export * from './finance';
export * from './prefetch';
