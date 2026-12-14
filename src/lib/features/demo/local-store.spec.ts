import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sampleMatchDemoState } from './local-session';
import { localDemoCorrectSet, readLocalDemo, writeLocalDemo } from './local-store';

describe('demo correction command', () => {
	beforeEach(() => {
		const store = new Map<string, string>();
		vi.stubGlobal('localStorage', {
			getItem: (key: string) => store.get(key) ?? null,
			setItem: (key: string, value: string) => void store.set(key, value)
		});
		writeLocalDemo(sampleMatchDemoState());
	});
	afterEach(() => vi.unstubAllGlobals());

	it('corrects a set by id, re-rates the players and persists the result', () => {
		const before = readLocalDemo().participants[0].rating;
		const result = localDemoCorrectSet('demo-match-1-set-1', 18, 21);
		expect(result).toEqual({ affectedPlayers: 4, ratedSets: 1 });
		const after = readLocalDemo();
		expect(after.participants[0].rating).toBeLessThan(before);
		expect(after.activeMatches[0].sets[0].teamAScore).toBe(18);
	});

	it('fails clearly for an unknown set or a tied score and leaves ratings alone', () => {
		const before = readLocalDemo().participants.map((player) => player.rating);
		expect(() => localDemoCorrectSet('demo-match-9-set-1', 18, 21)).toThrow(
			'Koreksi skor tidak valid.'
		);
		expect(() => localDemoCorrectSet('demo-match-1-set-1', 20, 20)).toThrow(
			'Koreksi skor tidak valid.'
		);
		expect(readLocalDemo().participants.map((player) => player.rating)).toEqual(before);
	});
});
