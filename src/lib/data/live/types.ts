import type { Participant } from '$lib/domain/types';

export type LiveSession = {
	id: string;
	club_id: string;
	started_at: string;
	court_count?: number;
	match_mode?: 'ASSISTED' | 'MANUAL';
	count_kok?: boolean;
};

export type MatchSet = {
	id: string;
	setNumber: number;
	status: 'IN_PROGRESS' | 'COMPLETED' | 'ABANDONED';
	teamAScore: number | null;
	teamBScore: number | null;
	players: { id: string; name: string; team: 'A' | 'B' }[];
};

export type ActiveMatch = {
	id: string;
	session_id: string;
	sequence_number: number;
	court_number?: number;
	sets: MatchSet[];
};

export type LiveSessionSnapshot = {
	session: LiveSession | null;
	participants: Participant[];
	activeMatch: ActiveMatch | null;
	activeMatches: ActiveMatch[];
};

export const liveSessionQueryKey = ['live', 'active-session'] as const;

export const emptyLiveSessionSnapshot: LiveSessionSnapshot = {
	session: null,
	participants: [],
	activeMatch: null,
	activeMatches: []
};

/** Demo sessions run against browser storage instead of Supabase. */
export const isDemoSessionId = (sessionId: string) => sessionId.startsWith('demo-session');
