<script lang="ts">
	import { resolve } from '$app/paths';
	import CourtDialog from '$lib/components/ui/CourtDialog.svelte';
	import AppButton from '$lib/components/ui/AppButton.svelte';
	import LoadingSkeleton from '$lib/components/ui/LoadingSkeleton.svelte';
	import type { AdminAccess } from '$lib/features/live/admin-access.svelte';

	let { access, displayName }: { access: AdminAccess; displayName: string } = $props();
</script>

{#if access.adminLoginOpen}
	<CourtDialog
		open={access.adminLoginOpen}
		title="Masuk sebagai admin"
		onOpenChange={(open) => (access.adminLoginOpen = open)}
		onOpenAutoFocus={(event) => event.preventDefault()}
	>
		{#if access.authAccessState === 'signing-in'}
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
		{:else if access.authAccessState === 'checking'}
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
		{:else if access.authAccessState === 'denied'}
			<div class="p-6 text-[#163630]">
				<h2 class="text-2xl font-bold tracking-[-0.04em]">Kamu sudah masuk.</h2>
				<p class="mt-2 text-sm leading-6 text-[#527169]" role="status">
					Akun ini belum memiliki akses admin ke {displayName}. Buka daftar klub pada akunmu untuk
					melihat akses yang tersedia.
				</p>
				<div class="mt-5 flex flex-wrap gap-3">
					<a class="inline-flex min-h-11 items-center font-bold underline" href={resolve('/start')}
						>Lihat klub saya</a
					>
					<AppButton variant="secondary" onclick={() => (access.adminLoginOpen = false)}
						>Kembali ke Live</AppButton
					>
				</div>
			</div>
		{:else if access.authAccessState === 'error'}
			<div class="p-6 text-[#163630]" role="alert">
				<h2 class="text-2xl font-bold tracking-[-0.04em]">Akses klub belum bisa dimuat.</h2>
				<p class="mt-2 text-sm leading-6 text-[#527169]">
					Akunmu sudah masuk, tetapi pemeriksaan akses ke {displayName} belum berhasil.
				</p>
				<div class="mt-5 flex flex-wrap gap-3">
					<AppButton onclick={() => access.retryAdminAccess()}>Coba lagi</AppButton>
					<AppButton variant="secondary" onclick={() => (access.adminLoginOpen = false)}
						>Kembali ke Live</AppButton
					>
				</div>
			</div>
		{:else}
			<form
				class="p-6 text-[#163630]"
				onsubmit={(event) => {
					event.preventDefault();
					void access.passwordLogin();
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
						bind:value={access.email}
						autocomplete="email"
						placeholder="nama@email.com"
					/></label
				><label class="mt-4 block text-sm font-bold"
					>Kata sandi<input
						class="mt-2 min-h-11 w-full rounded-md border border-[#d6ddd3] bg-[#fffaf0] px-3 outline-none focus:border-[#38675b] focus:ring-4 focus:ring-[#dceadf]"
						type="password"
						bind:value={access.password}
						autocomplete="current-password"
					/></label
				>
				<div class="mt-6">
					<AppButton
						class="w-full justify-center"
						type="submit"
						disabled={!access.email || !access.password}>Masuk</AppButton
					>
				</div>
			</form>
		{/if}
	</CourtDialog>
{/if}
