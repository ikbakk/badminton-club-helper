import { selectedClubId } from '$lib/club-context';
import {
	isDemoClub,
	localDemoClub,
	localDemoRoster,
	localDemoStartSession,
	updateLocalDemo
} from '$lib/features/demo/local-store';
import { cached, client, type Club, type RosterPlayer } from './shared';

export async function getClub(clubId = selectedClubId()) {
	if (isDemoClub(clubId)) return localDemoClub();
	if (!(await client().auth.getSession()).data.session) return null;
	const { data, error } = await client().rpc('my_club');
	if (error) throw error;
	return ((data ?? []) as Club[]).find((club) => club.id === clubId) ?? null;
}
export async function getRoster(clubId: string) {
	if (isDemoClub(clubId)) return localDemoRoster();
	const { data, error } = await client().rpc('club_roster', { p_club_id: clubId });
	if (error) throw error;
	return (data ?? []) as RosterPlayer[];
}
export async function bootstrapClub(name: string) {
	const { data, error } = await client().rpc('create_club', { p_name: name });
	if (error) throw error;
	return data as string;
}
export async function addPlayer(clubId: string, name: string) {
	if (isDemoClub(clubId)) {
		updateLocalDemo((state) =>
			state.participants.push({
				id: `demo-player-${Date.now()}`,
				name,
				membership: 'MEMBER',
				rating: 1200,
				uncertainty: 280,
				status: 'OUT',
				consecutiveMatches: 0,
				opportunities: 0,
				missedOpportunities: 0,
				currentOpportunityDebt: 0,
				rotationsPlayed: 0,
				setsPlayed: 0
			})
		);
		return;
	}
	const { error } = await client().rpc('add_roster_player', {
		p_club_id: clubId,
		p_name: name,
		p_membership: 'MEMBER'
	});
	if (error) throw error;
}
export async function promoteGuestToMember(clubId: string, playerId: string) {
	if (isDemoClub(clubId)) {
		updateLocalDemo((state) => {
			const player = state.participants.find((item) => item.id === playerId);
			if (player) player.membership = 'MEMBER';
		});
		return;
	}
	const { error } = await client().rpc('promote_guest_to_member', {
		p_club_id: clubId,
		p_player_id: playerId
	});
	if (error) throw error;
}
export async function startSession(
	clubId: string,
	courtCount = 1,
	matchMode: 'ASSISTED' | 'MANUAL' = 'ASSISTED',
	countKok = true
) {
	const localSession = localDemoStartSession(clubId, courtCount, matchMode, countKok);
	if (localSession) return localSession;
	if (!Number.isSafeInteger(courtCount) || courtCount < 1) {
		throw new Error('Jumlah court harus berupa bilangan bulat positif.');
	}
	const { data, error } = await client().rpc('start_session', {
		p_club_id: clubId,
		p_court_count: courtCount,
		p_match_mode: matchMode,
		p_count_kok: countKok
	});
	if (error) throw error;
	return data as string;
}
export type PublicClub = { id: string; name: string };
export async function getPublicClub(clubId = selectedClubId()) {
	if (!clubId) return null;
	if (isDemoClub(clubId)) return { id: clubId, name: 'Klub Demo' };
	return cached(`club:${clubId}`, async () => {
		const { data, error } = await client()
			.from('public_club_profile')
			.select('id,name')
			.eq('id', clubId)
			.limit(1);
		if (error) throw error;
		return ((data ?? []) as PublicClub[]).find((club) => club.id === clubId) ?? null;
	});
}
export async function getPublicRoster(clubId: string) {
	if (isDemoClub(clubId))
		return localDemoRoster().map(({ id, display_name, membership_type }) => ({
			id,
			display_name,
			membership_type
		}));
	return cached(`roster:${clubId}`, async () => {
		const { data, error } = await client()
			.from('public_member_roster')
			.select('id,display_name,membership_type')
			.eq('club_id', clubId)
			.order('display_name');
		if (error) throw error;
		return data ?? [];
	});
}
