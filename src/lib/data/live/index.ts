/**
 * Live-session data access, split by concern. Import from `$lib/data/live`.
 * - types: shapes, query key, demo id guard
 * - read: snapshot loading
 * - attendance / matches / session: lifecycle and participant commands
 * - ratings: Algorithm 2 set commits via trusted server routes
 * - finance: kok and session fee commands
 * - realtime / rpc: broadcast and RPC plumbing
 */
export * from './types';
export * from './read';
export * from './realtime';
export * from './attendance';
export * from './matches';
export * from './session';
export * from './ratings';
export * from './finance';
