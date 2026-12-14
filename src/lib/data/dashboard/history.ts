import { selectedClubId } from '$lib/club-context';
import { isDemoClub, readLocalDemo } from '$lib/features/demo/local-store';
import { cached, client } from './shared';

export type PublicSessionHistory = {
	id: string;
	started_at: string;
	closed_at: string | null;
	fee_per_person: number | null;
	attendance: number;
	count_kok?: boolean;
	kok_price?: number | null;
	court_rent?: number | null;
	match_mode?: 'ASSISTED' | 'MANUAL';
};

export type PublicSessionMatch = {
	id: string;
	sequence_number: number;
	status: 'PREPARED' | 'IN_PROGRESS' | 'COMPLETED' | 'ABANDONED';
	court_number?: number;
	team_a: string[];
	team_b: string[];
	set_one_a: number | null;
	set_one_b: number | null;
	set_two_a: number | null;
	set_two_b: number | null;
	sets?: {
		setNumber: number;
		teamAScore: number | null;
		teamBScore: number | null;
		players: { name: string; team: 'A' | 'B' }[] | null;
	}[];
};
export type PublicSessionAttendee = {
	player_id: string;
	display_name: string;
	membership_type: 'MEMBER' | 'GUEST';
	is_paid: boolean | null;
};
export type PublicSessionFinanceRecap = {
	fee_per_person: number | null;
	expected_fees: number;
	court_expenses: number;
	shuttlecock_expenses: number;
	other_expenses: number;
};

export async function getPublicSessionHistory(clubId = selectedClubId()) {
	if (isDemoClub(clubId)) {
		const state = readLocalDemo();
		return state.session && state.closedAt
			? ([
					{
						id: state.session.id,
						started_at: state.session.started_at,
						closed_at: state.closedAt,
						fee_per_person: state.pricing?.base ?? null,
						attendance: state.attendeeIds.length,
						count_kok: state.countKok,
						kok_price: state.pricing?.kokPrice ?? null,
						court_rent: state.pricing?.courtRent ?? null,
						match_mode: state.session.match_mode
					}
				] as PublicSessionHistory[])
			: [];
	}
	return cached(`history:${clubId}`, async () => {
		const { data, error } = await client()
			.from('public_session_history')
			.select(
				'id,started_at,closed_at,fee_per_person,attendance,count_kok,kok_price,court_rent,match_mode'
			)
			.eq('club_id', clubId)
			.order('started_at', { ascending: false });
		if (error) throw error;
		return (data ?? []) as PublicSessionHistory[];
	});
}

export async function getPublicSessionMatches(sessionId: string, clubId = selectedClubId()) {
	if (isDemoClub(clubId)) {
		const state = readLocalDemo();
		return [...state.completed, ...state.activeMatches]
			.filter((match) => match.session_id === sessionId)
			.map((match) => ({
				id: match.id,
				sequence_number: match.sequence_number,
				status: match.sets.some((set) => set.status === 'IN_PROGRESS')
					? ('IN_PROGRESS' as const)
					: ('COMPLETED' as const),
				court_number: match.court_number,
				team_a: match.sets[0]?.players.filter((p) => p.team === 'A').map((p) => p.name) ?? [],
				team_b: match.sets[0]?.players.filter((p) => p.team === 'B').map((p) => p.name) ?? [],
				set_one_a: match.sets.find((set) => set.setNumber === 1)?.teamAScore ?? null,
				set_one_b: match.sets.find((set) => set.setNumber === 1)?.teamBScore ?? null,
				set_two_a: match.sets.find((set) => set.setNumber === 2)?.teamAScore ?? null,
				set_two_b: match.sets.find((set) => set.setNumber === 2)?.teamBScore ?? null,
				sets: match.sets.map((set) => ({
					setNumber: set.setNumber,
					teamAScore: set.teamAScore,
					teamBScore: set.teamBScore,
					players: set.players.map(({ name, team }) => ({ name, team }))
				}))
			})) as PublicSessionMatch[];
	}
	if (!(await getPublicSessionHistory(clubId)).some((session) => session.id === sessionId))
		return [];
	return cached(`session-matches:${sessionId}`, async () => {
		const { data, error } = await client().rpc('public_session_matches', {
			p_session_id: sessionId
		});
		if (error) throw error;
		return (data ?? []) as PublicSessionMatch[];
	});
}

export async function getPublicSessionAttendance(sessionId: string, clubId = selectedClubId()) {
	if (isDemoClub(clubId)) {
		const state = readLocalDemo();
		return state.session?.id === sessionId
			? state.participants
					.filter((person) => state.attendeeIds.includes(person.id))
					.map((person) => ({
						player_id: person.id,
						display_name: person.name,
						membership_type: person.membership,
						is_paid: state.paidIds.includes(person.id)
					}))
			: [];
	}
	if (!(await getPublicSessionHistory(clubId)).some((session) => session.id === sessionId))
		return [];
	return cached(`session-attendance:${sessionId}`, async () => {
		const { data, error } = await client().rpc('public_session_attendance', {
			p_session_id: sessionId
		});
		if (error) throw error;
		return (data ?? []) as PublicSessionAttendee[];
	});
}

export async function getPublicSessionFinanceRecap(sessionId: string, clubId = selectedClubId()) {
	if (isDemoClub(clubId)) {
		const state = readLocalDemo();
		return state.session?.id === sessionId
			? {
					fee_per_person: state.pricing?.base ?? null,
					expected_fees: (state.pricing?.base ?? 0) * state.attendeeIds.length,
					court_expenses: state.pricing?.courtRent ?? 0,
					shuttlecock_expenses: 0,
					other_expenses: 0
				}
			: null;
	}
	if (!(await getPublicSessionHistory(clubId)).some((session) => session.id === sessionId))
		return null;
	return cached(`session-finance:${sessionId}`, async () => {
		const { data, error } = await client().rpc('public_session_finance_recap', {
			p_session_id: sessionId
		});
		if (error) throw error;
		const row = data?.[0] as PublicSessionFinanceRecap | undefined;
		return row
			? {
					...row,
					expected_fees: Number(row.expected_fees),
					court_expenses: Number(row.court_expenses),
					shuttlecock_expenses: Number(row.shuttlecock_expenses),
					other_expenses: Number(row.other_expenses)
				}
			: null;
	});
}
