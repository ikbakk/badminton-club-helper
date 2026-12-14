import type { ParticipantStatus } from '$lib/domain/types';
import { localDemoCommand } from '$lib/features/demo/local-store';
import { broadcastLiveUpdate } from './realtime';
import { command } from './rpc';
import { isDemoSessionId } from './types';
import { supabase } from '$lib/supabase';

export async function checkInPlayer(sessionId: string, playerId: string) {
	if (isDemoSessionId(sessionId))
		return localDemoCommand('check_in_player', { p_session_id: sessionId, p_player_id: playerId });
	if (!supabase) throw new Error('Supabase is not configured.');
	const { error } = await supabase.rpc('check_in_player', {
		p_session_id: sessionId,
		p_lease_id: null,
		p_player_id: playerId
	});
	if (error) throw error;
	broadcastLiveUpdate(sessionId);
}

export async function checkInPlayers(sessionId: string, playerIds: string[]) {
	if (isDemoSessionId(sessionId))
		return localDemoCommand('check_in_players', {
			p_session_id: sessionId,
			p_player_ids: playerIds
		});
	if (!supabase) throw new Error('Supabase is not configured.');
	if (!playerIds.length) return;
	const { error } = await supabase.rpc('check_in_players', {
		p_session_id: sessionId,
		p_player_ids: playerIds
	});
	if (error) throw error;
	broadcastLiveUpdate(sessionId);
}

export async function changeParticipantStatus(
	sessionId: string,
	participantId: string,
	status: ParticipantStatus
) {
	if (isDemoSessionId(sessionId))
		return localDemoCommand('change_participant_status', {
			p_session_id: sessionId,
			p_participant_id: participantId,
			p_status: status
		});
	if (!supabase) throw new Error('Supabase is not configured.');
	const { error } = await supabase.rpc('change_participant_status', {
		p_session_id: sessionId,
		p_lease_id: null,
		p_participant_id: participantId,
		p_status: status
	});
	if (error) throw error;
	broadcastLiveUpdate(sessionId);
}

export function addGuestAndCheckIn(sessionId: string, name: string) {
	if (isDemoSessionId(sessionId))
		return Promise.resolve(
			localDemoCommand('add_guest_and_check_in', { p_session_id: sessionId, p_name: name })
		);
	return command('add_guest_and_check_in', {
		p_session_id: sessionId,
		p_lease_id: null,
		p_name: name
	});
}

export function setLeaveAfterMatch(
	sessionId: string,
	participantId: string,
	leaveAfterMatch: boolean
) {
	if (isDemoSessionId(sessionId))
		return Promise.resolve(
			localDemoCommand('set_leave_after_match', {
				p_session_id: sessionId,
				p_participant_id: participantId,
				p_leave_after_match: leaveAfterMatch
			})
		);
	return command('set_leave_after_match', {
		p_session_id: sessionId,
		p_lease_id: null,
		p_participant_id: participantId,
		p_leave_after_match: leaveAfterMatch
	});
}
