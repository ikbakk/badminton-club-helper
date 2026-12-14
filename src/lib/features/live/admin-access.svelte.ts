import { browser } from '$app/environment';
import { invalidateAll } from '$app/navigation';
import { getClub, getRoster, type Club, type RosterPlayer } from '$lib/data/dashboard';
import {
	hasLegacyBrowserSession,
	migrateLegacyBrowserSession,
	signInWithPassword
} from '$lib/auth';
import { setCachedClub } from '$lib/auth-state.svelte';
import { supabase } from '$lib/supabase';
import type { LiveController } from './live-controller.svelte';

export type AuthAccessState = 'idle' | 'signing-in' | 'checking' | 'ready' | 'denied' | 'error';

export type AdminAccessInitial = {
	userEmail: string | null;
	club: Club | null;
	roster: RosterPlayer[];
	authAccessState: AuthAccessState;
};

type Notify = (message: string) => void;
type NotifyError = (error: unknown, fallback: string) => void;

/**
 * Club Admin sign-in and access state for one club's live page.
 * Owns the login dialog state, password sign-in, legacy browser-session
 * migration and the auth-state listener. Does not own live session data.
 */
export class AdminAccess {
	userEmail = $state<string | null>(null);
	club = $state<Club | null>(null);
	roster = $state<RosterPlayer[]>([]);
	authAccessState = $state<AuthAccessState>('idle');
	adminLoginOpen = $state(false);
	email = $state('');
	password = $state('');

	private readonly initialUserEmail: string | null;
	private readonly initialAuthAccessState: AuthAccessState;
	private manualAuthInProgress = false;
	private disposed = false;
	private stopAuth: (() => void) | undefined;

	constructor(
		private readonly clubId: string,
		private readonly live: LiveController,
		private readonly notify: Notify,
		private readonly notifyError: NotifyError,
		initial: AdminAccessInitial
	) {
		this.initialUserEmail = initial.userEmail;
		this.initialAuthAccessState = initial.authAccessState;
		this.syncFrom(initial);
	}

	/** Copies server-loaded values into state. Called when page data changes. */
	syncFrom(initial: AdminAccessInitial) {
		this.userEmail = initial.userEmail;
		this.club = initial.club;
		this.roster = initial.roster;
		this.authAccessState = initial.authAccessState;
		this.live.setAdminAuthorized(Boolean(initial.club?.is_club_admin));
		if (browser) setCachedClub(initial.club);
	}

	/** Re-reads club access and roster. Returns the club when the read succeeds. */
	async refreshAccount(showAccessCheck = true): Promise<Club | null | undefined> {
		if (showAccessCheck) this.authAccessState = 'checking';
		try {
			const access = await getClub(this.clubId);
			if (this.disposed) return undefined;
			this.club = access;
			setCachedClub(this.club);
			this.roster = this.club ? await getRoster(this.club.id) : [];
			this.live.setAdminAuthorized(Boolean(this.club?.is_club_admin));
			if (showAccessCheck) this.authAccessState = this.club?.is_club_admin ? 'ready' : 'denied';
			return this.club;
		} catch (error) {
			if (showAccessCheck) this.authAccessState = 'error';
			this.notifyError(error, 'Data klub belum bisa dimuat. Coba lagi.');
			return undefined;
		}
	}

	async passwordLogin() {
		this.manualAuthInProgress = true;
		this.authAccessState = 'signing-in';
		try {
			await signInWithPassword(this.email, this.password);
			this.userEmail = this.email.trim();
			this.password = '';
			const access = await this.refreshAccount();
			if (access?.is_club_admin) {
				this.adminLoginOpen = false;
				this.notify('Berhasil masuk sebagai admin.');
			}
		} catch (error) {
			this.authAccessState = 'idle';
			this.notifyError(error, 'Tidak bisa masuk. Periksa email dan kata sandi, lalu coba lagi.');
		} finally {
			this.manualAuthInProgress = false;
		}
	}

	async retryAdminAccess() {
		const access = await this.refreshAccount();
		if (access?.is_club_admin) {
			this.adminLoginOpen = false;
			this.notify('Berhasil masuk sebagai admin.');
		}
	}

	/**
	 * Starts the one-time legacy session migration and the auth-state listener.
	 * `refreshPublic` runs first so public club data loads regardless of auth.
	 */
	start(refreshPublic: () => void) {
		if (!browser) return;
		if (!this.initialUserEmail && hasLegacyBrowserSession()) this.authAccessState = 'checking';
		void (async () => {
			refreshPublic();
			if (!this.initialUserEmail && hasLegacyBrowserSession()) {
				this.manualAuthInProgress = true;
				try {
					if (await migrateLegacyBrowserSession()) await invalidateAll();
				} catch (error) {
					this.authAccessState = this.initialAuthAccessState;
					this.notifyError(error, 'Sesi lama belum bisa dipindahkan. Masuk kembali sebagai admin.');
				} finally {
					this.manualAuthInProgress = false;
				}
			}
			if (this.disposed) return;
			const subscription = supabase?.auth.onAuthStateChange((_event, authSession) => {
				if (this.disposed) return;
				const nextEmail = authSession?.user.email ?? null;
				if (nextEmail === this.userEmail) return;
				this.userEmail = nextEmail;
				if (this.userEmail) {
					if (!this.manualAuthInProgress) void this.refreshAccount();
				} else {
					this.authAccessState = 'idle';
					setCachedClub(null);
					this.club = null;
					this.roster = [];
					this.live.setAdminAuthorized(false);
				}
			});
			this.stopAuth = () => subscription?.data.subscription.unsubscribe();
		})();
	}

	dispose() {
		this.disposed = true;
		this.stopAuth?.();
	}
}
