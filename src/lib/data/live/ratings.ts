import { supabase } from '$lib/supabase';
import { localDemoCompleteSet, localDemoCorrectSet } from '$lib/features/demo/local-store';
import { broadcastLiveUpdate } from './realtime';
import { isDemoSessionId } from './types';
import { isDemoSetId } from '$lib/features/demo/ids';

/** Rating writes go through server routes that verify the Club Admin token. */
async function trustedRatingCommand(path: string, payload: Record<string, unknown>) {
	if (!supabase) throw new Error('Supabase is not configured.');
	const { data } = await supabase.auth.getSession();
	const token = data.session?.access_token;
	if (!token) throw new Error('Sign in with a Club Admin account.');
	const response = await fetch(path, {
		method: 'POST',
		headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
		body: JSON.stringify(payload)
	});
	const result = (await response.json()) as { message?: string; result?: unknown };
	if (!response.ok) throw new Error(result.message ?? 'Rating command failed.');
	return result;
}

export async function completeSet(
	sessionId: string,
	clubId: string,
	setId: string,
	teamAScore: number,
	teamBScore: number
) {
	if (isDemoSessionId(sessionId))
		return Promise.resolve(localDemoCompleteSet(setId, teamAScore, teamBScore));
	const result = await trustedRatingCommand('/api/live/complete-set', {
		sessionId,
		clubId,
		setId,
		teamAScore,
		teamBScore
	});
	broadcastLiveUpdate(sessionId);
	return result.result;
}

export async function correctCompletedSet(
	clubId: string,
	setId: string,
	teamAScore: number,
	teamBScore: number
) {
	if (isDemoSetId(setId))
		return Promise.resolve(localDemoCorrectSet(setId, teamAScore, teamBScore));
	return trustedRatingCommand('/api/live/correct-set', {
		clubId,
		setId,
		teamAScore,
		teamBScore
	});
}
