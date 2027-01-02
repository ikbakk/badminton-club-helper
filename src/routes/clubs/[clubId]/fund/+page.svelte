<script lang="ts">
	import { untrack } from 'svelte';
	import { selectedClubId } from '$lib/club-context';
	import { fundOptions } from '$lib/data/navigation-queries';
	import QueryNotice from '$lib/components/ui/QueryNotice.svelte';
	import { browser } from '$app/environment';
	import { createQuery } from '@tanstack/svelte-query';
	import { Tabs } from 'sve-ui';
	import AppShell from '$lib/components/ui/AppShell.svelte';
	import LoadingSkeleton from '$lib/components/ui/LoadingSkeleton.svelte';
	import {
		getFinanceSessionAttendees,
		getFinanceSessions,
		invalidatePublicData,
		recordExpense,
		setSessionAttendeePaid,
		type Club,
		type FinanceSession,
		type FinanceSessionAttendee,
		type PublicFundActivity,
		type PublicFundSummary
	} from '$lib/data/dashboard';
	import {
		getPublicPaymentDestinations,
		publicPaymentDestinationsQueryKey
	} from '$lib/data/club-settings';
	const clubId = selectedClubId();
	import type { PageProps } from './$types';
	let { data }: PageProps = $props();
	const fundQuery = createQuery(() => ({
		...fundOptions(clubId),
		initialData: data.initialFund,
		initialDataUpdatedAt: data.initialDataUpdatedAt,
		enabled: browser
	}));
	let club = $state<Club | null>(untrack(() => data.clubAccess ?? null));
	let publicClub = $derived(fundQuery.data?.club ?? null);
	let clubName = $derived(club?.name ?? publicClub?.name ?? 'Klub');

	let summary: PublicFundSummary | null = $derived(fundQuery.data?.summary ?? null);
	const paymentDestinationsQuery = createQuery(() => ({
		queryKey: publicClub
			? publicPaymentDestinationsQueryKey(publicClub.id)
			: ['public-payment-destinations', 'unavailable'],
		queryFn: () => getPublicPaymentDestinations(publicClub!.id),
		initialData: data.initialPaymentDestinations,
		initialDataUpdatedAt: data.initialDataUpdatedAt,
		enabled: browser && Boolean(publicClub?.id),
		staleTime: 60_000
	}));
	let paymentDestinations = $derived(paymentDestinationsQuery.data ?? null);
	let activity: PublicFundActivity[] = $derived(fundQuery.data?.activity ?? []);
	let sessions = $state<FinanceSession[]>(untrack(() => data.initialFinanceSessions ?? []));
	let attendees = $state<Record<string, FinanceSessionAttendee[]>>({});
	let sessionsFailed = $state(false);
	let sessionsFetching = $state(false);
	let expandedSession = $state('');
	let openingSession = $state('');
	let loading = $derived(fundQuery.isPending);
	let pending = $state('');
	let notice = $state('');
	let selectedTab = $state('income');
	let selectedMonth = $state('all');
	let expenseCategory = $state<'COURT' | 'SHUTTLECOCK'>('COURT');
	let expenseAmount = $state('');
	let expenseDescription = $state('');
	let canManage = $derived(Boolean(club?.is_club_admin));
	const monthKey = (value: string) => value.slice(0, 7);
	const monthLabel = (value: string) =>
		new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' }).format(
			new Date(`${value}-01T00:00:00`)
		);
	let months = $derived(
		[
			...new Set([
				...activity.map((item) => monthKey(item.occurred_at)),
				...sessions.map((session) => monthKey(session.started_at))
			])
		].sort((a, b) => b.localeCompare(a))
	);
	let filteredActivity = $derived(
		activity.filter(
			(item) => selectedMonth === 'all' || monthKey(item.occurred_at) === selectedMonth
		)
	);
	let incomeActivity = $derived(filteredActivity.filter((item) => item.kind === 'INCOME'));
	let expenseActivity = $derived(filteredActivity.filter((item) => item.kind === 'EXPENSE'));
	let filteredSessions = $derived(
		sessions.filter(
			(session) => selectedMonth === 'all' || monthKey(session.started_at) === selectedMonth
		)
	);
	const money = (value: number) => `Rp${value.toLocaleString('id-ID')}`;
	const date = (value: string) =>
		new Intl.DateTimeFormat('id-ID', {
			day: 'numeric',
			month: 'short',
			year: 'numeric',
			hour: '2-digit',
			minute: '2-digit'
		}).format(new Date(value));

	async function handleAccessChange(accountClub: Club | null) {
		club = accountClub;
		if (!accountClub?.is_club_admin || data.initialFinanceSessions) return;
		try {
			await refreshAdminFund();
		} catch (error) {
			// A failed session list has its own notice with retry.
			if (!sessionsFailed)
				notice =
					error instanceof Error ? error.message : 'Data pengelolaan kas belum dapat dimuat.';
		}
	}

	async function refreshAdminFund() {
		if (!club?.is_club_admin) return;
		sessionsFetching = true;
		try {
			sessions = await getFinanceSessions(club.id);
			sessionsFailed = false;
		} catch (error) {
			sessionsFailed = true;
			throw error;
		} finally {
			sessionsFetching = false;
		}
		if (expandedSession) {
			attendees = {
				...attendees,
				[expandedSession]: await getFinanceSessionAttendees(club.id, expandedSession)
			};
		}
	}

	async function refreshFinance() {
		invalidatePublicData();
		await fundQuery.refetch();
		await refreshAdminFund();
	}

	async function toggleSession(sessionId: string) {
		if (!club || openingSession) return;
		if (expandedSession === sessionId) {
			expandedSession = '';
			return;
		}
		if (!attendees[sessionId]) {
			openingSession = sessionId;
			try {
				const rows = await getFinanceSessionAttendees(club.id, sessionId);
				attendees = { ...attendees, [sessionId]: rows };
			} catch (error) {
				notice = error instanceof Error ? error.message : 'Daftar hadir gagal dimuat.';
				return;
			} finally {
				openingSession = '';
			}
		}
		expandedSession = sessionId;
	}

	async function togglePaid(sessionId: string, person: FinanceSessionAttendee) {
		if (!club || pending) return;
		pending = 'Menyimpan status…';
		try {
			await setSessionAttendeePaid(club.id, sessionId, person.player_id, !person.paid_at);
			attendees = {
				...attendees,
				[sessionId]: await getFinanceSessionAttendees(club.id, sessionId)
			};
			await refreshFinance();
		} catch (error) {
			notice = error instanceof Error ? error.message : 'Status pembayaran gagal disimpan.';
		} finally {
			pending = '';
		}
	}

	async function saveExpense(event: SubmitEvent) {
		event.preventDefault();
		if (!club || pending) return;
		const amount = Number(expenseAmount);
		if (!Number.isInteger(amount) || amount <= 0) return;
		pending = 'Mencatat pengeluaran…';
		try {
			await recordExpense(club.id, expenseCategory, amount, expenseDescription);
			expenseAmount = '';
			expenseDescription = '';
			await refreshFinance();
			notice = 'Pengeluaran tercatat.';
		} catch (error) {
			notice = error instanceof Error ? error.message : 'Pengeluaran gagal dicatat.';
		} finally {
			pending = '';
		}
	}
</script>

<svelte:head><title>Dana klub — Courtside</title></svelte:head>
<AppShell
	initialClubAccess={data.clubAccess}
	current="/fund"
	{clubName}
	onaccesschange={handleAccessChange}
>
	<QueryNotice
		failed={fundQuery.isError}
		hasData={Boolean(fundQuery.data)}
		retry={() => fundQuery.refetch()}
		fetching={fundQuery.isFetching}
	/>
	{#if loading}<section
			class="rounded-[10px] border border-[#163630] bg-[#163630] p-6 text-[#fffaf0]"
			role="status"
			aria-busy="true"
			aria-label="Membuka kas klub"
		>
			<h1 class="text-2xl font-bold tracking-[-0.04em]">Kas klub</h1>
			<div class="mt-6 w-2/5"><LoadingSkeleton height="2.5rem" /></div>
		</section>
	{:else if fundQuery.data}<section
			class="rounded-[10px] border border-[#163630] bg-[#163630] p-6 text-[#fffaf0] shadow-[0_12px_28px_rgba(22,54,48,0.17)]"
		>
			<h1 class="text-2xl font-bold tracking-[-0.04em]">Kas klub</h1>
			<p class="mt-6 text-sm font-bold text-[#a7c5b9]">
				Sisa kas dari iuran sesi dan pengeluaran klub
			</p>
			<p class="mt-1 text-5xl font-bold tracking-[-0.035em] tabular-nums">
				{money(summary?.balance ?? 0)}
			</p>
		</section>
		{#if paymentDestinations}<section
				class="court-panel mt-5 border border-[#d6ddd3] bg-[#fffaf0] p-5"
			>
				<h2 class="text-xl font-bold">Tujuan pembayaran iuran</h2>
				<p class="mt-1 text-sm leading-6 text-[#527169]">
					Gunakan tujuan berikut untuk pembayaran manual. Pembayaran dianggap lunas setelah
					dikonfirmasi admin klub.
				</p>
				{#if paymentDestinations.bank_account_number}<div
						class="mt-4 border-t border-[#d6ddd3] pt-4"
					>
						<b class="block"
							>Transfer bank{paymentDestinations.bank_name
								? ` · ${paymentDestinations.bank_name}`
								: ''}</b
						>
						<span class="mt-1 block text-sm">{paymentDestinations.bank_account_number}</span>
						{#if paymentDestinations.bank_account_name}<span class="text-sm text-[#527169]"
								>Atas nama {paymentDestinations.bank_account_name}</span
							>{/if}
					</div>{/if}
				{#if paymentDestinations.shopeepay_number}<div class="mt-4 border-t border-[#d6ddd3] pt-4">
						<b class="block">ShopeePay</b>
						<span class="mt-1 block text-sm">{paymentDestinations.shopeepay_number}</span>
						{#if paymentDestinations.shopeepay_name}<span class="text-sm text-[#527169]"
								>Atas nama {paymentDestinations.shopeepay_name}</span
							>{/if}
					</div>{/if}
				{#if paymentDestinations.qris_image_url}<div class="mt-4 border-t border-[#d6ddd3] pt-4">
						<b class="block">QRIS</b>
						<img
							class="mt-3 max-h-72 max-w-full border border-[#d6ddd3] bg-white object-contain p-2"
							src={paymentDestinations.qris_image_url}
							alt="Kode QRIS pembayaran klub"
							loading="lazy"
							referrerpolicy="no-referrer"
						/>
					</div>{/if}
			</section>{/if}

		<section class="court-panel mt-6 border-y border-[#d6ddd3] bg-[#e5ece5] px-5 py-4">
			<label class="grid gap-2 text-xs font-bold tracking-[0.12em] text-[#38675b]"
				>PERIODE<select
					class="min-h-11 rounded-md border border-[#d6ddd3] bg-[#fffaf0] px-3 text-sm font-bold tracking-normal text-[#163630]"
					bind:value={selectedMonth}
				>
					<option value="all">Semua periode</option>
					{#each months as month (month)}<option value={month}>{monthLabel(month)}</option>{/each}
				</select></label
			>
		</section>

		<Tabs.Root bind:value={selectedTab} class="mt-7">
			<Tabs.List class="border-[#d6ddd3]">
				<Tabs.Trigger value="income" class="min-h-12 px-4 text-sm font-bold">Pemasukan</Tabs.Trigger
				>
				<Tabs.Trigger value="expense" class="min-h-12 px-4 text-sm font-bold"
					>Pengeluaran</Tabs.Trigger
				>
			</Tabs.List>

			<Tabs.Content value="income">
				<section class="pt-5">
					<h2 class="text-2xl font-bold tracking-[-0.04em]">Iuran sesi</h2>
					<p class="mt-2 text-sm leading-6 text-[#527169]">
						Iuran yang sudah ditandai lunas akan masuk ke sisa kas.
					</p>
					{#if incomeActivity.length}<ul class="mt-4 border-y border-[#d6ddd3] bg-[#fffaf0]">
							{#each incomeActivity as item (item.id)}<li
									class="flex min-h-14 items-center justify-between gap-4 border-b border-[#d6ddd3] px-4 py-3 last:border-b-0"
								>
									<span
										><b class="block">{item.label}</b><span class="text-xs text-[#527169]"
											>{date(item.occurred_at)}</span
										></span
									><b class="text-[#38675b]">+{money(item.amount)}</b>
								</li>{/each}
						</ul>{:else}<p class="mt-4 border-y border-[#d6ddd3] py-5 text-sm text-[#527169]">
							Belum ada iuran lunas untuk periode ini.
						</p>{/if}
				</section>
				{#if canManage}<section class="mt-8 border-t border-[#d6ddd3] pt-5">
						<h2 class="text-xl font-bold">Status pembayaran sesi</h2>
						<QueryNotice
							failed={sessionsFailed}
							hasData={sessions.length > 0}
							retry={() => refreshAdminFund().catch(() => undefined)}
							fetching={sessionsFetching}
						/>
						{#if filteredSessions.length}<ul
								class="mt-4 divide-y divide-[#b9c5bb] border border-[#d6ddd3] bg-[#fffaf0]"
							>
								{#each filteredSessions as session (session.session_id)}<li>
										<button
											class="flex min-h-16 w-full items-center justify-between gap-3 rounded-md px-4 py-3 text-left"
											onclick={() => void toggleSession(session.session_id)}
											aria-expanded={expandedSession === session.session_id}
											aria-busy={openingSession === session.session_id}
										>
											<span
												><b class="block">{date(session.started_at)}</b><span
													class="text-sm text-[#527169]"
													>{session.paid_count}/{session.attendance} lunas · {money(
														session.fee_per_person
													)} per orang</span
												></span
											><span class="w-5 shrink-0 text-center" aria-hidden="true"
												>{openingSession === session.session_id
													? '…'
													: expandedSession === session.session_id
														? '−'
														: '+'}</span
											>
										</button>
										{#if expandedSession === session.session_id}<ul
												class="border-t border-[#d6ddd3] bg-[#f4f1e8] p-2"
											>
												{#each attendees[session.session_id] ?? [] as person (person.player_id)}<li>
														<button
															class="flex min-h-12 w-full items-center justify-between gap-3 rounded-md px-3 text-left"
															disabled={Boolean(pending)}
															onclick={() => void togglePaid(session.session_id, person)}
															><span>{person.display_name}</span><span
																class={person.paid_at
																	? 'font-bold text-[#38675b]'
																	: 'font-bold text-[#9a3d25]'}
																>{person.paid_at ? 'Lunas' : 'Belum bayar'} · {money(
																	person.amount
																)}</span
															></button
														>
													</li>{/each}
											</ul>{/if}
									</li>{/each}
							</ul>{:else if !sessionsFailed}<p
								class="mt-4 border-y border-[#d6ddd3] py-5 text-sm text-[#527169]"
							>
								Sesi yang ditutup dan sudah ditetapkan biayanya akan muncul di sini.
							</p>{/if}
					</section>{/if}
			</Tabs.Content>

			<Tabs.Content value="expense">
				<section class="pt-5">
					<h2 class="text-2xl font-bold tracking-[-0.04em]">Pengeluaran klub</h2>
					<p class="mt-2 text-sm leading-6 text-[#527169]">
						Sewa lapangan dan tambahan kok mengurangi sisa kas klub.
					</p>
					{#if expenseActivity.length}<ul class="mt-4 border-y border-[#d6ddd3] bg-[#fffaf0]">
							{#each expenseActivity as item (item.id)}<li
									class="flex min-h-14 items-center justify-between gap-4 border-b border-[#d6ddd3] px-4 py-3 last:border-b-0"
								>
									<span
										><b class="block">{item.label}</b><span class="text-xs text-[#527169]"
											>{date(item.occurred_at)}</span
										></span
									><b class="text-[#9a3d25]">−{money(Math.abs(item.amount))}</b>
								</li>{/each}
						</ul>{:else}<p class="mt-4 border-y border-[#d6ddd3] py-5 text-sm text-[#527169]">
							Belum ada pengeluaran untuk periode ini.
						</p>{/if}
				</section>
				{#if canManage}<section class="mt-8 border-t border-[#d6ddd3] pt-5">
						<h2 class="text-xl font-bold">Catat pengeluaran</h2>
						<form class="mt-4 border border-[#d6ddd3] bg-[#fffaf0] p-5" onsubmit={saveExpense}>
							<label class="block text-sm font-bold"
								>Kategori<select
									class="mt-2 min-h-11 w-full rounded-md border border-[#d6ddd3] bg-[#fffaf0] px-3"
									bind:value={expenseCategory}
									><option value="COURT">Sewa lapangan</option><option value="SHUTTLECOCK"
										>Tambahan kok</option
									></select
								></label
							>
							<label class="mt-3 block text-sm font-bold"
								>Jumlah<input
									class="mt-2 min-h-11 w-full rounded-md border border-[#d6ddd3] bg-[#fffaf0] px-3"
									inputmode="numeric"
									bind:value={expenseAmount}
									placeholder="120000"
								/></label
							>
							<label class="mt-3 block text-sm font-bold"
								>Catatan (opsional)<input
									class="mt-2 min-h-11 w-full rounded-md border border-[#d6ddd3] bg-[#fffaf0] px-3"
									bind:value={expenseDescription}
									placeholder="Sewa lapangan"
								/></label
							>
							<button
								class="mt-5 min-h-11 rounded-md bg-[#163630] px-4 text-sm font-bold text-[#fffaf0] disabled:opacity-50"
								disabled={Boolean(pending) || Number(expenseAmount) <= 0}
								>{pending || 'Simpan pengeluaran'}</button
							>
						</form>
					</section>{/if}
			</Tabs.Content>
		</Tabs.Root>
		{#if !canManage}<section
				class="court-panel mt-8 border-y border-[#d6ddd3] bg-[#e5ece5] px-5 py-5"
			>
				<h2 class="text-xl font-bold tracking-[-0.04em]">Catatan kas klub</h2>
				<p class="mt-2 max-w-prose text-sm leading-6 text-[#527169]">
					Kas dihitung dari iuran sesi yang sudah ditandai lunas, dikurangi sewa lapangan dan
					tambahan kok. Riwayat di atas dapat dilihat semua member.
				</p>
			</section>{/if}
	{/if}
	{#if notice}<p
			role="status"
			class="mt-4 border border-[#e7b8aa] bg-[#fff1ec] p-3 text-sm font-bold text-[#9a3d25]"
		>
			{notice}
		</p>{/if}
</AppShell>
