<script lang="ts">
	import AppButton from '$lib/components/ui/AppButton.svelte';
	import type { AdminAccess } from '$lib/features/live/admin-access.svelte';

	let {
		access,
		publicRoster,
		playerName = $bindable(''),
		onAddPlayer
	}: {
		access: AdminAccess;
		publicRoster: { id: string; display_name: string }[];
		playerName?: string;
		onAddPlayer: () => void;
	} = $props();
</script>

<section class=" bg-slate-950 p-6 text-white">
	<p class="text-xs font-bold tracking-[0.16em] text-lime-300">ROSTER</p>
	<h1 class="mt-2 text-3xl font-bold tracking-tight">
		{publicRoster.length ? `${publicRoster.length} pemain terdaftar` : 'Belum ada pemain.'}
	</h1>
	<p class="mt-3 text-sm leading-6 text-slate-300">
		Daftarkan pemain tetap di sini. Pemain tamu bisa ditambahkan langsung dari halaman Live.
	</p>
</section>
{#if access.userEmail && access.club?.is_club_admin}<section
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
			<AppButton onclick={onAddPlayer} disabled={!playerName.trim()}>Tambah pemain</AppButton>
		</div>
	</section>{/if}
<section class="mt-4 overflow-hidden border border-slate-200 bg-white shadow-sm">
	<ul class="divide-y divide-slate-100">
		{#each access.userEmail ? access.roster : publicRoster as player (player.id)}<li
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
