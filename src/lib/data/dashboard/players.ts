import { selectedClubId } from '$lib/club-context';
import { isDemoClub, localDemoRoster, readLocalDemo } from '$lib/features/demo/local-store';
import { cached, client } from './shared';
import { getPublicRoster } from './club';

export type PublicPlayerProfile = {
	id: string;
	display_name: string;
	membership_type: 'MEMBER' | 'GUEST';
	sessions: number;
	sets: number;
	wins: number;
	losses: number;
};
export type PublicPlayerSession = { id: string; started_at: string; closed_at: string | null };
export type PublicPlayerRating = { rating: number; uncertainty: number; algorithm_version: string };

export async function getPublicPlayerRating(
	playerId: string,
	clubId = selectedClubId()
): Promise<PublicPlayerRating | null> {
	if (isDemoClub(clubId)) {
		const person = localDemoRoster().find((player) => player.id === playerId);
		return person
			? { rating: person.rating, uncertainty: person.uncertainty, algorithm_version: 'demo' }
			: null;
	}
	if (!(await getPublicRoster(clubId)).some((player) => player.id === playerId)) return null;
	const { data, error } = await client().rpc('public_player_rating', { p_player_id: playerId });
	if (error) throw error;
	const row = data?.[0] as PublicPlayerRating | undefined;
	return row ? { ...row, rating: Number(row.rating), uncertainty: Number(row.uncertainty) } : null;
}

export async function getPublicPlayerProfile(playerId: string, clubId = selectedClubId()) {
	if (isDemoClub(clubId)) {
		const person = localDemoRoster().find((player) => player.id === playerId);
		return person
			? ({
					id: person.id,
					display_name: person.display_name,
					membership_type: person.membership_type,
					sessions: readLocalDemo().closedAt ? 1 : 0,
					sets: 0,
					wins: 0,
					losses: 0
				} as PublicPlayerProfile)
			: null;
	}
	if (!(await getPublicRoster(clubId)).some((player) => player.id === playerId)) return null;
	return cached(`player:${playerId}`, async () => {
		const { data, error } = await client().rpc('public_player_profile', { p_player_id: playerId });
		if (error) throw error;
		return (data?.[0] ?? null) as PublicPlayerProfile | null;
	});
}

export async function getPublicPlayerRecentSessions(playerId: string, clubId = selectedClubId()) {
	if (isDemoClub(clubId)) {
		const state = readLocalDemo();
		return state.session && state.closedAt && state.attendeeIds.includes(playerId)
			? ([
					{ id: state.session.id, started_at: state.session.started_at, closed_at: state.closedAt }
				] as PublicPlayerSession[])
			: [];
	}
	if (!(await getPublicRoster(clubId)).some((player) => player.id === playerId)) return [];
	return cached(`player-sessions:${playerId}`, async () => {
		const { data, error } = await client().rpc('public_player_recent_sessions', {
			p_player_id: playerId
		});
		if (error) throw error;
		return (data ?? []) as PublicPlayerSession[];
	});
}

export type PublicPlayerSessionSummary = {
	session_id: string;
	started_at: string;
	closed_at: string | null;
	sets: number;
	wins: number;
	losses: number;
	partners: string[];
	rating_change: number | null;
};
export async function getPublicPlayerSessionSummaries(playerId: string, clubId = selectedClubId()) {
	if (isDemoClub(clubId)) {
		const state = readLocalDemo();
		return state.session && state.closedAt && state.attendeeIds.includes(playerId)
			? ([
					{
						session_id: state.session.id,
						started_at: state.session.started_at,
						closed_at: state.closedAt,
						sets: state.completed.reduce(
							(sum, match) =>
								sum +
								match.sets.filter(
									(set) =>
										set.status === 'COMPLETED' &&
										set.players.some((player) => player.id === playerId)
								).length,
							0
						),
						wins: 0,
						losses: 0,
						partners: [],
						rating_change: null
					}
				] as PublicPlayerSessionSummary[])
			: [];
	}
	if (!(await getPublicRoster(clubId)).some((player) => player.id === playerId)) return [];
	return cached(`player-summary:${clubId}:${playerId}`, async () => {
		const { data, error } = await client().rpc('public_player_session_summaries', {
			p_club_id: clubId,
			p_player_id: playerId
		});
		if (error) throw error;
		return ((data ?? []) as PublicPlayerSessionSummary[]).map((row) => ({
			...row,
			rating_change: row.rating_change === null ? null : Number(row.rating_change)
		}));
	});
}
