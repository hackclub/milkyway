/**
 * Program-wide numbers for Milkyway Wrapped, worked out from Airtable.
 *
 * Milkyway has ended, so these never change: they're computed once per server process
 * (started from hooks.server.js init) and kept in memory. Only aggregates come out of here.
 */

/** @type {Promise<ProgramStats> | null} */
let pending = null;

/** The program-wide stats, computed on first use and then reused. */
export function getProgramStats() {
	if (!pending) {
		pending = computeProgramStats().catch((e) => {
			// let the next request try again instead of caching the failure
			pending = null;
			throw e;
		});
	}
	return pending;
}

/** @param {string} table */
async function all(table) {
	const { base } = await import('./db.js');
	return base(table).select().all();
}

/** @param {any} v */
function num(v) {
	if (Array.isArray(v)) v = v[0];
	const n = typeof v === 'number' ? v : parseFloat(v);
	return Number.isFinite(n) ? n : 0;
}

/**
 * Airtable field names differ in case between tables and the API, so look them up loosely.
 * @param {Record<string, any>} fields
 * @param {string} name
 */
function field(fields, name) {
	if (name in fields) return fields[name];
	const lower = name.toLowerCase();
	const key = Object.keys(fields).find((k) => k.toLowerCase() === lower);
	return key ? fields[key] : undefined;
}

/**
 * @param {Record<string, number>} counts
 * @param {any} key
 */
function bump(counts, key) {
	if (key) counts[key] = (counts[key] || 0) + 1;
}

async function computeProgramStats() {
	const [users, projects, tamagotchi, bets, furniture, purchases] = await Promise.all([
		all('User'),
		all('Projects'),
		all('Tamagotchi'),
		all('Bets'),
		all('Furniture'),
		all('Purchases')
	]);

	/* hours: only non-banned users who logged something count as explorers */
	/** @type {number[]} */
	const activeHours = [];
	let hours = 0;
	/** @type {Record<string, number>} users per wallpaper, only those picked on purpose */
	const wallpapers = {};
	for (const u of users) {
		if (field(u.fields, 'is_banned')) continue;
		const h = num(field(u.fields, 'totalHours'));
		hours += h;
		if (h > 0) activeHours.push(h);
		const wall = field(u.fields, 'wallVariant');
		if (wall && wall !== 'default') bump(wallpapers, wall);
	}
	activeHours.sort((a, b) => a - b);

	/* games: projects with at least one YSWS submission */
	const gamesShipped = projects.filter(
		(p) => (field(p.fields, 'ysws_project_submission') || []).length > 0
	).length;

	/* furniture: how many of each piece exist across every room (sticky notes aren't furniture) */
	/** @type {Record<string, number>} */
	const furnitureCounts = {};
	for (const r of furniture) {
		const type = field(r.fields, 'type');
		if (type !== 'sticky_note') bump(furnitureCounts, type);
	}

	/* shop: how many times each item was bought */
	/** @type {Record<string, number>} */
	const shopBought = {};
	for (const r of purchases) bump(shopBought, (field(r.fields, 'item') || [])[0]);

	/* Mimo's casino */
	const bettors = new Set();
	let kept = 0;
	let paid = 0;
	let opened = '';
	for (const r of bets) {
		const f = r.fields;
		const status = field(f, 'status');
		const amount = num(field(f, 'betAmount'));
		bettors.add((field(f, 'user') || [])[0]);
		// a lost bet, or a hit goal whose coins were never claimed, stays with Mimo
		if (status === 'lost' || status === 'expired') kept += amount;
		if (status === 'won' || status === 'claimed') paid += num(field(f, 'coinsEarned')) - amount;
		const start = String(field(f, 'startDate') || '').slice(0, 10);
		if (start && (!opened || start < opened)) opened = start;
	}

	return {
		activeHours,
		totals: {
			activeExplorers: activeHours.length,
			hours: Math.round(hours),
			gamesShipped,
			tamagotchiPairs: tamagotchi.length
		},
		bets: {
			/** the day the first bet was placed */
			opened,
			bets: bets.length,
			bettors: bettors.size,
			/** coins Mimo kept from lost bets minus the winnings Mimo paid out */
			mimoNet: Math.round(kept - paid)
		},
		furnitureCounts,
		wallpapers,
		shopBought
	};
}

/** @typedef {Awaited<ReturnType<typeof computeProgramStats>>} ProgramStats */
