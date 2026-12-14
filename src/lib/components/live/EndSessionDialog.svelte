<script lang="ts">
	import AppButton from '$lib/components/ui/AppButton.svelte';
	import CourtDialog from '$lib/components/ui/CourtDialog.svelte';

	let {
		open,
		participantCount,
		hasActiveMatch,
		kokCountsIncomplete,
		pending,
		onConfirm,
		onClose
	}: {
		open: boolean;
		participantCount: number;
		hasActiveMatch: boolean;
		kokCountsIncomplete: boolean;
		pending: string;
		onConfirm: () => void;
		onClose: () => void;
	} = $props();
</script>

{#if open}
	<CourtDialog open title="Malam ini selesai?" onOpenChange={(next) => !next && onClose()}>
		<div class="p-6 text-[#163630]">
			<p class="text-xs font-bold tracking-[0.14em] text-[#38675b]">AKHIRI SESI?</p>
			<h2 id="end-session-title" class="mt-2 text-2xl font-bold tracking-[-0.04em] text-[#163630]">
				Malam ini selesai?
			</h2>
			<p class="mt-3 text-sm leading-6 text-[#527169]">
				{participantCount} pemain tercatat.
				{#if hasActiveMatch}
					Selesaikan atau batalkan match yang sedang berjalan sebelum mengakhiri sesi.
				{:else if kokCountsIncomplete}
					Catat jumlah kok untuk setiap match selesai di tab Live sebelum mengakhiri sesi.
				{:else}
					Pastikan malam ini benar-benar selesai sebelum ditutup.
				{/if}
			</p>
			<div class="mt-6 flex flex-wrap gap-3">
				<AppButton variant="secondary" onclick={onClose}>Lanjut bermain</AppButton><AppButton
					variant="danger"
					disabled={Boolean(pending) || hasActiveMatch || kokCountsIncomplete}
					onclick={onConfirm}>{pending || 'Akhiri sesi'}</AppButton
				>
			</div>
		</div>
	</CourtDialog>
{/if}
