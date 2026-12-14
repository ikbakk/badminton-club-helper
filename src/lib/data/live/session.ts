import { localDemoCloseSession, updateLocalDemo } from '$lib/features/demo/local-store';
import { command } from './rpc';
import { isDemoSessionId } from './types';

export function closeSession(sessionId: string) {
	if (isDemoSessionId(sessionId)) return Promise.resolve(localDemoCloseSession(sessionId));
	return command('close_session', { p_session_id: sessionId, p_lease_id: null }) as Promise<{
		attendance: number;
		sets: number;
		startedAt: string;
	}>;
}

export function reopenSession(sessionId: string) {
	if (isDemoSessionId(sessionId))
		return Promise.resolve(
			updateLocalDemo((state) => {
				state.hasEndedSession = false;
				return true;
			})
		);
	return command('reopen_session', { p_session_id: sessionId, p_lease_id: null });
}
