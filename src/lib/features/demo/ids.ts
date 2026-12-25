/** Demo identity checks. Pure and server-safe: no storage or Supabase imports. */
export const DEMO_CLUB_ID = 'demo';

export const isDemoClub = (clubId: string | null | undefined) => clubId === DEMO_CLUB_ID;
export const isDemoSessionId = (sessionId: string) => sessionId.startsWith('demo-session');
export const isDemoMatchId = (matchId: string) => matchId.startsWith('demo-match-');
/** Set ids reuse the match-id prefix in the demo. */
export const isDemoSetId = isDemoMatchId;
