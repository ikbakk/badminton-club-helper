import { supabase } from '$lib/supabase';
import { broadcastLiveUpdate } from './realtime';

/** Calls a trusted Postgres RPC, then nudges other clients to refresh. */
export async function command(name: string, args: Record<string, unknown>) {
	if (!supabase) throw new Error('Supabase is not configured.');
	const { data, error } = await supabase.rpc(name, args);
	if (error) throw error;
	const sessionId = args.p_session_id;
	if (typeof sessionId === 'string') broadcastLiveUpdate(sessionId);
	return data;
}
