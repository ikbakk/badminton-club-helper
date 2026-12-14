import { describe, expect, it } from 'vitest';
import { applyRatingSet, RATING_VERSION } from '$lib/domain/rating';
import {
	checkInDemoPlayers,
	completeDemoSet,
	correctDemoSet,
	demoKokShares,
	DEMO_STORAGE_KEY,
	finishDemoTie,
	freshDemoState,
	sampleMatchDemoState,
	readDemoState,
	setDemoStatus,
	startDemoDecider,
	startDemoMatch,
	substituteDemoPlayer
} from './local-session';

describe('browser demo session', () => {
	it('starts with attendance before any match', () => {
		const state = freshDemoState();
		expect(state.session).toBeNull();
		expect(state.activeMatches).toHaveLength(0);
		expect(state.participants.every((player) => player.status === 'OUT')).toBe(true);
	});
	it('checks in a selected group as READY together without partial updates', () => {
		const state = freshDemoState();
		state.session = sampleMatchDemoState().session;
		expect(checkInDemoPlayers(state, ['demo-0', 'missing-player'])).toBe(false);
		expect(state.attendeeIds).toEqual([]);
		expect(checkInDemoPlayers(state, ['demo-0', 'demo-1'])).toBe(true);
		expect(state.attendeeIds).toEqual(['demo-0', 'demo-1']);
		expect(state.participants.slice(0, 2).every((player) => player.status === 'READY')).toBe(true);
		expect(
			state.participants.slice(0, 2).every((player) => player.readySince instanceof Date)
		).toBe(true);
		expect(checkInDemoPlayers(state, ['demo-1', 'demo-2'])).toBe(false);
		expect(state.participants[2].status).toBe('OUT');
	});
	it('restores saved state and READY timestamps without contacting a club', () => {
		const state = sampleMatchDemoState();
		const restored = readDemoState({
			getItem: (key) => (key === DEMO_STORAGE_KEY ? JSON.stringify(state) : null)
		});
		expect(restored.activeMatches[0].sets[1].status).toBe('IN_PROGRESS');
		expect(
			restored.participants.find((player) => player.id === 'demo-4')?.readySince
		).toBeInstanceOf(Date);
	});

	it('keeps a 1–1 match open for a deciding set and releases its players afterward', () => {
		const state = sampleMatchDemoState();
		expect(completeDemoSet(state, 'demo-match-1', 18, 21)).toBe(true);
		expect(state.activeMatches).toHaveLength(1);
		expect(startDemoDecider(state, 'demo-match-1')).toBe(true);
		expect(completeDemoSet(state, 'demo-match-1', 21, 19)).toBe(true);
		expect(state.activeMatches).toHaveLength(0);
		expect(state.completedMatches).toBe(1);
		expect(state.participants.filter((player) => player.status === 'READY')).toHaveLength(8);
	});

	it('uses one shared READY pool across courts and preserves set substitutions', () => {
		const state = sampleMatchDemoState();
		state.session!.court_count = 2;
		expect(startDemoMatch(state, ['demo-4', 'demo-5'], ['demo-6', 'demo-7'], 2)).toBe(true);
		expect(startDemoMatch(state, ['demo-4', 'demo-5'], ['demo-6', 'demo-7'], 3)).toBe(false);
		expect(completeDemoSet(state, 'demo-match-1', 21, 19)).toBe(true);
		expect(setDemoStatus(state, 'demo-8', 'READY')).toBe(true);
		expect(substituteDemoPlayer(state, 'demo-match-2', 'demo-4', 'demo-8', 'RESTING')).toBe(false);
		expect(completeDemoSet(state, 'demo-match-2', 21, 18)).toBe(true);
		expect(substituteDemoPlayer(state, 'demo-match-2', 'demo-4', 'demo-8', 'RESTING')).toBe(true);
		expect(state.activeMatches[0].sets[0].players[0].id).toBe('demo-4');
		expect(state.activeMatches[0].sets[1].players[0].id).toBe('demo-8');
	});

	it('allows correction and a tied match to be ended', () => {
		const state = sampleMatchDemoState();
		expect(correctDemoSet(state, 'demo-match-1', 1, 18, 21)).toBe(true);
		expect(completeDemoSet(state, 'demo-match-1', 21, 18)).toBe(true);
		expect(finishDemoTie(state, 'demo-match-1')).toBe(true);
		expect(state.completedMatches).toBe(1);
	});

	it('rates a completed set with the same domain model the server uses', () => {
		const state = sampleMatchDemoState();
		const before = Object.fromEntries(
			state.participants.map((player) => [
				player.id,
				{ rating: player.rating, sigma: player.uncertainty }
			])
		);
		const lineup = state.activeMatches[0].sets[0].players;
		const expected = applyRatingSet(
			RATING_VERSION,
			lineup.map((player) => ({
				id: player.id,
				rating: before[player.id].rating,
				sigma: before[player.id].sigma,
				games: 0
			})),
			{
				teamA: [lineup[0].id, lineup[1].id],
				teamB: [lineup[2].id, lineup[3].id],
				scoreA: 21,
				scoreB: 18
			}
		);
		expect(completeDemoSet(state, 'demo-match-1', 21, 18)).toBe(true);
		for (const next of expected.ratings) {
			const player = state.participants.find((item) => item.id === next.id)!;
			expect(player.rating).toBeCloseTo(next.rating, 10);
			expect(player.uncertainty).toBeCloseTo(next.sigma, 10);
		}
		expect(state.participants[0].rating).toBeGreaterThan(1200);
		expect(state.participants[2].rating).toBeLessThan(1200);
	});

	it('splits kok across completed set appearances only, with whole-rupiah totals', () => {
		const state = sampleMatchDemoState();
		state.kokByMatch['demo-match-1'] = 5;
		expect(demoKokShares(state, 3000)).toEqual([
			{ player_id: 'demo-0', kok_amount: 3750 },
			{ player_id: 'demo-1', kok_amount: 3750 },
			{ player_id: 'demo-2', kok_amount: 3750 },
			{ player_id: 'demo-3', kok_amount: 3750 }
		]);
	});

	it('charges no kok for a match whose count is not recorded', () => {
		const state = sampleMatchDemoState();
		expect(demoKokShares(state, 3000)).toEqual([]);
	});

	it('re-rates a corrected set exactly as if it had originally been scored that way', () => {
		const corrected = sampleMatchDemoState();
		expect(completeDemoSet(corrected, 'demo-match-1', 21, 18)).toBe(true);
		// 2–0 releases the match, so this corrects a set in a finished match.
		expect(corrected.activeMatches).toHaveLength(0);
		expect(correctDemoSet(corrected, 'demo-match-1', 2, 18, 21)).toBe(true);

		const original = sampleMatchDemoState();
		expect(completeDemoSet(original, 'demo-match-1', 18, 21)).toBe(true);

		for (const player of original.participants) {
			const next = corrected.participants.find((item) => item.id === player.id)!;
			expect(next.rating).toBeCloseTo(player.rating, 10);
			expect(next.uncertainty).toBeCloseTo(player.uncertainty, 10);
		}
		const set = corrected.completed[0].sets[1];
		expect([set.teamAScore, set.teamBScore]).toEqual([18, 21]);
	});

	it('replays from the original anchors, not from the already-updated ratings', () => {
		const state = sampleMatchDemoState();
		expect(correctDemoSet(state, 'demo-match-1', 1, 18, 21)).toBe(true);
		const lineup = state.activeMatches[0].sets[0].players;
		const expected = applyRatingSet(
			RATING_VERSION,
			lineup.map((player) => ({ id: player.id, rating: 1200, sigma: 280, games: 0 })),
			{
				teamA: [lineup[0].id, lineup[1].id],
				teamB: [lineup[2].id, lineup[3].id],
				scoreA: 18,
				scoreB: 21
			}
		);
		for (const next of expected.ratings) {
			const player = state.participants.find((item) => item.id === next.id)!;
			expect(player.rating).toBeCloseTo(next.rating, 10);
			expect(player.uncertainty).toBeCloseTo(next.sigma, 10);
		}
		expect(state.participants[0].rating).toBeLessThan(1200);
		expect(state.participants[2].rating).toBeGreaterThan(1200);
	});

	it('rejects ties, in-progress sets and sets that were never rated', () => {
		const state = sampleMatchDemoState();
		const ratings = state.participants.map((player) => player.rating);
		expect(correctDemoSet(state, 'demo-match-1', 1, 10, 10)).toBe(false);
		expect(correctDemoSet(state, 'demo-match-1', 2, 18, 21)).toBe(false);
		state.ratingLog = [];
		expect(correctDemoSet(state, 'demo-match-1', 1, 18, 21)).toBe(false);
		expect(state.participants.map((player) => player.rating)).toEqual(ratings);
	});
});
