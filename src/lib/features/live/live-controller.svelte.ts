import {
	abandonMatch,
	addGuestAndCheckIn,
	changeParticipantStatus,
	checkInPlayer,
	checkInPlayers,
	completeSet,
	closeSession,
	correctCompletedSet,
	finishTiedMatch as finishTiedMatchCommand,
	saveRotationRecommendation,
	startMatch,
	startDeciderSet,
	setLeaveAfterMatch,
	substitutePlayer,
	type ActiveMatch,
	type LiveSession,
	liveSessionQueryKey,
	emptyLiveSessionSnapshot,
	type LiveSessionSnapshot
} from '$lib/data/live';
import type { QueryClient } from '@tanstack/svelte-query';
import type { Participant, ParticipantStatus } from '$lib/domain/types';
import { recommendNextPlayers, STARVATION_POLICIES } from '$lib/domain/rotation';
import type { RotationRecommendation } from '$lib/domain/rotation/types';
import type { PairingOption } from '$lib/domain/rating';

type Notice = (message: string) => void;
type RunMutation = (
	action: () => Promise<unknown>,
	invalidateLive: boolean,
	waitForRefresh?: boolean
) => Promise<unknown>;

function errorMessage(error: unknown, fallback: string) {
	if (error instanceof Error) return error.message;
	if (error && typeof error === 'object' && 'message' in error) {
		const message = error.message;
		if (typeof message === 'string' && message) {
			const details = 'details' in error && typeof error.details === 'string' ? error.details : '';
			const hint = 'hint' in error && typeof error.hint === 'string' ? error.hint : '';
			return [message, details, hint].filter(Boolean).join(' — ');
		}
	}
	return fallback;
}

export class LiveController {
	adminAuthorized = $state(false);
	pending = $state('');
	private matchPending = $state<Record<string, string>>({});
	online = $state(true);

	constructor(
		private readonly notify: Notice,
		private readonly queryClient: QueryClient,
		private readonly runMutation: RunMutation = (action) => action(),
		private readonly queryKey: readonly string[] = liveSessionQueryKey
	) {}

	private get snapshot() {
		return (
			this.queryClient.getQueryData<LiveSessionSnapshot>(this.queryKey) ?? emptyLiveSessionSnapshot
		);
	}

	get session(): LiveSession | null {
		return this.snapshot.session;
	}

	set session(session: LiveSession | null) {
		this.queryClient.setQueryData<LiveSessionSnapshot>(this.queryKey, (current) => ({
			...(current ?? emptyLiveSessionSnapshot),
			session
		}));
	}

	get participants(): Participant[] {
		return this.snapshot.participants;
	}

	set participants(participants: Participant[]) {
		this.queryClient.setQueryData<LiveSessionSnapshot>(this.queryKey, (current) => ({
			...(current ?? emptyLiveSessionSnapshot),
			participants
		}));
	}

	get activeMatch(): ActiveMatch | null {
		return this.activeMatches[0] ?? this.snapshot.activeMatch;
	}

	set activeMatch(activeMatch: ActiveMatch | null) {
		this.queryClient.setQueryData<LiveSessionSnapshot>(this.queryKey, (current) => ({
			...(current ?? emptyLiveSessionSnapshot),
			activeMatch,
			activeMatches: activeMatch ? [activeMatch] : []
		}));
	}

	get activeMatches(): ActiveMatch[] {
		return (
			this.snapshot.activeMatches ?? (this.snapshot.activeMatch ? [this.snapshot.activeMatch] : [])
		);
	}

	set activeMatches(activeMatches: ActiveMatch[]) {
		this.queryClient.setQueryData<LiveSessionSnapshot>(this.queryKey, (current) => ({
			...(current ?? emptyLiveSessionSnapshot),
			activeMatches,
			activeMatch: activeMatches[0] ?? null
		}));
	}

	get availableCourtNumbers(): number[] {
		const courtCount = Math.max(1, this.session?.court_count ?? 1);
		const occupied = this.activeMatches.map((match) => match.court_number ?? 1);
		return Array.from({ length: courtCount }, (_, index) => index + 1).filter(
			(courtNumber) => !occupied.includes(courtNumber)
		);
	}

	get canManage() {
		return this.adminAuthorized;
	}

	setAdminAuthorized(authorized: boolean) {
		this.adminAuthorized = authorized;
	}

	setOnline(online: boolean) {
		this.online = online;
	}

	pendingForMatch(matchId: string | null | undefined) {
		return matchId ? (this.matchPending[matchId] ?? '') : '';
	}

	async refresh() {
		await this.queryClient.invalidateQueries({ queryKey: this.queryKey }, { cancelRefetch: false });
	}

	/** Shared runner: offline check, busy tracking via `begin`/`end`, error notice. */
	private async execute(
		begin: () => boolean,
		end: () => void,
		action: () => Promise<unknown>,
		waitForRefresh: boolean
	) {
		if (!begin()) return false;
		try {
			await this.runMutation(action, true, waitForRefresh);
			return true;
		} catch (error) {
			this.notify(errorMessage(error, 'Perubahan belum tersimpan. Coba lagi.'));
			return false;
		} finally {
			end();
		}
	}

	private offlineBlocked() {
		if (this.online) return false;
		this.notify('Koneksi terputus. Menampilkan kondisi sesi terakhir yang tersimpan.');
		return true;
	}

	private runCommand(label: string, action: () => Promise<unknown>, waitForRefresh = true) {
		return this.execute(
			() => {
				if (this.pending || this.offlineBlocked()) return false;
				this.pending = label;
				return true;
			},
			() => {
				this.pending = '';
			},
			action,
			waitForRefresh
		);
	}

	private runMatchCommand(
		matchId: string,
		label: string,
		action: () => Promise<unknown>,
		waitForRefresh = true
	) {
		return this.execute(
			() => {
				if (this.matchPending[matchId] || this.offlineBlocked()) return false;
				this.matchPending = { ...this.matchPending, [matchId]: label };
				return true;
			},
			() => {
				const remaining = { ...this.matchPending };
				delete remaining[matchId];
				this.matchPending = remaining;
			},
			action,
			waitForRefresh
		);
	}

	/** The live session when the caller may write to it, else null. */
	private get writable(): LiveSession | null {
		return this.adminAuthorized ? this.session : null;
	}

	checkIn(playerId: string) {
		const session = this.writable;
		if (!session) return Promise.resolve(false);
		return this.runCommand('Mencatat pemain hadir…', () => checkInPlayer(session.id, playerId));
	}

	checkInMany(playerIds: string[]) {
		const session = this.writable;
		if (!session || !playerIds.length) return Promise.resolve(false);
		return this.runCommand(`Mencatat ${playerIds.length} pemain hadir…`, () =>
			checkInPlayers(session.id, playerIds)
		);
	}

	addGuest(name: string) {
		const session = this.writable;
		if (!session) return Promise.resolve(false);
		return this.runCommand('Menambahkan pemain tamu…', () => addGuestAndCheckIn(session.id, name));
	}

	setStatus(participantId: string, status: ParticipantStatus) {
		const session = this.writable;
		if (!session) return Promise.resolve(false);
		return this.runCommand('Memperbarui status pemain…', () =>
			changeParticipantStatus(session.id, participantId, status)
		);
	}

	get nextRecommendation(): RotationRecommendation | null {
		if (!this.session || !this.adminAuthorized || !this.availableCourtNumbers.length) return null;
		const ready = this.participants.filter((participant) => participant.status === 'READY');
		if (ready.length < 4) return null;
		return recommendNextPlayers(
			ready.map((participant) => ({
				id: participant.id,
				name: participant.name,
				status: participant.status,
				readySinceMs: participant.readySince?.getTime() ?? null,
				eligibleOpportunities: participant.opportunities,
				missedOpportunities: participant.missedOpportunities,
				currentOpportunityDebt: participant.currentOpportunityDebt,
				setsPlayed: participant.setsPlayed,
				consecutiveRotations: participant.consecutiveMatches,
				rotationsPlayed: participant.rotationsPlayed
			})),
			Date.now(),
			undefined,
			STARVATION_POLICIES.DEBT_4_OR_WAIT_45
		);
	}
	async prepareNextMatch(): Promise<{ id: string; recommendation: RotationRecommendation } | null> {
		if (this.pending || !this.online) return null;
		const recommendation = this.nextRecommendation;
		if (!recommendation) return null;
		this.pending = 'Menyiapkan rekomendasi…';
		try {
			const id = (await this.runMutation(
				() => saveRotationRecommendation(this.session!.id, recommendation),
				false
			)) as string;
			return { id, recommendation };
		} catch (error) {
			this.notify(
				errorMessage(error, 'Rekomendasi belum tersedia. Kamu tetap bisa memilih manual.')
			);
			return null;
		} finally {
			this.pending = '';
		}
	}

	startMatch(
		teamA: string[],
		teamB: string[],
		recommendationId: string | null = null,
		pairingAudit?: { recommended: PairingOption; options: PairingOption[] },
		courtNumber = 1
	) {
		const session = this.writable;
		if (!session) return Promise.resolve(false);
		return this.runCommand('Memulai match…', async () => {
			const result = await startMatch(
				session.id,
				teamA,
				teamB,
				recommendationId,
				pairingAudit
					? {
							recommendedA: pairingAudit.recommended.teams[0],
							recommendedB: pairingAudit.recommended.teams[1],
							diagnostics: {
								selected_algorithm: 'trueskill-style-bounded-margin-v1',
								recommended_gap: pairingAudit.recommended.predictedGap,
								recommended_strengths: pairingAudit.recommended.teamStrengths,
								pairings: pairingAudit.options.map((option) => ({
									teams: option.teams,
									strengths: option.teamStrengths,
									gap: option.predictedGap,
									teamA_win_probability: option.teamAWinProbability
								}))
							}
						}
					: undefined,
				courtNumber
			);
			if (pairingAudit && !result.pairingAuditSaved)
				this.notify('Rekomendasi tidak tersimpan. Tim tetap dipilih dan match tetap berjalan.');
			return result;
		});
	}

	startSetThree(matchId: string) {
		const session = this.writable;
		if (!session) return Promise.resolve(false);
		return this.runMatchCommand(matchId, 'Menyiapkan Set 3…', () =>
			startDeciderSet(session.id, matchId)
		);
	}

	finishTiedMatch(matchId: string) {
		const session = this.writable;
		if (!session) return Promise.resolve(false);
		return this.runMatchCommand(matchId, 'Mengakhiri match 1–1…', () =>
			finishTiedMatchCommand(session.id, matchId)
		);
	}

	completeSet(matchId: string, teamA: number, teamB: number) {
		const session = this.writable;
		if (!session) return Promise.resolve(false);
		const set = this.activeMatches
			.find((match) => match.id === matchId)
			?.sets.find((candidate) => candidate.status === 'IN_PROGRESS');
		if (!set) return Promise.resolve(false);
		return this.runMatchCommand(
			matchId,
			'Menyimpan skor…',
			() => completeSet(session.id, session.club_id, set.id, teamA, teamB),
			false
		);
	}

	correctSet(matchId: string, setNumber: 1 | 2 | 3, teamA: number, teamB: number) {
		const session = this.writable;
		if (!session) return Promise.resolve(false);
		const set = this.activeMatches
			.find((match) => match.id === matchId)
			?.sets.find((candidate) => candidate.setNumber === setNumber);
		if (!set) return Promise.resolve(false);
		return this.runMatchCommand(matchId, 'Memperbaiki skor…', () =>
			correctCompletedSet(session.club_id, set.id, teamA, teamB)
		);
	}

	substitute(
		matchId: string,
		outgoingPlayerId: string,
		replacementPlayerId: string,
		outgoingStatus: 'RESTING' | 'OUT' | 'LEFT'
	) {
		const session = this.writable;
		if (!session) return Promise.resolve(false);
		return this.runMatchCommand(matchId, 'Memperbarui susunan set…', () =>
			substitutePlayer(session.id, matchId, outgoingPlayerId, replacementPlayerId, outgoingStatus)
		);
	}

	abandon(matchId: string) {
		const session = this.writable;
		if (!session) return Promise.resolve(false);
		return this.runMatchCommand(matchId, 'Membatalkan match…', () =>
			abandonMatch(session.id, matchId)
		);
	}

	setLeaveAfterMatch(participantId: string, leaveAfterMatch: boolean) {
		const session = this.writable;
		if (!session) return Promise.resolve(false);
		return this.runCommand('Menyimpan status pulang…', () =>
			setLeaveAfterMatch(session.id, participantId, leaveAfterMatch)
		);
	}

	async close() {
		if (!this.session || !this.adminAuthorized || this.pending) return false;
		if (!this.online) {
			this.notify('Koneksi terputus. Sesi belum bisa ditutup.');
			return false;
		}
		this.pending = 'Menutup sesi…';
		try {
			await this.runMutation(() => closeSession(this.session!.id), true);
			return true;
		} catch (error) {
			this.notify(errorMessage(error, 'Sesi tidak dapat ditutup.'));
			return false;
		} finally {
			this.pending = '';
		}
	}
}
