import { getPublicClub } from '$lib/data/dashboard';
import { selectedClubId } from '$lib/club-context';
import { supabase } from '$lib/supabase';
import { isDemoClub, localDemoSnapshot } from '$lib/features/demo/local-store';
import type { Membership, Participant, ParticipantStatus } from '$lib/domain/types';
import {
	emptyLiveSessionSnapshot,
	type ActiveMatch,
	type LiveSession,
	type LiveSessionSnapshot
} from './types';

type LiveParticipantRow = {
	participant_id: string;
	player_id: string;
	display_name: string;
	membership_type: Membership;
	rating: string | number;
	uncertainty: string | number;
	status: ParticipantStatus;
	ready_since: string | null;
	leave_after_match: boolean;
};

type RotationFairnessRow = {
	participant_id: string;
	player_id: string;
	eligible_opportunities: number;
	missed_opportunities: number;
	current_opportunity_debt: number;
	rotations_played: number;
	sets_played: number;
	consecutive_rotations: number;
};

/** Capture the query's identity across its initial profile lookup and later reads. */
export async function loadClubLiveSession(clubId: string): Promise<LiveSessionSnapshot> {
	if (isDemoClub(clubId)) return localDemoSnapshot();
	if (!(await getPublicClub(clubId))) {
		throw new Error('Klub tidak ditemukan. Periksa tautan dari admin klub.');
	}
	return loadLiveSession(clubId);
}

export async function loadLiveSession(clubId = selectedClubId()): Promise<LiveSessionSnapshot> {
	if (!clubId) return emptyLiveSessionSnapshot;
	if (isDemoClub(clubId)) return localDemoSnapshot();
	if (!supabase) return emptyLiveSessionSnapshot;
	const { data: sessions, error: sessionError } = await supabase
		.from('live_session')
		.select('*')
		.eq('club_id', clubId)
		.limit(1);
	if (sessionError) throw sessionError;
	const session = sessions?.[0] as LiveSession | undefined;
	if (!session) return emptyLiveSessionSnapshot;
	const [participantsResult, matchesResult, authResult] = await Promise.all([
		supabase.from('live_participants').select('*').eq('session_id', session.id),
		supabase
			.from('live_active_match')
			.select('*')
			.eq('session_id', session.id)
			.order('court_number', { ascending: true }),
		supabase.auth.getSession()
	]);
	if (participantsResult.error) throw participantsResult.error;
	if (matchesResult.error) throw matchesResult.error;
	let fairnessRows: RotationFairnessRow[] = [];
	if (authResult.data.session) {
		const access = await supabase.rpc('my_club');
		if (access.error) throw access.error;
		const isAdmin = access.data?.some(
			(club: { id: string; is_club_admin: boolean }) =>
				club.id === session.club_id && club.is_club_admin
		);
		if (isAdmin) {
			const { data: fairness, error: fairnessError } = await supabase.rpc(
				'get_rotation_fairness_state',
				{ p_session_id: session.id }
			);
			if (fairnessError) throw fairnessError;
			fairnessRows = (fairness ?? []) as RotationFairnessRow[];
		}
	}
	const fairnessByPlayer = new Map(fairnessRows.map((row) => [row.player_id, row]));
	return {
		session,
		participants: (participantsResult.data ?? []).map((row) => {
			const participant = row as LiveParticipantRow;
			const fairness = fairnessByPlayer.get(participant.player_id);
			return {
				sessionParticipantId: participant.participant_id,
				id: participant.player_id,
				name: participant.display_name,
				membership: participant.membership_type,
				rating: Number(participant.rating),
				uncertainty: Number(participant.uncertainty),
				status: participant.status,
				readySince: participant.ready_since ? new Date(participant.ready_since) : undefined,
				consecutiveMatches: fairness?.consecutive_rotations ?? 0,
				opportunities: fairness?.eligible_opportunities ?? 0,
				missedOpportunities: fairness?.missed_opportunities ?? 0,
				currentOpportunityDebt: fairness?.current_opportunity_debt ?? 0,
				rotationsPlayed: fairness?.rotations_played ?? 0,
				setsPlayed: fairness?.sets_played ?? 0,
				leaveAfterMatch: participant.leave_after_match
			} satisfies Participant;
		}),
		activeMatch: (matchesResult.data?.[0] ?? null) as ActiveMatch | null,
		activeMatches: (matchesResult.data ?? []) as ActiveMatch[]
	};
}
