<script lang="ts">
	import AppButton from '$lib/components/ui/AppButton.svelte';
	import CourtDialog from '$lib/components/ui/CourtDialog.svelte';
	import type { Participant, ParticipantStatus } from '$lib/domain/types';

	const participantStatusLabel: Record<ParticipantStatus, string> = {
		READY: 'Siap',
		PLAYING: 'Sedang main',
		RESTING: 'Istirahat',
		AWAY: 'Sebentar pergi',
		OUT: 'Selesai main',
		LEFT: 'Sudah pulang'
	};

	let {
		participant,
		pending,
		onSetStatus,
		onLeaveAfterMatch,
		onClose
	}: {
		participant: Participant | null;
		pending: string;
		onSetStatus: (status: ParticipantStatus) => void;
		onLeaveAfterMatch: (leaveAfterMatch: boolean) => void;
		onClose: () => void;
	} = $props();
</script>

{#if participant}
	<CourtDialog
		open
		title={`${participant.name} status`}
		onOpenChange={(open) => !open && onClose()}
	>
		<div class="p-6 text-[#163630]">
			<div class="flex items-start justify-between gap-3">
				<div>
					<p class="text-xs font-bold tracking-[0.15em] text-slate-500">PLAYER STATUS</p>
					<h2 id="player-title" class="mt-1 text-2xl font-bold">{participant.name}</h2>
					<p class="mt-1 text-sm text-slate-600">
						Status sekarang: {participantStatusLabel[participant.status]}. Pilih status berikutnya.
					</p>
				</div>
				<button
					class="grid size-11 shrink-0 place-items-center rounded-md text-xl text-slate-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#163630]"
					onclick={onClose}
					aria-label="Close">×</button
				>
			</div>
			<div class="mt-6 grid grid-cols-2 gap-3">
				{#each (['READY', 'RESTING', 'AWAY', 'OUT', 'LEFT'] as ParticipantStatus[]).filter((status) => status !== participant.status) as status (status)}<AppButton
						variant={status === 'OUT' || status === 'LEFT' ? 'danger' : 'secondary'}
						onclick={() => onSetStatus(status)}
						disabled={Boolean(pending)}
						>{status === 'READY' ? 'Tandai siap' : participantStatusLabel[status]}</AppButton
					>{/each}
			</div>
			{#if participant.status === 'READY' || participant.status === 'PLAYING'}
				<label
					class="mt-5 flex min-h-12 items-center gap-3 border-t border-[#d6ddd3] pt-4 text-sm font-bold text-[#163630]"
				>
					<input
						type="checkbox"
						checked={participant.leaveAfterMatch}
						disabled={Boolean(pending)}
						onchange={(event) =>
							onLeaveAfterMatch((event.currentTarget as HTMLInputElement).checked)}
					/>
					Pulang setelah match berikutnya
				</label>
			{/if}
		</div>
	</CourtDialog>
{/if}
