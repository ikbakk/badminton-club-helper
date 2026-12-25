import { isDemoClub } from '$lib/features/demo/ids';
import type { PageServerLoad } from './$types';
import { loadPublicSessionDetail } from '$lib/server/public-data';

export const load: PageServerLoad = async (event) => {
	const detail = await loadPublicSessionDetail(event, event.params.clubId, event.params.id);
	return {
		initialCloseInfo: {
			publicClub: detail.publicClub,
			session: detail.session,
			matchCount: detail.matches.length
		},
		initialDataUpdatedAt: isDemoClub(event.params.clubId) ? 0 : Date.now()
	};
};
