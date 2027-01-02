import { readOrUndefined } from '$lib/server/safe-read';
import { createRequestSupabase } from '$lib/server/supabase';
import { isDemoClub, localDemoClub } from '$lib/features/demo/local-store';
import type { Club } from '$lib/data/dashboard';
import type { LayoutServerLoad } from './$types';
import { loadPublicClub } from '$lib/server/public-data';

export const load: LayoutServerLoad = async (event) => {
	event.setHeaders({ 'cache-control': 'private, no-store' });
	const clubId = event.params.clubId;
	const [initialPublicClub, clubAccess] = await Promise.all([
		readOrUndefined(loadPublicClub(event, clubId)),
		readOrUndefined(
			(async (): Promise<Club | null> => {
				if (isDemoClub(clubId)) return localDemoClub();
				const supabase = createRequestSupabase(event);
				if (!supabase) return null;
				const { data, error } = await supabase.auth.getClaims();
				if (error) {
					// A rejected sign-in means signed out. Anything else is a failed read.
					const status = error.status ?? 0;
					if (status < 400 || status >= 500 || status === 429) throw error;
					console.error('Sign-in rejected:', error.message);
					return null;
				}
				if (!data?.claims?.sub) return null;
				const clubs = await supabase.rpc('my_club');
				if (clubs.error) throw clubs.error;
				return (clubs.data as Club[] | null)?.find((club) => club.id === clubId) ?? null;
			})()
		)
	]);
	return { initialPublicClub, clubAccess, initialDataUpdatedAt: Date.now() };
};
