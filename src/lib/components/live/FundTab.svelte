<script lang="ts">
	import type { PublicFundSummary } from '$lib/data/dashboard';

	let { fundSummary }: { fundSummary: PublicFundSummary | null } = $props();
</script>

<section class=" bg-slate-950 p-6 text-white">
	<h1 class="text-3xl font-bold tracking-tight">Dana klub</h1>
	<p class="mt-3 text-sm leading-6 text-slate-300">
		Ringkasan iuran yang tercatat dan pengeluaran yang disetujui. Saldo per pemain hanya terlihat
		oleh admin.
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
