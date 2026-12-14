import { browserQueryClient } from '../query-client';
import { supabase } from '$lib/supabase';

export function cached<T>(key: string, loader: () => Promise<T>) {
	return browserQueryClient.fetchQuery({
		queryKey: ['public', key],
		queryFn: loader,
		retry: false
	});
}
export function invalidatePublicData() {
	void browserQueryClient.invalidateQueries({
		predicate: (query) => query.queryKey[0] === 'public' || query.queryKey[0] === 'public-surface'
	});
}
export type Club = { id: string; name: string; is_club_admin: boolean };
export type RosterPlayer = {
	id: string;
	display_name: string;
	membership_type: 'MEMBER' | 'GUEST';
	rating: number;
	uncertainty: number;
};
export const client = () => {
	if (!supabase) throw new Error('Supabase is not configured.');
	return supabase;
};
