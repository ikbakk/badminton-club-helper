import { readOrUndefined } from '$lib/server/safe-read';
import { createRequestSupabase } from '$lib/server/supabase';
import type { RosterPlayer } from '$lib/data/dashboard';
import type { PageServerLoad } from './$types';
import { loadPublicClub, loadPublicRoster } from '$lib/server/public-data';

export const load: PageServerLoad = async (event) => {
	const [publicClub, roster] = await Promise.all([
		readOrUndefined(loadPublicClub(event, event.params.clubId)),
		readOrUndefined(loadPublicRoster(event, event.params.clubId))
	]);
	const { clubAccess } = await event.parent();
	const supabase =
		clubAccess?.is_club_admin && event.params.clubId !== 'demo'
			? createRequestSupabase(event)
			: null;
	const adminRows = await supabase?.rpc('club_roster', { p_club_id: event.params.clubId });
	if (adminRows?.error) console.error('Server read failed:', adminRows.error.message);

	return {
		initialAdminRoster: (adminRows?.error ? undefined : adminRows?.data) as
			RosterPlayer[] | undefined,
		initialRoster: publicClub !== undefined && roster ? { publicClub, roster } : undefined,
		initialDataUpdatedAt: event.params.clubId === 'demo' ? 0 : Date.now()
	};
};
