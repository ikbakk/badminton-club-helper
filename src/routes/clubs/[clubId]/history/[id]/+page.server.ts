import { isDemoClub } from '$lib/features/demo/ids';
import type { PageServerLoad } from './$types';
import { loadPublicSessionDetail } from '$lib/server/public-data';

export const load: PageServerLoad = async (event) => {
	return {
		initialDetail: await loadPublicSessionDetail(event, event.params.clubId, event.params.id),
		initialDataUpdatedAt: isDemoClub(event.params.clubId) ? 0 : Date.now()
	};
};
