import { selectedClubId } from '$lib/club-context';
import { getPublicClub, getPublicRoster } from './club';
import {
	getPublicSessionHistory,
	getPublicSessionMatches,
	getPublicSessionAttendance
} from './history';
import { getPublicFundActivity, getPublicFundSummary } from './fund';
import { getPublicPlayerProfile, getPublicPlayerRecentSessions } from './players';

export async function prefetchPublicSurface(route: string) {
	const clubId = selectedClubId();
	const club = await getPublicClub(clubId);
	if (route === '/players' && club) await getPublicRoster(club.id);
	if (route === '/history') await getPublicSessionHistory(clubId);
	if (route === '/fund')
		await Promise.all([
			getPublicFundSummary(clubId),
			getPublicFundActivity(clubId).catch(() => [])
		]);
}

export async function prefetchPublicPlayer(playerId: string) {
	await Promise.all([
		getPublicPlayerProfile(playerId).catch(() => null),
		getPublicPlayerRecentSessions(playerId).catch(() => [])
	]);
}

export async function prefetchPublicSession(sessionId: string) {
	await getPublicSessionMatches(sessionId).catch(() => []);
}
