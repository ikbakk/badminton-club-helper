import { supabase } from '$lib/supabase';
import { localDemoCommand } from '$lib/features/demo/local-store';
import type { RotationRecommendation } from '$lib/domain/rotation/types';
import { command } from './rpc';
import { isDemoSessionId } from './types';

/** Starts a match. Pairing audit is best-effort: the match still starts if it cannot be saved. */
export function startMatch(
	sessionId: string,
	teamA: string[],
	teamB: string[],
	recommendationId: string | null = null,
	pairingAudit?: { recommendedA: string[]; recommendedB: string[]; diagnostics: unknown },
	courtNumber = 1
) {
	return (async () => {
		if (isDemoSessionId(sessionId)) {
			const matchId = localDemoCommand('start_match', {
				p_session_id: sessionId,
				p_team_a: teamA,
				p_team_b: teamB,
				p_court_number: courtNumber
			}) as string;
			// Demo keeps no pairing audit; report "saved" only so the controller shows no failure notice.
			return { matchId, pairingAuditSaved: Boolean(pairingAudit) };
		}
		const matchId = await command('start_match', {
			p_session_id: sessionId,
			p_lease_id: null,
			p_team_a: teamA,
			p_team_b: teamB,
			p_rotation_recommendation_id: recommendationId,
			p_court_number: courtNumber
		});
		if (!pairingAudit) return { matchId, pairingAuditSaved: false };
		try {
			if (!supabase) throw new Error('Supabase is not configured.');
			const { error } = await supabase.rpc('save_pairing_recommendation', {
				p_match_id: matchId,
				p_recommended_team_a: pairingAudit.recommendedA,
				p_recommended_team_b: pairingAudit.recommendedB,
				p_diagnostics: pairingAudit.diagnostics
			});
			if (error) throw error;
			return { matchId, pairingAuditSaved: true };
		} catch {
			return { matchId, pairingAuditSaved: false };
		}
	})();
}

export function startDeciderSet(sessionId: string, matchId: string) {
	if (isDemoSessionId(sessionId))
		return Promise.resolve(
			localDemoCommand('start_decider_set', { p_session_id: sessionId, p_match_id: matchId })
		);
	return command('start_decider_set', {
		p_session_id: sessionId,
		p_match_id: matchId,
		p_lease_id: null
	});
}

export function finishTiedMatch(sessionId: string, matchId: string) {
	if (isDemoSessionId(sessionId))
		return Promise.resolve(
			localDemoCommand('finish_tied_match', { p_session_id: sessionId, p_match_id: matchId })
		);
	return command('finish_tied_match', {
		p_session_id: sessionId,
		p_match_id: matchId,
		p_lease_id: null
	});
}

export function abandonMatch(sessionId: string, matchId: string) {
	if (isDemoSessionId(sessionId))
		return Promise.resolve(
			localDemoCommand('abandon_match', { p_session_id: sessionId, p_match_id: matchId })
		);
	return command('abandon_match', {
		p_session_id: sessionId,
		p_lease_id: null,
		p_match_id: matchId
	});
}

export function substitutePlayer(
	sessionId: string,
	matchId: string,
	outgoingPlayerId: string,
	replacementPlayerId: string,
	outgoingStatus: 'RESTING' | 'OUT' | 'LEFT'
) {
	if (isDemoSessionId(sessionId))
		return Promise.resolve(
			localDemoCommand('substitute_player', {
				p_session_id: sessionId,
				p_match_id: matchId,
				p_outgoing_player_id: outgoingPlayerId,
				p_replacement_player_id: replacementPlayerId,
				p_outgoing_status: outgoingStatus
			})
		);
	return command('substitute_player', {
		p_session_id: sessionId,
		p_lease_id: null,
		p_match_id: matchId,
		p_outgoing_player_id: outgoingPlayerId,
		p_replacement_player_id: replacementPlayerId,
		p_outgoing_status: outgoingStatus
	});
}

/** Persists the advisory Algorithm 1 output so later actual lineups can be audited against it. */
export async function saveRotationRecommendation(
	sessionId: string,
	recommendation: RotationRecommendation
) {
	if (isDemoSessionId(sessionId)) return Promise.resolve(`demo-recommendation-${Date.now()}`);
	if (!supabase) throw new Error('Supabase is not configured.');
	const { data, error } = await supabase.rpc('save_rotation_recommendation', {
		p_session_id: sessionId,
		p_recommended_player_ids: recommendation.selectedPlayerIds,
		p_ranked_candidates: recommendation.rankedCandidates.map((candidate, index) => ({
			player_id: candidate.playerId,
			rank: index + 1,
			priority_score: Number.isFinite(candidate.priority) ? candidate.priority : null,
			recommended: recommendation.selectedPlayerIds.includes(candidate.playerId),
			diagnostics: {
				tier: candidate.tier,
				reasons: candidate.reasons,
				metrics: candidate.metrics
			}
		}))
	});
	if (error) throw error;
	return data as string;
}
