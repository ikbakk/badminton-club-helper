<script lang="ts">
	import { liveOptions } from '$lib/data/navigation-queries';
	import { browser } from '$app/environment';
	import { onDestroy, untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { selectedClubId } from '$lib/club-context';
	import { createMutation, createQuery, useQueryClient } from '@tanstack/svelte-query';
	import LiveSessionPanel from '$lib/components/live/LiveSessionPanel.svelte';
	import AppButton from '$lib/components/ui/AppButton.svelte';
	import CheckInSheet from '$lib/components/live/CheckInSheet.svelte';
	import AppShell from '$lib/components/ui/AppShell.svelte';
	import AdminLoginDialog from '$lib/components/live/AdminLoginDialog.svelte';
	import LiveLoadingState from '$lib/components/live/LiveLoadingState.svelte';
	import KokMatchesPanel from '$lib/components/live/KokMatchesPanel.svelte';
	import UnconfirmedRecaps from '$lib/components/live/UnconfirmedRecaps.svelte';
	import RosterTab from '$lib/components/live/RosterTab.svelte';
	import HistoryTab from '$lib/components/live/HistoryTab.svelte';
	import FundTab from '$lib/components/live/FundTab.svelte';
	import PlayerStatusDialog from '$lib/components/live/PlayerStatusDialog.svelte';
	import EndSessionDialog from '$lib/components/live/EndSessionDialog.svelte';
	import KokCountDialog from '$lib/components/live/KokCountDialog.svelte';
	import { setCachedClub } from '$lib/auth-state.svelte';
	import {
		addPlayer,
		getPublicClub,
		getPublicFundSummary,
		getPublicRoster,
		getPublicSessionHistory,
		invalidatePublicData,
		startSession,
		type PublicFundSummary,
		type PublicSessionHistory
	} from '$lib/data/dashboard';
	import { AdminAccess } from '$lib/features/live/admin-access.svelte';
	import { LiveController } from '$lib/features/live/live-controller.svelte';
	import {
		emptyLiveSessionSnapshot,
		getSessionKokMatches,
		liveSessionQueryKey,
		recordMatchKok,
		subscribeToLiveUpdates,
		type LiveSessionSnapshot
	} from '$lib/data/live';
	import type { Participant, ParticipantStatus } from '$lib/domain/types';
	import { isDemoClub } from '$lib/features/demo/local-store';
	import { supabase } from '$lib/supabase';
	import { toast } from 'sve-ui';
	import type { PageProps } from './$types';

	type Tab = 'live' | 'players' | 'history' | 'fund';
	let { data }: PageProps = $props();
	const queryClient = useQueryClient();
	const clubId = selectedClubId();
	const scopedLiveQueryKey = [...liveSessionQueryKey, clubId];
	const liveQuery = createQuery(() => ({
		...liveOptions(clubId),
		initialData: data.initialLiveSnapshot,
		initialDataUpdatedAt: data.initialDataUpdatedAt,
		enabled: browser,
		staleTime: 15_000,
		refetchInterval: 15_000,
		refetchIntervalInBackground: false
	}));
	const liveCommandMutation = createMutation(
		() => ({
			mutationFn: ({
				action
			}: {
				action: () => Promise<unknown>;
				invalidateLive: boolean;
				waitForRefresh?: boolean;
			}) => action(),
			onSuccess: async (_result, variables) => {
				if (!variables.invalidateLive) return;
				if (variables.waitForRefresh === false) {
					void queryClient
						.invalidateQueries({ queryKey: scopedLiveQueryKey }, { cancelRefetch: false })
						.catch(() => undefined);
					invalidatePublicData();
					return;
				}
				await queryClient.invalidateQueries(
					{ queryKey: scopedLiveQueryKey },
					{ cancelRefetch: false }
				);
				invalidatePublicData();
			}
		}),
		() => queryClient
	);
	let liveSnapshot: LiveSessionSnapshot = $derived(liveQuery.data ?? emptyLiveSessionSnapshot);
	let tab = $state<Tab>('live');
	let publicClub = $state<{ id: string; name: string } | null>(
		untrack(() => data.initialPublicClub)
	);
	let publicRoster = $state<{ id: string; display_name: string }[]>(
		untrack(() => data.initialRoster)
	);
	let publicHistory = $state<PublicSessionHistory[]>(untrack(() => data.initialHistory));
	let fundSummary = $state<PublicFundSummary | null>(null);
	let online = $state(true);
	let playerName = $state('');
	let showCheckIn = $state(false);
	let showEndSession = $state(false);
	let kokMatchId = $state<string | null>(null);
	let kokCount = $state('');
	let savingKok = $state(false);
	let selectedParticipant = $state<Participant | null>(null);

	const live = new LiveController(
		(message) => toast.error(message),
		queryClient,
		(action, invalidateLive, waitForRefresh) =>
			liveCommandMutation.mutateAsync({ action, invalidateLive, waitForRefresh }),
		scopedLiveQueryKey
	);
	const access = new AdminAccess(clubId, live, notify, notifyError, {
		userEmail: untrack(() => data.userEmail),
		club: untrack(() => data.club),
		roster: untrack(() => data.roster),
		authAccessState: untrack(() => data.authAccessState)
	});

	let session = $derived(liveSnapshot.session);
	let participants = $derived(liveSnapshot.participants);
	let activeMatches = $derived(liveSnapshot.activeMatches);
	let activeMatch = $derived(activeMatches[0] ?? null);
	let pending = $derived(live.pending);
	let displayName = $derived(access.club?.name ?? publicClub?.name ?? 'Klub');
	let canManageLive = $derived(Boolean(access.userEmail && access.club?.is_club_admin));
	let checkedInIds = $derived(new Set(participants.map((participant) => participant.id)));
	let suggestedPlayers = $derived.by(() => {
		void liveSnapshot;
		const recommendation = live.nextRecommendation;
		return (
			recommendation?.selectedPlayerIds.map(
				(id) => participants.find((player) => player.id === id)?.name ?? id
			) ?? []
		);
	});
	let unconfirmedRecaps = $derived(
		publicHistory.filter((item) => item.closed_at && item.fee_per_person === null)
	);

	const kokMatchesQueryKey = ['live', 'session-kok-matches', clubId];
	const kokMatchesQuery = createQuery(() => ({
		queryKey: [...kokMatchesQueryKey, session?.id],
		queryFn: () => getSessionKokMatches(session!.id),
		enabled: browser && canManageLive && Boolean(session?.id && session?.count_kok),
		refetchInterval: 15_000
	}));
	let kokMatches = $derived(kokMatchesQuery.data ?? []);
	let kokCountsIncomplete = $derived(
		Boolean(
			session?.count_kok &&
			(kokMatchesQuery.isPending ||
				kokMatchesQuery.isError ||
				kokMatches.some((match) => match.kok_count === null))
		)
	);

	function notify(message: string) {
		toast(message);
	}

	function notifyError(error: unknown, fallback: string) {
		const message =
			error instanceof Error
				? error.message
				: error &&
					  typeof error === 'object' &&
					  'message' in error &&
					  typeof error.message === 'string'
					? error.message
					: fallback;
		toast.error(message);
	}

	$effect(() => {
		access.syncFrom(data);
	});

	function openKokMatch(matchId: string, count: number | null) {
		kokMatchId = matchId;
		kokCount = count === null ? '' : String(count);
	}

	async function refreshLive() {
		await live.refresh();
	}

	function syncConnection() {
		if (!browser) return;
		const wasOnline = online;
		online = navigator.onLine;
		live.setOnline(online);
		if (online && !wasOnline) {
			notify('Koneksi kembali. Memperbarui kondisi lapangan…');
		} else if (!online) {
			notify('Koneksi terputus. Menampilkan kondisi sesi terakhir yang tersimpan.');
		}
	}

	$effect(() => {
		const activeSession = session;
		if (!activeSession || !online) return;
		return subscribeToLiveUpdates(
			activeSession.id,
			() =>
				void queryClient.invalidateQueries(
					{ queryKey: scopedLiveQueryKey },
					{ cancelRefetch: false }
				)
		);
	});

	async function refreshPublic() {
		const club = await getPublicClub();
		if (!club) {
			publicClub = null;
			publicHistory = [];
			fundSummary = null;
			publicRoster = [];
			return;
		}
		const [history, fund] = await Promise.all([getPublicSessionHistory(), getPublicFundSummary()]);
		publicClub = club;
		publicHistory = history;
		fundSummary = fund;
		publicRoster = club ? await getPublicRoster(club.id) : [];
	}

	async function createPlayer() {
		if (!access.club || !playerName.trim()) return;
		try {
			await addPlayer(access.club.id, playerName);
			playerName = '';
			await access.refreshAccount(false);
		} catch (error) {
			notifyError(error, 'Pemain belum bisa ditambahkan. Coba lagi.');
		}
	}

	async function createSession(
		courtCount = 1,
		mode: 'ASSISTED' | 'MANUAL' = 'ASSISTED',
		countKok = true
	) {
		if (!access.club?.is_club_admin || !online || pending) return;
		const selectedClub = access.club.id;
		live.pending = 'Memulai sesi…';
		try {
			await liveCommandMutation.mutateAsync({
				action: () => startSession(selectedClub, courtCount, mode, countKok),
				invalidateLive: true
			});
			notify('Sesi dimulai.');
			showCheckIn = true;
		} catch (error) {
			notifyError(error, 'Sesi belum bisa dimulai. Coba lagi.');
		} finally {
			live.pending = '';
		}
	}

	async function setStatus(status: ParticipantStatus) {
		if (!selectedParticipant?.sessionParticipantId) return;
		if (await live.setStatus(selectedParticipant.sessionParticipantId, status))
			selectedParticipant = null;
	}

	async function saveSet(matchId: string, teamA: number, teamB: number) {
		const match = activeMatches.find((item) => item.id === matchId);
		const playing = match?.sets.find((item) => item.status === 'IN_PROGRESS');
		const first = match?.sets.find((item) => item.setNumber === 1);
		const finished =
			playing?.setNumber === 3 ||
			(playing?.setNumber === 2 &&
				first?.teamAScore !== null &&
				first!.teamAScore! > first!.teamBScore! === teamA > teamB);
		const saved = await live.completeSet(matchId, teamA, teamB);
		if (saved && finished && session?.count_kok) {
			await queryClient.invalidateQueries({ queryKey: kokMatchesQueryKey });
			openKokMatch(matchId, null);
		}
		return saved;
	}

	async function stopMatch(matchId: string) {
		if (!confirm('Batalkan match ini? Set yang sudah selesai tetap tersimpan di riwayat.'))
			return false;
		return live.abandon(matchId);
	}

	async function skipDecider(matchId: string) {
		const saved = await live.finishTiedMatch(matchId);
		if (saved && session?.count_kok) {
			await queryClient.invalidateQueries({ queryKey: kokMatchesQueryKey });
			openKokMatch(matchId, null);
		}
		return saved;
	}

	async function saveKok() {
		if (!kokMatchId || savingKok) return;
		savingKok = true;
		try {
			await recordMatchKok(kokMatchId, Number(kokCount));
			await queryClient.invalidateQueries({ queryKey: kokMatchesQueryKey });
			kokMatchId = null;
			notify('Jumlah kok tersimpan.');
		} catch (error) {
			notifyError(error, 'Jumlah kok belum tersimpan.');
		} finally {
			savingKok = false;
		}
	}

	async function endSession() {
		if (kokCountsIncomplete) {
			notify('Catat jumlah kok untuk setiap match di tab Live sebelum mengakhiri sesi.');
			return;
		}
		const closingSessionId = session?.id;
		if (await live.close()) {
			showEndSession = false;
			invalidatePublicData();
			if (closingSessionId)
				await goto(
					resolve('/clubs/[clubId]/session-close/[id]', {
						clubId: selectedClubId(),
						id: closingSessionId
					})
				);
		}
	}

	async function signOut() {
		try {
			const result = await supabase?.auth.signOut();
			if (result?.error) throw result.error;
			setCachedClub(null);
			queryClient.clear();
			invalidatePublicData();
			await goto(resolve('/start'));
		} catch (error) {
			notifyError(error, 'Belum berhasil keluar. Coba lagi.');
		}
	}

	onDestroy(() => access.dispose());

	if (browser && !isDemoClub(clubId)) {
		online = navigator.onLine;
		live.setOnline(navigator.onLine);
		access.start(() => {
			void refreshPublic().catch((error) =>
				notifyError(error, 'Data klub belum bisa dimuat. Coba lagi.')
			);
		});
	}
</script>

<svelte:window ononline={syncConnection} onoffline={syncConnection} />

<svelte:head
	><title>{displayName} — Courtside</title><meta
		name="theme-color"
		content="#163630"
	/></svelte:head
>

{#snippet headerActions()}
	{#if access.userEmail && !isDemoClub(clubId)}<AppButton
			class="w-full justify-center"
			variant="ghost"
			onclick={signOut}>Keluar</AppButton
		>{/if}
{/snippet}

<AppShell current="/live" clubName={displayName} {headerActions} initialClubAccess={access.club}>
	<AdminLoginDialog {access} {displayName} />

	{#if liveQuery.isPending && !liveQuery.data}
		<LiveLoadingState
			hasSession={Boolean(session)}
			hasActiveMatch={Boolean(activeMatch)}
			canManage={canManageLive}
		/>
	{:else if liveQuery.isError && !liveQuery.data}
		<section class="court-panel border border-[#d6ddd3] bg-[#fffaf0] px-5 py-5" role="alert">
			<h1 class="text-xl font-bold">Kondisi lapangan belum bisa dimuat.</h1>
			<p class="mt-2 text-sm leading-6 text-[#527169]">
				Koneksi belum berhasil membaca sesi. Muat ulang untuk mencoba lagi.
			</p>
			<AppButton class="mt-4" onclick={refreshLive}>Coba lagi</AppButton>
		</section>
	{:else if tab === 'live'}
		{#if liveQuery.isError && liveQuery.data}
			<section
				class="mb-4 flex items-center justify-between gap-3 border-y border-[#d6ddd3] py-3 text-sm"
				role="status"
			>
				<p class="text-[#527169]">Menampilkan kondisi terakhir. Pembaruan belum berhasil.</p>
				<AppButton variant="ghost" onclick={refreshLive}>Coba lagi</AppButton>
			</section>
		{/if}
		<p class="mb-3 text-xs font-bold text-[#527169]" role="status" aria-label="Status sinkronisasi">
			{#if !online}Offline · menampilkan data terakhir
			{:else if liveQuery.dataUpdatedAt}Sinkron terakhir {new Intl.DateTimeFormat('id-ID', {
					hour: '2-digit',
					minute: '2-digit',
					second: '2-digit'
				}).format(liveQuery.dataUpdatedAt)}{liveQuery.isFetching ? ' · memperbarui…' : ''}
			{/if}
		</p>
		<LiveSessionPanel
			{session}
			{participants}
			authChecking={access.authAccessState === 'checking'}
			{suggestedPlayers}
			{activeMatches}
			canManage={canManageLive}
			{online}
			{pending}
			pendingForMatch={(matchId) => live.pendingForMatch(matchId)}
			recentSessions={publicHistory}
			onadminlogin={() => (access.adminLoginOpen = true)}
			onstartsession={createSession}
			oncheckin={() => (showCheckIn = true)}
			onendsession={() => (showEndSession = true)}
			onselect={(participant) => (selectedParticipant = participant)}
			onstartmatch={(teamA, teamB, recommendationId, pairingAudit, courtNumber) =>
				live.startMatch(teamA, teamB, recommendationId, pairingAudit, courtNumber)}
			onpreparenext={() => live.prepareNextMatch()}
			oncompleteset={saveSet}
			oncorrectset={(matchId, setNumber, teamA, teamB) =>
				live.correctSet(matchId, setNumber, teamA, teamB)}
			onabandonmatch={stopMatch}
			onsubstitute={(matchId, outgoing, replacement, status) =>
				live.substitute(matchId, outgoing, replacement, status)}
			onstartdecider={(matchId) => live.startSetThree(matchId)}
			onskiptiedmatch={skipDecider}
		/>
		{#if canManageLive && session?.count_kok}
			<KokMatchesPanel
				matches={kokMatches}
				isError={kokMatchesQuery.isError}
				onRetry={() => void kokMatchesQuery.refetch()}
				onOpenKok={openKokMatch}
			/>
		{/if}
		{#if canManageLive && !session}
			<UnconfirmedRecaps items={unconfirmedRecaps} />
		{/if}
	{:else if tab === 'players'}
		<RosterTab {access} {publicRoster} bind:playerName onAddPlayer={createPlayer} />
	{:else if tab === 'history'}
		<HistoryTab {publicHistory} />
	{:else}
		<FundTab {fundSummary} />
	{/if}
</AppShell>

{#if showCheckIn}
	<CheckInSheet
		roster={access.roster}
		{checkedInIds}
		{pending}
		oncheckin={(playerIds: string[]) => live.checkInMany(playerIds)}
		onaddguest={async (name: string) => {
			await live.addGuest(name);
		}}
		onclose={() => (showCheckIn = false)}
	/>
{/if}

<PlayerStatusDialog
	participant={selectedParticipant}
	{pending}
	onSetStatus={setStatus}
	onLeaveAfterMatch={(leaveAfterMatch) =>
		void live.setLeaveAfterMatch(selectedParticipant!.sessionParticipantId!, leaveAfterMatch)}
	onClose={() => (selectedParticipant = null)}
/>

<EndSessionDialog
	open={showEndSession}
	participantCount={participants.length}
	hasActiveMatch={Boolean(activeMatch)}
	{kokCountsIncomplete}
	{pending}
	onConfirm={endSession}
	onClose={() => (showEndSession = false)}
/>

<KokCountDialog
	open={Boolean(kokMatchId)}
	bind:kokCount
	saving={savingKok}
	onSave={saveKok}
	onClose={() => (kokMatchId = null)}
/>
