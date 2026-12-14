<script lang="ts">
	import type { PublicSessionHistory } from '$lib/data/dashboard';

	let { publicHistory }: { publicHistory: PublicSessionHistory[] } = $props();
</script>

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
