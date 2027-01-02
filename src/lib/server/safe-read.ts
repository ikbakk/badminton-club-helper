/**
 * A failed server read returns undefined, not a 500, so the page's browser query
 * fetches the data itself and shows its own loading, error and retry states.
 */
export async function readOrUndefined<T>(read: Promise<T>): Promise<T | undefined> {
	try {
		return await read;
	} catch (error) {
		const { message } = (error ?? {}) as { message?: unknown };
		console.error('Server read failed:', message);
		return undefined;
	}
}
