import { redirect, error } from '@sveltejs/kit';
import { fetchWrappedRaw, buildWrapped } from '$lib/server/wrapped.js';
import { getProgramStats } from '$lib/server/wrapped-stats.js';

export async function load({ locals }) {
	if (!locals.user) throw redirect(302, '/');

	try {
		const [raw, stats] = await Promise.all([fetchWrappedRaw(locals.user.recId), getProgramStats()]);
		return { wrapped: buildWrapped(raw, stats) };
	} catch (e) {
		console.error('Failed to build wrapped:', e);
		throw error(500, 'Could not load your Milkyway Wrapped right now. Please try again in a bit.');
	}
}
