<script lang="ts">
	import AppButton from '$lib/components/ui/AppButton.svelte';
	import CourtDialog from '$lib/components/ui/CourtDialog.svelte';

	let {
		open,
		kokCount = $bindable(''),
		saving,
		onSave,
		onClose
	}: {
		open: boolean;
		kokCount?: string;
		saving: boolean;
		onSave: () => void;
		onClose: () => void;
	} = $props();
</script>

{#if open}
	<CourtDialog open title="Kok yang dipakai" onOpenChange={(next) => !next && onClose()}>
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
				<AppButton variant="secondary" onclick={onClose}>Nanti saja</AppButton><AppButton
					disabled={saving ||
						kokCount === '' ||
						!Number.isSafeInteger(Number(kokCount)) ||
						Number(kokCount) < 0}
					onclick={onSave}>Simpan jumlah kok</AppButton
				>
			</div>
		</div>
	</CourtDialog>
{/if}
