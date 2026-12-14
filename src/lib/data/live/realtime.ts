import { supabase } from '$lib/supabase';
import { isDemoSessionId } from './types';

/** Realtime is an invalidation signal only; the server remains the authority. */
const liveTopic = (sessionId: string) => `live:${sessionId}`;

export function subscribeToLiveUpdates(sessionId: string, onUpdate: () => void) {
	if (isDemoSessionId(sessionId)) return () => {};
	const client = supabase;
	if (!client) return () => {};
	const channel = client
		.channel(liveTopic(sessionId))
		.on('broadcast', { event: 'state_changed' }, onUpdate)
		.subscribe();
	return () => void client.removeChannel(channel);
}

export function broadcastLiveUpdate(sessionId: string) {
	if (!supabase) return;
	const channel = supabase.channel(liveTopic(sessionId));
	void channel
		.send({ type: 'broadcast', event: 'state_changed', payload: {} })
		.catch(() => {})
		.finally(() => void supabase?.removeChannel(channel));
}
