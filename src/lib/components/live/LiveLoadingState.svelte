<script lang="ts">
	import AppButton from '$lib/components/ui/AppButton.svelte';
	import LoadingSkeleton from '$lib/components/ui/LoadingSkeleton.svelte';

	let {
		hasSession,
		hasActiveMatch,
		canManage
	}: { hasSession: boolean; hasActiveMatch: boolean; canManage: boolean } = $props();
</script>

{#if hasSession}
	<section
		class="overflow-hidden border border-[#163630] bg-[#163630] text-[#fffaf0] shadow-[0_12px_28px_rgba(22,54,48,0.17)] sm:p-1"
	>
		<div
			class="flex items-center justify-between border-b border-[#85a097]/55 px-5 py-3 text-[11px] font-bold tracking-[0.14em]"
		>
			<span class="text-[#d4e1db]">MALAM INI · MULAI</span>
			<span class="inline-flex items-center gap-2 text-[#f5bb61]">
				<span class="size-2 rounded-full bg-[#f5bb61]"></span>{canManage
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
				<div class={`mt-2 ${hasActiveMatch ? 'max-w-sm' : 'max-w-lg'}`}>
					<LoadingSkeleton height="2.25rem" />
				</div>
				<div class="mt-6 border-y border-[#85a097]/45 py-4">
					<div class="max-w-md"><LoadingSkeleton height="1.5rem" /></div>
				</div>
				<div class="mt-5 flex flex-col items-start gap-2">
					<AppButton disabled>{canManage ? 'Check in pemain' : 'Masuk sebagai admin'}</AppButton>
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
