import { readOrUndefined } from '$lib/server/safe-read';
import type { PageServerLoad } from './$types';
import { loadPublicClub, loadPublicHistory } from '$lib/server/public-data';

export const load: PageServerLoad = async (event) => {
	const [club, history] = await Promise.all([
		readOrUndefined(loadPublicClub(event, event.params.clubId)),
		readOrUndefined(loadPublicHistory(event, event.params.clubId))
	]);
	return {
		initialHistory: club !== undefined && history ? { club, history } : undefined,
		initialDataUpdatedAt: event.params.clubId === 'demo' ? 0 : Date.now()
	};
};
