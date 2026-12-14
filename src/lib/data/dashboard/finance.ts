import { supabase } from '$lib/supabase';
import {
	isDemoClub,
	localDemoKokShares,
	readLocalDemo,
	updateLocalDemo
} from '$lib/features/demo/local-store';
import { client } from './shared';

export type FinanceSession = {
	session_id: string;
	started_at: string;
	fee_per_person: number;
	attendance: number;
	paid_count: number;
	paid_amount: number;
};

export type FinanceSessionAttendee = {
	player_id: string;
	display_name: string;
	amount: number;
	paid_at: string | null;
	base_amount?: number | null;
	kok_amount?: number;
	adjustment_amount?: number;
	adjustment_reason?: string | null;
};

export async function getFinanceSessions(clubId: string) {
	if (isDemoClub(clubId)) {
		const state = readLocalDemo();
		return state.session && state.closedAt
			? ([
					{
						session_id: state.session.id,
						started_at: state.session.started_at,
						fee_per_person: state.pricing?.base ?? 0,
						attendance: state.attendeeIds.length,
						paid_count: state.paidIds.length,
						paid_amount: state.paidIds.length * (state.pricing?.base ?? 0)
					}
				] as FinanceSession[])
			: [];
	}
	if (!supabase) return [] as FinanceSession[];
	const { data, error } = await supabase.rpc('finance_sessions', { p_club_id: clubId });
	if (error) throw error;
	return (data ?? []) as FinanceSession[];
}

export async function getFinanceSessionAttendees(clubId: string, sessionId: string) {
	if (isDemoClub(clubId)) {
		const state = readLocalDemo();
		if (state.session?.id !== sessionId) return [] as FinanceSessionAttendee[];
		const kokShares = new Map(
			localDemoKokShares(state.pricing?.kokPrice ?? 0).map((share) => [
				share.player_id,
				share.kok_amount
			])
		);
		return state.participants
			.filter((person) => state.attendeeIds.includes(person.id))
			.map((person) => ({
				player_id: person.id,
				display_name: person.name,
				amount: (state.pricing?.base ?? 0) + (kokShares.get(person.id) ?? 0),
				base_amount: state.pricing?.base ?? 0,
				kok_amount: kokShares.get(person.id) ?? 0,
				adjustment_amount: 0,
				paid_at: state.paidIds.includes(person.id) ? new Date().toISOString() : null
			}));
	}
	if (!supabase) return [] as FinanceSessionAttendee[];
	const { data, error } = await supabase.rpc('finance_session_attendees', {
		p_club_id: clubId,
		p_session_id: sessionId
	});
	if (error) throw error;
	return (data ?? []) as FinanceSessionAttendee[];
}

export async function setSessionAttendeePaid(
	clubId: string,
	sessionId: string,
	playerId: string,
	paid: boolean
) {
	if (isDemoClub(clubId)) {
		updateLocalDemo((state) => {
			state.paidIds = paid
				? [...new Set([...state.paidIds, playerId])]
				: state.paidIds.filter((id) => id !== playerId);
		});
		return;
	}
	if (!supabase) throw new Error('Supabase is not configured.');
	const { error } = await supabase.rpc('set_session_attendee_paid', {
		p_club_id: clubId,
		p_session_id: sessionId,
		p_player_id: playerId,
		p_paid: paid
	});
	if (error) throw error;
}

export type FinancePlayerBalance = {
	player_id: string;
	display_name: string;
	obligations: number;
	paid: number;
	allocated: number;
	debt: number;
	credit: number;
};

export type FinancePayment = {
	payment_id: string;
	player_id: string;
	display_name: string;
	remaining: number;
};

export type FinanceObligation = {
	obligation_id: string;
	player_id: string;
	display_name: string;
	session_started_at: string;
	remaining: number;
};

export async function getFinancePlayerBalances(clubId: string) {
	if (isDemoClub(clubId)) return [] as FinancePlayerBalance[];
	const { data, error } = await client().rpc('finance_player_balances', { p_club_id: clubId });
	if (error) throw error;
	const rows = (data ?? []) as (Omit<
		FinancePlayerBalance,
		'obligations' | 'paid' | 'allocated' | 'debt' | 'credit'
	> & {
		obligations: string | number;
		paid: string | number;
		allocated: string | number;
		debt: string | number;
		credit: string | number;
	})[];
	return rows.map((row) => ({
		...row,
		obligations: Number(row.obligations),
		paid: Number(row.paid),
		allocated: Number(row.allocated),
		debt: Number(row.debt),
		credit: Number(row.credit)
	}));
}

export async function recordPayment(
	clubId: string,
	playerId: string,
	amount: number,
	method: 'CASH' | 'BANK' | 'SHOPEEPAY'
) {
	if (isDemoClub(clubId)) {
		updateLocalDemo((state) => {
			if (!state.paidIds.includes(playerId)) state.paidIds.push(playerId);
		});
		return;
	}
	const { error } = await client().rpc('record_payment', {
		p_club_id: clubId,
		p_player_id: playerId,
		p_amount: amount,
		p_method: method
	});
	if (error) throw error;
}

export async function recordExpense(
	clubId: string,
	category: 'COURT' | 'SHUTTLECOCK' | 'OTHER',
	amount: number,
	description: string
) {
	if (isDemoClub(clubId)) {
		updateLocalDemo((state) => state.kasExpenses.push({ amount, label: description || category }));
		return;
	}
	const { error } = await client().rpc('record_expense', {
		p_club_id: clubId,
		p_category: category,
		p_amount: amount,
		p_description: description || null,
		p_session_id: null
	});
	if (error) throw error;
}

export async function getFinanceUnallocatedPayments(clubId: string) {
	if (isDemoClub(clubId)) return [] as FinancePayment[];
	const { data, error } = await client().rpc('finance_unallocated_payments', { p_club_id: clubId });
	if (error) throw error;
	return (
		(data ?? []) as (Omit<FinancePayment, 'remaining'> & { remaining: string | number })[]
	).map((row) => ({ ...row, remaining: Number(row.remaining) }));
}

export async function getFinanceOpenObligations(clubId: string) {
	if (isDemoClub(clubId)) return [] as FinanceObligation[];
	const { data, error } = await client().rpc('finance_open_obligations', { p_club_id: clubId });
	if (error) throw error;
	return (
		(data ?? []) as (Omit<FinanceObligation, 'remaining'> & {
			remaining: string | number;
		})[]
	).map((row) => ({ ...row, remaining: Number(row.remaining) }));
}

export async function allocatePayment(
	clubId: string,
	paymentId: string,
	obligationId: string,
	amount: number
) {
	if (isDemoClub(clubId)) return;
	const { error } = await client().rpc('allocate_payment', {
		p_club_id: clubId,
		p_payment_id: paymentId,
		p_obligation_id: obligationId,
		p_amount: amount
	});
	if (error) throw error;
}
