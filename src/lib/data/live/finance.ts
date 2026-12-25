import { supabase } from '$lib/supabase';
import {
	localDemoCommand,
	localDemoKokShares,
	readLocalDemo,
	updateLocalDemo
} from '$lib/features/demo/local-store';
import { command } from './rpc';
import { isDemoSessionId } from './types';
import { isDemoMatchId } from '$lib/features/demo/ids';

export async function recordMatchKok(matchId: string, count: number) {
	if (isDemoMatchId(matchId)) {
		localDemoCommand('record_match_kok', { p_match_id: matchId, p_count: count });
		return;
	}
	if (!Number.isSafeInteger(count) || count < 0) throw new Error('Masukkan jumlah kok yang valid.');
	const { error } = await supabase!.rpc('record_match_kok', {
		p_match_id: matchId,
		p_count: count
	});
	if (error) throw error;
}

export async function getSessionKokMatches(sessionId: string) {
	if (isDemoSessionId(sessionId)) {
		const state = readLocalDemo();
		return state.activeMatches.concat(state.completed).map((match) => {
			const lineup = (team: 'A' | 'B') =>
				[
					...new Set(
						match.sets.flatMap((set) =>
							set.players.filter((player) => player.team === team).map((player) => player.name)
						)
					)
				].sort((a, b) => a.localeCompare(b));
			return {
				match_id: match.id,
				sequence_number: match.sequence_number,
				kok_count: state.kokByMatch[match.id] ?? null,
				team_a: lineup('A'),
				team_b: lineup('B')
			};
		});
	}
	const matchesResult = await supabase!.rpc('session_kok_matches', { p_session_id: sessionId });
	if (matchesResult.error) throw matchesResult.error;
	// Team names enrich the kok list, but must not block kok counts or session close
	// when the optional lineup RPC is unavailable on a not-yet-migrated database.
	const lineupsResult = await supabase!.rpc('session_kok_match_lineups', {
		p_session_id: sessionId
	});
	const lineups = new Map(
		(
			(lineupsResult.error ? [] : (lineupsResult.data ?? [])) as {
				match_id: string;
				team_a: string[];
				team_b: string[];
			}[]
		).map((lineup) => [lineup.match_id, lineup])
	);
	return (
		(matchesResult.data ?? []) as {
			match_id: string;
			sequence_number: number;
			kok_count: number | null;
		}[]
	).map((match) => ({
		...match,
		team_a: lineups.get(match.match_id)?.team_a ?? [],
		team_b: lineups.get(match.match_id)?.team_b ?? []
	}));
}

export async function getSessionKokShares(sessionId: string, price: number) {
	if (isDemoSessionId(sessionId)) {
		const state = readLocalDemo();
		const shares = new Map(
			localDemoKokShares(price).map((share) => [share.player_id, share.kok_amount])
		);
		return state.participants
			.filter((player) => state.attendeeIds.includes(player.id))
			.map((player) => ({ player_id: player.id, kok_amount: shares.get(player.id) ?? 0 }));
	}
	const { data, error } = await supabase!.rpc('session_kok_shares', {
		p_session_id: sessionId,
		p_price: price
	});
	if (error) throw error;
	return (data ?? []) as { player_id: string; kok_amount: number }[];
}

export async function confirmSessionCharges(
	sessionId: string,
	base: number,
	kokPrice: number,
	courtRent: number,
	adjustments: Record<string, { amount: number; reason: string }>
) {
	if (isDemoSessionId(sessionId))
		return updateLocalDemo((state) => {
			state.pricing = { base, kokPrice, courtRent };
			state.adjustments = adjustments;
			return base;
		});
	const { data, error } = await supabase!.rpc('confirm_session_charges', {
		p_session_id: sessionId,
		p_base: base,
		p_kok_price: kokPrice,
		p_court_rent: courtRent,
		p_adjustments: adjustments
	});
	if (error) throw error;
	return Number(data);
}

/** Legacy fee path: still used by the session-close screen's fee suggestion. */
export async function suggestSessionFee(sessionId: string) {
	if (isDemoSessionId(sessionId)) return 15000;
	const result = await command('suggest_session_fee', {
		p_session_id: sessionId,
		p_lease_id: null
	});
	return result === null ? null : Number(result);
}

export function confirmSessionFee(sessionId: string, fee: number) {
	if (isDemoSessionId(sessionId))
		return Promise.resolve(
			updateLocalDemo((state) => {
				state.pricing = {
					base: fee,
					kokPrice: state.pricing?.kokPrice ?? 0,
					courtRent: state.pricing?.courtRent ?? 0
				};
				return fee;
			})
		);
	return command('confirm_session_fee', {
		p_session_id: sessionId,
		p_lease_id: null,
		p_fee: fee
	}) as Promise<number>;
}
