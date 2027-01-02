<script lang="ts">
	import { liveOptions } from '$lib/data/navigation-queries';
	import { browser } from '$app/environment';
	import { onDestroy, untrack } from 'svelte';
	import { goto, invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { selectedClubId } from '$lib/club-context';
	import { createMutation, createQuery, useQueryClient } from '@tanstack/svelte-query';
	import LiveSessionPanel from '$lib/components/live/LiveSessionPanel.svelte';
	import AppButton from '$lib/components/ui/AppButton.svelte';
	import CheckInSheet from '$lib/components/live/CheckInSheet.svelte';
	import LoadingSkeleton from '$lib/components/ui/LoadingSkeleton.svelte';
	import CourtDialog from '$lib/components/ui/CourtDialog.svelte';
	import QueryNotice from '$lib/components/ui/QueryNotice.svelte';
	import AppShell from '$lib/components/ui/AppShell.svelte';
	import {
		hasLegacyBrowserSession,
		migrateLegacyBrowserSession,
		signInWithPassword
	} from '$lib/auth';
	import { setCachedClub } from '$lib/auth-state.svelte';
	import {
		addPlayer,
		getClub,
		getPublicClub,
		getPublicFundSummary,
		getPublicRoster,
		getPublicSessionHistory,
		invalidatePublicData,
		getRoster,
		startSession,
		type Club,
		type PublicFundSummary,
		type PublicSessionHistory,
		type RosterPlayer
	} from '$lib/data/dashboard';
	import { LiveController } from '$lib/features/live/live-controller.svelte';
	import {
		emptyLiveSessionSnapshot,
		liveSessionQueryKey,
		subscribeToLiveUpdates,
		type LiveSessionSnapshot
	} from '$lib/data/live';
	import { getSessionKokMatches, recordMatchKok } from '$lib/data/live';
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
	let email = $state('');
	let password = $state('');
	let userEmail = $state<string | null>(untrack(() => data.userEmail ?? null));
	let club = $state<Club | null>(untrack(() => data.club ?? null));
	const initialUserEmail = untrack(() => data.userEmail ?? null);
	const initialAuthAccessState = untrack(() => data.authAccessState ?? 'idle');
	let publicClub = $state<{ id: string; name: string } | null>(
		untrack(() => data.initialPublicClub ?? null)
	);
	let publicRoster = $state<{ id: string; display_name: string }[]>(
		untrack(() => data.initialRoster ?? [])
	);
	let publicHistory = $state<PublicSessionHistory[]>(untrack(() => data.initialHistory ?? []));
	let historyKnown = $state(untrack(() => data.initialHistory !== undefined));
	let publicFailed = $state(false);
	let publicFetching = $state(false);
	let fundSummary = $state<PublicFundSummary | null>(null);
	let roster = $state<RosterPlayer[]>(untrack(() => data.roster ?? []));
	let live = new LiveController(
		(message) => toast.error(message),
		queryClient,
		(action, invalidateLive, waitForRefresh) =>
			liveCommandMutation.mutateAsync({ action, invalidateLive, waitForRefresh }),
		scopedLiveQueryKey
	);
	live.setAdminAuthorized(Boolean(untrack(() => data.club?.is_club_admin)));
	let session = $derived(liveSnapshot.session);
	let participants = $derived(liveSnapshot.participants);
	let activeMatches = $derived(liveSnapshot.activeMatches);
	let activeMatch = $derived(activeMatches[0] ?? null);
	let online = $state(true);
	let playerName = $state('');
	let adminLoginOpen = $state(false);
	let authAccessState = $state<'idle' | 'signing-in' | 'checking' | 'ready' | 'denied' | 'error'>(
		untrack(() => data.authAccessState ?? 'idle')
	);
	let manualAuthInProgress = false;
	let showCheckIn = $state(false);
	let showEndSession = $state(false);
	let kokMatchId = $state<string | null>(null);
	let kokCount = $state('');
	let savingKok = $state(false);
	let selectedParticipant = $state<Participant | null>(null);
	let pending = $derived(live.pending);

	function notify(message: string) {
		toast(message);
	}

	$effect(() => {
		const initial = data;
		// The server could not check access; keep what the browser has loaded.
		if (initial.authAccessState === undefined) return;
		userEmail = initial.userEmail ?? null;
		club = initial.club ?? null;
		roster = initial.roster ?? [];
		authAccessState = initial.authAccessState;
		live.setAdminAuthorized(Boolean(initial.club?.is_club_admin));
		if (browser) setCachedClub(initial.club ?? null);
	});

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

	let displayName = $derived(club?.name ?? publicClub?.name ?? 'Klub');
	let canManageLive = $derived(Boolean(userEmail && club?.is_club_admin));
	let checkedInIds = $derived(new Set(participants.map((participant) => participant.id)));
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
	function openKokMatch(matchId: string, count: number | null) {
		kokMatchId = matchId;
		kokCount = count === null ? '' : String(count);
	}
	const participantStatusLabel: Record<ParticipantStatus, string> = {
		READY: 'Siap',
		PLAYING: 'Sedang main',
		RESTING: 'Istirahat',
		AWAY: 'Sebentar pergi',
		OUT: 'Selesai main',
		LEFT: 'Sudah pulang'
	};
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

	async function refreshAccount(showAccessCheck = true) {
		if (showAccessCheck) authAccessState = 'checking';
		try {
			const access = await getClub(clubId);
			if (disposed) return undefined;
			club = access;
			setCachedClub(club);
			roster = club ? await getRoster(club.id) : [];
			live.setAdminAuthorized(Boolean(club?.is_club_admin));
			if (showAccessCheck) authAccessState = club?.is_club_admin ? 'ready' : 'denied';
			return club;
		} catch (error) {
			if (showAccessCheck) authAccessState = 'error';
			notifyError(error, 'Data klub belum bisa dimuat. Coba lagi.');
			return undefined;
		}
	}

	async function refreshPublic() {
		publicFetching = true;
		try {
			const club = await getPublicClub();
			publicClub = club;
			if (!club) {
				publicHistory = [];
				fundSummary = null;
				publicRoster = [];
			} else {
				// The fund summary is read on its own so its failure cannot drop the rest.
				void getPublicFundSummary()
					.then((fund) => (fundSummary = fund))
					.catch(() => (fundSummary = null));
				publicHistory = await getPublicSessionHistory();
			}
			historyKnown = true;
			if (club) publicRoster = await getPublicRoster(club.id);
			publicFailed = false;
		} catch (error) {
			publicFailed = true;
			notifyError(error, 'Data klub belum bisa dimuat. Coba lagi.');
		} finally {
			publicFetching = false;
		}
	}

	async function passwordLogin() {
		manualAuthInProgress = true;
		authAccessState = 'signing-in';
		try {
			await signInWithPassword(email, password);
			userEmail = email.trim();
			password = '';
			const access = await refreshAccount();
			if (access?.is_club_admin) {
				adminLoginOpen = false;
				notify('Berhasil masuk sebagai admin.');
			}
		} catch (error) {
			authAccessState = 'idle';
			notifyError(error, 'Tidak bisa masuk. Periksa email dan kata sandi, lalu coba lagi.');
		} finally {
			manualAuthInProgress = false;
		}
	}

	async function retryAdminAccess() {
		const access = await refreshAccount();
		if (access?.is_club_admin) {
			adminLoginOpen = false;
			notify('Berhasil masuk sebagai admin.');
		}
	}

	async function createPlayer() {
		if (!club || !playerName.trim()) return;
		try {
			await addPlayer(club.id, playerName);
			playerName = '';
			await refreshAccount(false);
		} catch (error) {
			notifyError(error, 'Pemain belum bisa ditambahkan. Coba lagi.');
		}
	}

	let suggestedPlayers = $derived.by(() => {
		void liveSnapshot;
		const recommendation = live.nextRecommendation;
		return (
			recommendation?.selectedPlayerIds.map(
				(id) => participants.find((player) => player.id === id)?.name ?? id
			) ?? []
		);
	});
	async function createSession(
		courtCount = 1,
		mode: 'ASSISTED' | 'MANUAL' = 'ASSISTED',
		countKok = true
	) {
		if (!club?.is_club_admin || !online || pending) return;
		const selectedClub = club.id;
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

	async function checkInPlayers(playerIds: string[]) {
		return live.checkInMany(playerIds);
	}

	async function addGuest(name: string) {
		await live.addGuest(name);
	}

	async function substitute(
		matchId: string,
		outgoingPlayerId: string,
		replacementPlayerId: string,
		outgoingStatus: 'RESTING' | 'OUT' | 'LEFT'
	) {
		return live.substitute(matchId, outgoingPlayerId, replacementPlayerId, outgoingStatus);
	}

	async function setStatus(status: ParticipantStatus) {
		if (!selectedParticipant?.sessionParticipantId) return;
		if (await live.setStatus(selectedParticipant.sessionParticipantId, status))
			selectedParticipant = null;
	}

	async function beginMatch(
		teamA: string[],
		teamB: string[],
		recommendationId: string | null,
		pairingAudit?: Parameters<typeof live.startMatch>[3],
		courtNumber = 1
	) {
		return live.startMatch(teamA, teamB, recommendationId, pairingAudit, courtNumber);
	}

	async function prepareNextMatch() {
		return live.prepareNextMatch();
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

	async function correctSet(matchId: string, setNumber: 1 | 2 | 3, teamA: number, teamB: number) {
		return live.correctSet(matchId, setNumber, teamA, teamB);
	}

	async function stopMatch(matchId: string) {
		if (!confirm('Batalkan match ini? Set yang sudah selesai tetap tersimpan di riwayat.'))
			return false;
		return live.abandon(matchId);
	}

	async function startDecider(matchId: string) {
		return live.startSetThree(matchId);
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

	let disposed = false;
	let stopAuth: (() => void) | undefined;
	onDestroy(() => {
		disposed = true;
		stopAuth?.();
	});

	if (browser && !isDemoClub(clubId)) {
		if (!initialUserEmail && hasLegacyBrowserSession()) authAccessState = 'checking';
		void (async () => {
			online = navigator.onLine;
			live.setOnline(online);
			void refreshPublic();
			if (!initialUserEmail && hasLegacyBrowserSession()) {
				manualAuthInProgress = true;
				try {
					if (await migrateLegacyBrowserSession()) await invalidateAll();
				} catch (error) {
					authAccessState = initialAuthAccessState;
					notifyError(error, 'Sesi lama belum bisa dipindahkan. Masuk kembali sebagai admin.');
				} finally {
					manualAuthInProgress = false;
				}
			}
			if (disposed) return;
			const subscription = supabase?.auth.onAuthStateChange((_event, authSession) => {
				if (disposed) return;
				const nextEmail = authSession?.user.email ?? null;
				if (nextEmail === userEmail) return;
				userEmail = nextEmail;
				if (userEmail) {
					if (!manualAuthInProgress) void refreshAccount();
				} else {
					authAccessState = 'idle';
					setCachedClub(null);
					club = null;
					roster = [];
					live.setAdminAuthorized(false);
				}
			});
			stopAuth = () => subscription?.data.subscription.unsubscribe();
		})();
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
	{#if userEmail && !isDemoClub(clubId)}<AppButton
			class="w-full justify-center"
			variant="ghost"
			onclick={signOut}>Keluar</AppButton
		>{/if}
{/snippet}

<AppShell current="/live" clubName={displayName} {headerActions} initialClubAccess={club}>
	{#if adminLoginOpen}
		<CourtDialog
			open={adminLoginOpen}
			title="Masuk sebagai admin"
			onOpenChange={(open) => (adminLoginOpen = open)}
			onOpenAutoFocus={(event) => event.preventDefault()}
		>
			{#if authAccessState === 'signing-in'}
				<div class="p-6 text-[#163630]" role="status" aria-live="polite" aria-busy="true">
					<h2 class="text-2xl font-bold tracking-[-0.04em]">Memeriksa akun</h2>
					<p class="mt-2 text-sm leading-6 text-[#527169]">
						Tunggu sebentar, kami sedang mengonfirmasi proses masuk.
					</p>
					<div class="mt-5 grid gap-3" aria-hidden="true">
						<LoadingSkeleton height="1.5rem" />
						<LoadingSkeleton height="2.75rem" />
					</div>
				</div>
			{:else if authAccessState === 'checking'}
				<div class="p-6 text-[#163630]" role="status" aria-live="polite" aria-busy="true">
					<h2 class="text-2xl font-bold tracking-[-0.04em]">Memeriksa akses klub</h2>
					<p class="mt-2 text-sm leading-6 text-[#527169]">
						Kamu sudah masuk. Kami sedang memeriksa akses admin ke {displayName}.
					</p>
					<div class="mt-5 grid gap-3" aria-hidden="true">
						<LoadingSkeleton height="1.5rem" />
						<LoadingSkeleton height="2.75rem" />
					</div>
				</div>
			{:else if authAccessState === 'denied'}
				<div class="p-6 text-[#163630]">
					<h2 class="text-2xl font-bold tracking-[-0.04em]">Kamu sudah masuk.</h2>
					<p class="mt-2 text-sm leading-6 text-[#527169]" role="status">
						Akun ini belum memiliki akses admin ke {displayName}. Buka daftar klub pada akunmu untuk
						melihat akses yang tersedia.
					</p>
					<div class="mt-5 flex flex-wrap gap-3">
						<a
							class="inline-flex min-h-11 items-center font-bold underline"
							href={resolve('/start')}>Lihat klub saya</a
						>
						<AppButton variant="secondary" onclick={() => (adminLoginOpen = false)}
							>Kembali ke Live</AppButton
						>
					</div>
				</div>
			{:else if authAccessState === 'error'}
				<div class="p-6 text-[#163630]" role="alert">
					<h2 class="text-2xl font-bold tracking-[-0.04em]">Akses klub belum bisa dimuat.</h2>
					<p class="mt-2 text-sm leading-6 text-[#527169]">
						Akunmu sudah masuk, tetapi pemeriksaan akses ke {displayName} belum berhasil.
					</p>
					<div class="mt-5 flex flex-wrap gap-3">
						<AppButton onclick={retryAdminAccess}>Coba lagi</AppButton>
						<AppButton variant="secondary" onclick={() => (adminLoginOpen = false)}
							>Kembali ke Live</AppButton
						>
					</div>
				</div>
			{:else}
				<form
					class="p-6 text-[#163630]"
					onsubmit={(event) => {
						event.preventDefault();
						void passwordLogin();
					}}
				>
					<h2 class="text-2xl font-bold tracking-[-0.04em]">Masuk sebagai admin</h2>
					<p class="mt-2 text-sm leading-6 text-[#527169]">
						Gunakan akun admin klub untuk mengelola sesi.
					</p>
					<label class="mt-5 block text-sm font-bold"
						>Email<input
							class="mt-2 min-h-11 w-full rounded-md border border-[#d6ddd3] bg-[#fffaf0] px-3 outline-none focus:border-[#38675b] focus:ring-4 focus:ring-[#dceadf]"
							type="email"
							bind:value={email}
							autocomplete="email"
							placeholder="nama@email.com"
						/></label
					><label class="mt-4 block text-sm font-bold"
						>Kata sandi<input
							class="mt-2 min-h-11 w-full rounded-md border border-[#d6ddd3] bg-[#fffaf0] px-3 outline-none focus:border-[#38675b] focus:ring-4 focus:ring-[#dceadf]"
							type="password"
							bind:value={password}
							autocomplete="current-password"
						/></label
					>
					<div class="mt-6">
						<AppButton class="w-full justify-center" type="submit" disabled={!email || !password}
							>Masuk</AppButton
						>
					</div>
				</form>
			{/if}
		</CourtDialog>
	{/if}

	{#if liveQuery.isPending && !liveQuery.data}
		{#if session}
			<section
				class="overflow-hidden border border-[#163630] bg-[#163630] text-[#fffaf0] shadow-[0_12px_28px_rgba(22,54,48,0.17)] sm:p-1"
			>
				<div
					class="flex items-center justify-between border-b border-[#85a097]/55 px-5 py-3 text-[11px] font-bold tracking-[0.14em]"
				>
					<span class="text-[#d4e1db]">MALAM INI · MULAI</span>
					<span class="inline-flex items-center gap-2 text-[#f5bb61]">
						<span class="size-2 rounded-full bg-[#f5bb61]"></span>{canManageLive
							? 'ADMIN AKTIF'
							: 'BERLANGSUNG'}
					</span>
				</div>
				<div
					class="relative overflow-hidden px-5 pt-7 pb-5 sm:px-6"
					role="status"
					aria-busy="true"
					aria-label="Memuat kondisi lapangan"
				>
					<div
						aria-hidden="true"
						class="pointer-events-none absolute inset-x-[12%] top-4 bottom-0 border-x border-t border-[#85a097]/25"
					></div>
					<div class="relative">
						<p class="text-xs font-bold tracking-[0.16em] text-[#a7c5b9]">LAPANGAN</p>
						<div class={`mt-2 ${activeMatch ? 'max-w-sm' : 'max-w-lg'}`}>
							<LoadingSkeleton height="2.25rem" />
						</div>
						<div class="mt-6 border-y border-[#85a097]/45 py-4">
							<div class="max-w-md"><LoadingSkeleton height="1.5rem" /></div>
						</div>
						<div class="mt-5 flex flex-col items-start gap-2">
							<AppButton disabled
								>{canManageLive ? 'Check in pemain' : 'Masuk sebagai admin'}</AppButton
							>
						</div>
					</div>
				</div>
			</section>
		{:else}
			<section
				class="court-panel border border-[#d6ddd3] bg-[#fffaf0] px-6 py-8 shadow-[0_12px_28px_rgba(22,54,48,0.09)]"
				role="status"
				aria-busy="true"
				aria-label="Memeriksa sesi aktif"
			>
				<p class="text-xs font-bold tracking-[0.14em] text-[#38675b]">KLUB / LIVE</p>
				<div class="mt-3 max-w-lg"><LoadingSkeleton height="2.25rem" /></div>
				<div class="mt-3 max-w-sm"><LoadingSkeleton height="1.5rem" /></div>
			</section>
		{/if}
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
		<QueryNotice
			failed={publicFailed}
			hasData={historyKnown}
			retry={refreshPublic}
			fetching={publicFetching}
		/>
		<LiveSessionPanel
			{session}
			{participants}
			authChecking={authAccessState === 'checking'}
			{suggestedPlayers}
			{activeMatches}
			canManage={canManageLive}
			{online}
			{pending}
			pendingForMatch={(matchId) => live.pendingForMatch(matchId)}
			recentSessions={publicHistory}
			historyUnavailable={publicFailed && !historyKnown}
			onadminlogin={() => (adminLoginOpen = true)}
			onstartsession={createSession}
			oncheckin={() => (showCheckIn = true)}
			onendsession={() => (showEndSession = true)}
			onselect={(participant) => (selectedParticipant = participant)}
			onstartmatch={beginMatch}
			onpreparenext={prepareNextMatch}
			oncompleteset={saveSet}
			oncorrectset={correctSet}
			onabandonmatch={stopMatch}
			onsubstitute={substitute}
			onstartdecider={startDecider}
			onskiptiedmatch={skipDecider}
		/>
		{#if canManageLive && session?.count_kok}
			<section class="court-panel mt-5" aria-label="Kok per match">
				<div class="border-b border-[#b9c5bb] px-4 py-3">
					<h2 class="text-lg font-bold">Kok per match</h2>
					<p class="mt-1 text-sm text-[#527169]">
						Catat jumlah kok setelah match selesai. Nol berarti tidak memakai kok baru.
					</p>
				</div>
				{#if kokMatchesQuery.isError}
					<div class="p-4">
						<p class="text-sm" role="alert">Daftar match belum bisa dimuat.</p>
						<AppButton variant="secondary" onclick={() => void kokMatchesQuery.refetch()}
							>Coba lagi</AppButton
						>
					</div>
				{:else if kokMatches.length}
					<div
						class="grid grid-cols-[7rem_minmax(0,1fr)] gap-3 border-b border-[#d6ddd3] bg-[#e5ece5] px-4 py-2 text-xs font-black text-[#38675b] sm:grid-cols-[10rem_minmax(0,1fr)]"
					>
						<span>Jumlah kok</span><span>Info tim</span>
					</div>
					<ul class="divide-y divide-[#d6ddd5]">
						{#each kokMatches as match (match.match_id)}
							<li
								class="grid grid-cols-[7rem_minmax(0,1fr)] items-center gap-3 px-4 py-3 sm:grid-cols-[10rem_minmax(0,1fr)]"
							>
								<div class="grid justify-items-start gap-1.5">
									<b class="text-xs text-[#527169]">Match {match.sequence_number}</b>
									<strong class="text-sm text-[#163630]"
										>{match.kok_count === null ? 'Belum dicatat' : `${match.kok_count} kok`}</strong
									>
									<AppButton
										variant="secondary"
										onclick={() => openKokMatch(match.match_id, match.kok_count)}
										>{match.kok_count === null ? 'Catat kok' : 'Ubah jumlah kok'}</AppButton
									>
								</div>
								<div
									class="grid min-w-0 gap-1.5"
									aria-label={`Info tim match ${match.sequence_number}`}
								>
									<div
										class="grid grid-cols-[2.75rem_minmax(0,1fr)] items-start gap-2 rounded-[var(--court-control-radius)] border-l-4 border-[#38675b] bg-[#e5ece5] px-2 py-1.5 text-xs"
									>
										<b class="text-[#38675b]">Tim A</b>
										<div class="flex min-w-0 flex-wrap gap-x-2 gap-y-1 font-bold text-[#163630]">
											{#if match.team_a.length}
												{#each match.team_a as player (player)}<span>{player}</span>{/each}
											{:else}<span class="font-medium text-[#527169]">Lineup belum tersedia</span
												>{/if}
										</div>
									</div>
									<div
										class="grid grid-cols-[2.75rem_minmax(0,1fr)] items-start gap-2 rounded-[var(--court-control-radius)] border-l-4 border-[#e2653e] bg-[#fff1ec] px-2 py-1.5 text-xs"
									>
										<b class="text-[#a94225]">Tim B</b>
										<div class="flex min-w-0 flex-wrap gap-x-2 gap-y-1 font-bold text-[#163630]">
											{#if match.team_b.length}
												{#each match.team_b as player (player)}<span>{player}</span>{/each}
											{:else}<span class="font-medium text-[#527169]">Lineup belum tersedia</span
												>{/if}
										</div>
									</div>
								</div>
							</li>
						{/each}
					</ul>
				{:else}
					<p class="p-4 text-sm text-[#527169]">Belum ada match selesai.</p>
				{/if}
			</section>
		{/if}
		{#if canManageLive && !session && publicHistory.some((item) => item.closed_at && item.fee_per_person === null)}
			<section class="mt-5 border-y border-[#d6ddd3] py-5">
				<h2 class="text-xl font-bold">Rekap sesi belum dikonfirmasi</h2>
				<p class="mt-1 text-sm leading-5 text-[#527169]">
					Sesi yang belum ditetapkan iurannya bisa dilanjutkan di sini.
				</p>
				<ul class="mt-3 divide-y divide-[#d6ddd5] border-y border-[#d6ddd3]">
					{#each publicHistory.filter((item) => item.closed_at && item.fee_per_person === null) as item (item.id)}
						<li class="flex items-center justify-between gap-3 py-3">
							<span class="min-w-0">
								<b class="block"
									>{new Intl.DateTimeFormat('id-ID', {
										day: 'numeric',
										month: 'long',
										year: 'numeric'
									}).format(new Date(item.started_at))}</b
								>
								<span class="text-xs text-[#527169]"
									>{item.attendance} pemain hadir · iuran belum ditetapkan</span
								>
							</span>
							<a
								class="inline-flex min-h-11 shrink-0 items-center rounded-[var(--court-control-radius)] bg-[#163630] px-4 text-sm font-bold text-[#fffaf0]"
								href={resolve('/clubs/[clubId]/session-close/[id]', {
									clubId: selectedClubId(),
									id: item.id
								})}>Lanjutkan rekap</a
							>
						</li>
					{/each}
				</ul>
			</section>
		{/if}
	{:else if tab === 'players'}
		<section class=" bg-slate-950 p-6 text-white">
			<p class="text-xs font-bold tracking-[0.16em] text-lime-300">ROSTER</p>
			<h1 class="mt-2 text-3xl font-bold tracking-tight">
				{publicRoster.length ? `${publicRoster.length} pemain terdaftar` : 'Belum ada pemain.'}
			</h1>
			<p class="mt-3 text-sm leading-6 text-slate-300">
				Daftarkan pemain tetap di sini. Pemain tamu bisa ditambahkan langsung dari halaman Live.
			</p>
		</section>
		{#if userEmail && club?.is_club_admin}<section
				class="mt-4 border border-slate-200 bg-white p-4 shadow-sm"
			>
				<label class="block text-sm font-bold"
					>Tambah pemain<input
						class="mt-2 min-h-11 w-full rounded-md border border-slate-200 px-3 outline-none focus:border-lime-500 focus:ring-4 focus:ring-lime-100"
						bind:value={playerName}
						placeholder="Nama pemain"
					/></label
				>
				<div class="mt-4">
					<AppButton onclick={createPlayer} disabled={!playerName.trim()}>Tambah pemain</AppButton>
				</div>
			</section>{/if}
		<section class="mt-4 overflow-hidden border border-slate-200 bg-white shadow-sm">
			<ul class="divide-y divide-slate-100">
				{#each userEmail ? roster : publicRoster as player (player.id)}<li
						class="flex min-h-14 items-center gap-3 px-4 py-3"
					>
						<span class="grid size-9 place-items-center bg-lime-200 text-sm font-bold text-lime-950"
							>{player.display_name.slice(0, 1)}</span
						><span class="font-bold">{player.display_name}</span>
					</li>{:else}<li class="px-4 py-8 text-center text-sm text-slate-500">
						Belum ada pemain terdaftar.
					</li>{/each}
			</ul>
		</section>
	{:else if tab === 'history'}
		<section class=" bg-slate-950 p-6 text-white">
			<h1 class="text-3xl font-bold tracking-tight">Riwayat sesi</h1>
			<p class="mt-3 text-sm leading-6 text-slate-300">
				Sesi yang sudah selesai bisa dilihat semua orang. Rincian pembayaran tiap pemain hanya untuk
				admin.
			</p>
		</section>
		<section class="mt-4 overflow-hidden border border-slate-200 bg-white shadow-sm">
			<ul class="divide-y divide-slate-100">
				{#each publicHistory.filter((item) => item.closed_at) as item (item.id)}<li
						class="flex items-center justify-between gap-4 px-4 py-4"
					>
						<div>
							<p class="font-bold">
								{new Intl.DateTimeFormat(undefined, {
									month: 'short',
									day: 'numeric',
									year: 'numeric'
								}).format(new Date(item.started_at))}
							</p>
							<p class="mt-1 text-sm text-slate-500">
								{item.attendance} pemain · Iuran {item.fee_per_person
									? `Rp${item.fee_per_person.toLocaleString('id-ID')}`
									: 'belum ditetapkan'}
							</p>
						</div>
						<span class="rounded-full bg-lime-100 px-3 py-1 text-xs font-bold text-lime-800"
							>Selesai</span
						>
					</li>{:else}<li class="px-4 py-8 text-center text-sm text-slate-500">
						Belum ada sesi yang selesai.
					</li>{/each}
			</ul>
		</section>
	{:else}
		<section class=" bg-slate-950 p-6 text-white">
			<h1 class="text-3xl font-bold tracking-tight">Dana klub</h1>
			<p class="mt-3 text-sm leading-6 text-slate-300">
				Ringkasan iuran yang tercatat dan pengeluaran yang disetujui. Saldo per pemain hanya
				terlihat oleh admin.
			</p>
			<div class="mt-6 grid grid-cols-3 gap-2 text-center">
				<div>
					<p class="text-xs font-bold text-slate-400">MASUK</p>
					<p class="mt-1 font-bold">Rp{(fundSummary?.received ?? 0).toLocaleString('id-ID')}</p>
				</div>
				<div>
					<p class="text-xs font-bold text-slate-400">KELUAR</p>
					<p class="mt-1 font-bold">Rp{(fundSummary?.expenses ?? 0).toLocaleString('id-ID')}</p>
				</div>
				<div>
					<p class="text-xs font-bold text-lime-300">SALDO</p>
					<p class="mt-1 font-bold text-lime-300">
						Rp{(fundSummary?.balance ?? 0).toLocaleString('id-ID')}
					</p>
				</div>
			</div>
		</section>
	{/if}
</AppShell>

{#if showCheckIn}
	<CheckInSheet
		{roster}
		{checkedInIds}
		{pending}
		oncheckin={checkInPlayers}
		onaddguest={addGuest}
		onclose={() => (showCheckIn = false)}
	/>
{/if}

{#if selectedParticipant}
	<CourtDialog
		open={Boolean(selectedParticipant)}
		title={`${selectedParticipant.name} status`}
		onOpenChange={(open) => !open && (selectedParticipant = null)}
	>
		<div class="p-6 text-[#163630]">
			<div class="flex items-start justify-between gap-3">
				<div>
					<p class="text-xs font-bold tracking-[0.15em] text-slate-500">PLAYER STATUS</p>
					<h2 id="player-title" class="mt-1 text-2xl font-bold">{selectedParticipant.name}</h2>
					<p class="mt-1 text-sm text-slate-600">
						Status sekarang: {participantStatusLabel[selectedParticipant.status]}. Pilih status
						berikutnya.
					</p>
				</div>
				<button
					class="grid size-11 shrink-0 place-items-center rounded-md text-xl text-slate-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#163630]"
					onclick={() => (selectedParticipant = null)}
					aria-label="Close">×</button
				>
			</div>
			<div class="mt-6 grid grid-cols-2 gap-3">
				{#each (['READY', 'RESTING', 'AWAY', 'OUT', 'LEFT'] as ParticipantStatus[]).filter((status) => status !== selectedParticipant?.status) as status (status)}<AppButton
						variant={status === 'OUT' || status === 'LEFT' ? 'danger' : 'secondary'}
						onclick={() => setStatus(status)}
						disabled={Boolean(pending)}
						>{status === 'READY' ? 'Tandai siap' : participantStatusLabel[status]}</AppButton
					>{/each}
			</div>
			{#if selectedParticipant.status === 'READY' || selectedParticipant.status === 'PLAYING'}
				<label
					class="mt-5 flex min-h-12 items-center gap-3 border-t border-[#d6ddd3] pt-4 text-sm font-bold text-[#163630]"
				>
					<input
						type="checkbox"
						checked={selectedParticipant.leaveAfterMatch}
						disabled={Boolean(pending)}
						onchange={(event) =>
							void live.setLeaveAfterMatch(
								selectedParticipant!.sessionParticipantId!,
								(event.currentTarget as HTMLInputElement).checked
							)}
					/>
					Pulang setelah match berikutnya
				</label>
			{/if}
		</div>
	</CourtDialog>
{/if}

{#if showEndSession}
	<CourtDialog
		open={showEndSession}
		title="Malam ini selesai?"
		onOpenChange={(open) => (showEndSession = open)}
	>
		<div class="p-6 text-[#163630]">
			<p class="text-xs font-bold tracking-[0.14em] text-[#38675b]">AKHIRI SESI?</p>
			<h2 id="end-session-title" class="mt-2 text-2xl font-bold tracking-[-0.04em] text-[#163630]">
				Malam ini selesai?
			</h2>
			<p class="mt-3 text-sm leading-6 text-[#527169]">
				{participants.length} pemain tercatat.
				{#if activeMatch}
					Selesaikan atau batalkan match yang sedang berjalan sebelum mengakhiri sesi.
				{:else if kokCountsIncomplete}
					Catat jumlah kok untuk setiap match selesai di tab Live sebelum mengakhiri sesi.
				{:else}
					Pastikan malam ini benar-benar selesai sebelum ditutup.
				{/if}
			</p>
			<div class="mt-6 flex flex-wrap gap-3">
				<AppButton variant="secondary" onclick={() => (showEndSession = false)}
					>Lanjut bermain</AppButton
				><AppButton
					variant="danger"
					disabled={Boolean(pending) || Boolean(activeMatch) || kokCountsIncomplete}
					onclick={endSession}>{pending || 'Akhiri sesi'}</AppButton
				>
			</div>
		</div>
	</CourtDialog>
{/if}

{#if kokMatchId}
	<CourtDialog open title="Kok yang dipakai" onOpenChange={(open) => !open && (kokMatchId = null)}>
		<div class="p-6 text-[#163630]">
			<h2 class="text-2xl font-bold">Berapa kok dipakai?</h2>
			<p class="mt-2 text-sm text-[#527169]">
				Catat total kok untuk match ini, termasuk semua set. Masukkan 0 jika tidak memakai kok baru.
			</p>
			<label class="mt-5 block text-sm font-bold"
				>Jumlah kok<input
					type="number"
					min="0"
					step="1"
					bind:value={kokCount}
					class="mt-2 min-h-12 w-full border border-[#b9c5bb] bg-[#fffaf0] px-3"
				/></label
			>
			<div class="mt-5 flex gap-3">
				<AppButton variant="secondary" onclick={() => (kokMatchId = null)}>Nanti saja</AppButton
				><AppButton
					disabled={savingKok ||
						kokCount === '' ||
						!Number.isSafeInteger(Number(kokCount)) ||
						Number(kokCount) < 0}
					onclick={saveKok}>Simpan jumlah kok</AppButton
				>
			</div>
		</div>
	</CourtDialog>
{/if}
