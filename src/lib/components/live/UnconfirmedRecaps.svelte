<script lang="ts">
	import { resolve } from '$app/paths';
	import { selectedClubId } from '$lib/club-context';
	import type { PublicSessionHistory } from '$lib/data/dashboard';

	let { items }: { items: PublicSessionHistory[] } = $props();
</script>

{#if items.length}
	<section class="mt-5 border-y border-[#d6ddd3] py-5">
		<h2 class="text-xl font-bold">Rekap sesi belum dikonfirmasi</h2>
		<p class="mt-1 text-sm leading-5 text-[#527169]">
			Sesi yang belum ditetapkan iurannya bisa dilanjutkan di sini.
		</p>
		<ul class="mt-3 divide-y divide-[#d6ddd5] border-y border-[#d6ddd3]">
			{#each items as item (item.id)}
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
