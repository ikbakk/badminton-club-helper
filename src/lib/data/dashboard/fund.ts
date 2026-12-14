import { selectedClubId } from '$lib/club-context';
import { isDemoClub, readLocalDemo } from '$lib/features/demo/local-store';
import { cached, client } from './shared';

export type PublicFundSummary = { received: number; expenses: number; balance: number };

export type PublicFundActivity = {
	id: string;
	kind: 'INCOME' | 'EXPENSE';
	label: string;
	amount: number;
	occurred_at: string;
};

export async function getPublicFundSummary(clubId = selectedClubId()) {
	if (isDemoClub(clubId)) {
		const state = readLocalDemo();
		const received = (state.pricing?.base ?? 0) * state.paidIds.length;
		const expenses =
			(state.pricing?.courtRent ?? 0) +
			(state.pricing?.kokPrice ?? 0) * Object.values(state.kokByMatch).reduce((a, b) => a + b, 0) +
			state.kasExpenses.reduce((sum, expense) => sum + expense.amount, 0);
		return { received, expenses, balance: received - expenses };
	}
	return cached(`fund-summary:${clubId}`, async () => {
		const { data, error } = await client()
			.from('public_fund_summary')
			.select('received,expenses,balance')
			.eq('club_id', clubId)
			.single();
		if (error) throw error;
		return data as PublicFundSummary;
	});
}

export async function getPublicFundActivity(clubId = selectedClubId()) {
	if (isDemoClub(clubId)) {
		const state = readLocalDemo();
		return [
			...(state.pricing
				? [
						{
							id: `demo-fee-${state.session?.id}`,
							kind: 'INCOME' as const,
							label: 'Iuran sesi demo',
							amount: state.paidIds.length * state.pricing.base,
							occurred_at: state.closedAt ?? state.session?.started_at ?? new Date().toISOString()
						}
					]
				: []),
			...state.kasExpenses.map((expense, index) => ({
				id: `demo-expense-${index}`,
				kind: 'EXPENSE' as const,
				label: expense.label,
				amount: expense.amount,
				occurred_at: state.closedAt ?? new Date().toISOString()
			}))
		];
	}
	return cached(`fund-activity:${clubId}`, async () => {
		const { data, error } = await client().rpc('public_fund_activity', {
			p_club_id: clubId
		});
		if (error) throw error;
		return (data ?? []) as PublicFundActivity[];
	});
}
