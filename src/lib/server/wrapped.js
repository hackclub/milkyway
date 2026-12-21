/**
 * Milkyway Wrapped: everything the /wrapped story needs for one user.
 *
 * fetchWrappedRaw() reads the user's own records from Airtable; buildWrapped() turns those
 * raw records into the cards.
 *
 * Only display-safe values leave buildWrapped(): no emails, addresses or record ids.
 */
const PROGRAM_END = '2026-02-28';
const TAMAGOTCHI_START = '2025-11-17';
const TAMAGOTCHI_END = '2026-01-06';

/** shop items whose photo is a cut-out on a transparent background, so it isn't cropped */
const CUTOUT_ITEMS = new Set([
	'rec2l7SLD9NnQu6oD', 'rec4dhg5oJTKIplWQ', 'rec5AebREQG5C68Ex', 'recEMzHe6KmIwcRsC',
	'recFG2OEYlPsOpxV5', 'recPq3XcSLii8cf5E', 'recSW7M3oRtM1bqj5', 'recUpsCrJ7A9nDKn2',
	'recZdJkzGLTjC3O2S', 'recdaGAFXM9mD3GG1', 'recfrE3XwloUBcoOo', 'recg14Noho39Ila55',
	'reclwOHcFY0B5qO3P', 'recrSLeS08rqpujI8'
]);

const DAY = 86400000;

/* ---------------------------------------------------------------- fetching */

/**
 * @param {string} table
 * @param {string[]} ids
 */
async function findByIds(table, ids) {
	const { base } = await import('./db.js');
	/** @type {{ id: string, createdTime?: string, fields: Record<string, any> }[]} */
	const out = [];
	for (let i = 0; i < ids.length; i += 50) {
		const chunk = ids.slice(i, i + 50).filter((id) => /^rec[A-Za-z0-9]{14}$/.test(id));
		if (!chunk.length) continue;
		const formula = `OR(${chunk.map((id) => `RECORD_ID()='${id}'`).join(',')})`;
		const records = await base(table).select({ filterByFormula: formula }).all();
		for (const r of records) out.push({ id: r.id, createdTime: r._rawJson?.createdTime, fields: r.fields });
	}
	return out;
}

/** @param {string} userRecId */
export async function fetchWrappedRaw(userRecId) {
	const { base } = await import('./db.js');
	const user = await base('User').find(userRecId);
	const uf = user.fields;
	/** @param {string} name */
	const links = (name) => /** @type {string[]} */ (field(uf, name) || []);
	const [projects, devlogs, purchases, furniture, tamagotchi, bets] = await Promise.all([
		findByIds('Projects', links('projects')),
		findByIds('Devlogs', links('devlogs')),
		findByIds('Purchases', links('purchases')),
		findByIds('Furniture', links('furniture')),
		findByIds('Tamagotchi', links('tamagotchi')),
		findByIds('Bets', links('bets'))
	]);
	// the shop items themselves, for fresh photo links (Airtable's expire after a while)
	const itemIds = [...new Set(purchases.map((r) => (field(r.fields, 'item') || [])[0]).filter(Boolean))];
	const shopItems = await findByIds('Shop', itemIds);
	return {
		user: {
			createdTime: user._rawJson?.createdTime,
			fields: {
				username: field(uf, 'username'),
				wallVariant: field(uf, 'wallVariant'),
				maxDevlogStreak: field(uf, 'maxDevlogStreak')
			}
		},
		projects,
		devlogs,
		purchases,
		furniture,
		tamagotchi,
		bets,
		shopItems
	};
}

/* ----------------------------------------------------------------- helpers */

/**
 * Airtable field names differ in case between tables and the API, so look them up loosely.
 * @param {Record<string, any>} fields
 * @param {string} name
 */
function field(fields, name) {
	if (!fields) return undefined;
	if (name in fields) return fields[name];
	const lower = name.toLowerCase();
	const key = Object.keys(fields).find((k) => k.toLowerCase() === lower);
	return key ? fields[key] : undefined;
}

/** @param {any} v */
function num(v) {
	if (Array.isArray(v)) v = v[0];
	const n = typeof v === 'number' ? v : parseFloat(v);
	return Number.isFinite(n) ? n : 0;
}

/** @param {any} v */
function jsonList(v) {
	if (Array.isArray(v)) return v;
	if (typeof v !== 'string' || !v.trim()) return [];
	try {
		const parsed = JSON.parse(v);
		return Array.isArray(parsed) ? parsed : [];
	} catch {
		return [];
	}
}

/** @param {any} v */
function asDate(v) {
	const d = v ? new Date(v) : null;
	return d && !Number.isNaN(d.getTime()) ? d : null;
}

/** @param {Date} d */
const dayKey = (d) => d.toISOString().slice(0, 10);

/** @param {Date} d */
const fmtDate = (d) =>
	d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

/** @param {Date} d */
const fmtShort = (d) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

/** @param {string} egg */
const assetPath = (egg) => (egg ? (egg.startsWith('/') ? egg : `/${egg}`) : '/projects/sparkle_egg1.png');

/** @param {any} attachments */
function attachmentUrl(attachments) {
	const a = Array.isArray(attachments) ? attachments[0] : null;
	return a?.thumbnails?.large?.url || a?.url || null;
}

/** "a milkyway chocolate bar :D" → "milkyway chocolate bar" */
function cleanItemName(/** @type {string} */ name) {
	return String(name || 'mystery prize')
		.replace(/\s*(:D|:\)|!+)+\s*$/i, '')
		.replace(/^a\s+/i, '')
		.trim();
}

/** "flower_cushion" → "flower cushion" */
const furnitureName = (/** @type {string} */ type) =>
	type.replace(/_/g, ' ').replace(/\bbed simple\b/, 'bed').replace(/\bglitched\b/, 'glitched');

const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven'];

/**
 * Share of active explorers who logged fewer hours than `hours` (0..1).
 * @param {number} hours
 * @param {number[]} sorted every active explorer's hours, ascending
 */
function hoursPercentile(hours, sorted) {
	if (hours <= 0 || !sorted.length) return 0;
	let lo = 0;
	let hi = sorted.length;
	while (lo < hi) {
		const mid = (lo + hi) >> 1;
		if (sorted[mid] < hours) lo = mid + 1;
		else hi = mid;
	}
	return lo / sorted.length;
}

/** A warm "more than X explorers" phrase, or null when the comparison wouldn't flatter. */
function comparePhrase(/** @type {number} */ pct) {
	if (pct >= 0.99) return 'more than 99 out of 100 people';
	if (pct >= 0.95) return 'more than 19 out of 20 people';
	if (pct >= 0.9) return 'more than 9 out of 10 people';
	if (pct >= 0.75) return 'more than 3 out of 4 people';
	if (pct >= 0.66) return 'more than 2 out of 3 people';
	if (pct >= 0.5) return 'more than half of all people';
	return null;
}

function daysPhrase(/** @type {number} */ hours) {
	if (hours >= 336) return `${Math.floor(hours / 168)} whole weeks`;
	if (hours >= 168) return 'more than a whole week';
	if (hours >= 48) return `${NUMBER_WORDS[Math.floor(hours / 24)]} whole days`;
	if (hours >= 24) return 'a whole day';
	return null;
}

/* ---------------------------------------------------------------- building */

/**
 * @param {Awaited<ReturnType<typeof fetchWrappedRaw>>} raw
 * @param {import('./wrapped-stats.js').ProgramStats} stats
 */
export function buildWrapped(raw, stats) {
	const { totals: TOTALS, bets: BETS } = stats;
	/** @type {Record<string, number>} */
	const FURNITURE_COUNTS = stats.furnitureCounts;
	/** @type {Record<string, number>} */
	const WALLPAPER_COUNTS = stats.wallpapers;
	/** @type {Record<string, number>} */
	const SHOP_BOUGHT = stats.shopBought;
	const shopPhotos = new Map(raw.shopItems.map((r) => [r.id, attachmentUrl(field(r.fields, 'image'))]));

	const uf = raw.user.fields;
	const username = field(uf, 'username') || 'explorer';
	const joined = asDate(raw.user.createdTime) || new Date('2025-10-01T00:00:00Z');
	const end = new Date(`${PROGRAM_END}T00:00:00Z`);
	const nights = Math.max(1, Math.round((end.getTime() - joined.getTime()) / DAY));

	/* projects */
	const projects = raw.projects
		.map((p) => {
			const f = p.fields;
			const total = num(field(f, 'totalHours'));
			const art = num(field(f, 'artHours'));
			const code = num(field(f, 'hackatimeHours'));
			const hours = total || code + art;
			const shipped =
				(field(f, 'ysws_project_submission') || []).length > 0 || field(f, 'status') === 'submitted';
			return {
				id: p.id,
				name: String(field(f, 'projectname') || 'untitled game'),
				description: String(field(f, 'description') || ''),
				egg: assetPath(field(f, 'egg')),
				image: attachmentUrl(field(f, 'image')),
				hours,
				art: Math.min(art, hours),
				shipped,
				stellarships: num(field(f, 'stellarShipResult'))
			};
		})
		.sort((a, b) => Number(b.shipped) - Number(a.shipped) || b.hours - a.hours);

	const shippedCount = projects.filter((p) => p.shipped).length;
	const totalHours = projects.reduce((s, p) => s + p.hours, 0);
	const artHours = projects.reduce((s, p) => s + p.art, 0);
	const pct = hoursPercentile(totalHours, stats.activeHours);

	/* devlogs */
	const devlogs = raw.devlogs
		.map((d) => {
			const f = d.fields;
			const created = asDate(field(f, 'created') || field(f, 'createdTime') || d.createdTime);
			const projectIds = field(f, 'projects') || String(field(f, 'projectIds') || '').split(',');
			return { created, likes: jsonList(field(f, 'likes')).length, projectIds };
		})
		.filter((d) => d.created);

	/* top project */
	const topRaw = projects.slice().sort((a, b) => b.hours - a.hours)[0];
	const top =
		topRaw && topRaw.hours > 0
			? {
					name: topRaw.name,
					description: topRaw.description.length > 70 ? `${topRaw.description.slice(0, 67)}…` : topRaw.description,
					egg: topRaw.egg,
					image: topRaw.image,
					hours: Math.round(topRaw.hours),
					shipped: topRaw.shipped,
					stellarships: topRaw.stellarships,
					likes: devlogs
						.filter((d) => d.projectIds.includes(topRaw.id))
						.reduce((s, d) => s + d.likes, 0)
				}
			: null;

	/* tamagotchi event */
	const tStart = new Date(`${TAMAGOTCHI_START}T00:00:00Z`);
	const tEnd = new Date(`${TAMAGOTCHI_END}T00:00:00Z`);
	const eventDays = Math.round((tEnd.getTime() - tStart.getTime()) / DAY) + 1;
	const eventLogs = devlogs.filter(
		(d) => d.created && d.created >= tStart && d.created.getTime() < tEnd.getTime() + DAY
	);
	const loggedDays = new Set(eventLogs.map((d) => dayKey(/** @type {Date} */ (d.created))));
	/** longest run of consecutive days with a devlog */
	let bestRun = { start: -1, len: 0 };
	let run = 0;
	for (let i = 0; i < eventDays; i++) {
		const key = dayKey(new Date(tStart.getTime() + i * DAY));
		run = loggedDays.has(key) ? run + 1 : 0;
		if (run > bestRun.len) bestRun = { start: i - run + 1, len: run };
	}
	const calendar = Array.from({ length: eventDays }, (_, i) => {
		const key = dayKey(new Date(tStart.getTime() + i * DAY));
		if (bestRun.len > 1 && i >= bestRun.start && i < bestRun.start + bestRun.len) return 'run';
		return loggedDays.has(key) ? 'on' : '';
	});
	const pet = raw.tamagotchi[0];
	const tamagotchi =
		pet || eventLogs.length
			? {
					petName: String(field(pet?.fields || {}, 'name') || 'your pet').trim(),
					devlogs: eventLogs.length,
					streak: bestRun.len,
					calendar,
					from: fmtShort(tStart),
					to: fmtShort(tEnd),
					pairs: TOTALS.tamagotchiPairs
				}
			: null;

	/* room */
	const placed = raw.furniture
		.map((r) => {
			const f = r.fields;
			const type = String(field(f, 'type') || '');
			const pos = String(field(f, 'position') || 'inventory');
			if (!type || pos === 'inventory') return null;
			const [x, y, flipped, layer] = pos.split(',');
			let author = null;
			if (type === 'sticky_note') {
				try {
					author = JSON.parse(field(f, 'data') || '{}').author || null;
				} catch {
					author = null;
				}
			}
			return {
				type,
				x: parseFloat(x) || 0,
				y: parseFloat(y) || 0,
				flipped: flipped === '1',
				layer: parseInt(layer) || 0,
				author
			};
		})
		.filter((v) => v !== null);
	const things = placed.filter((p) => p.type !== 'sticky_note');
	const stickies = placed.filter((p) => p.type === 'sticky_note');
	const rarest = things
		.filter((p) => FURNITURE_COUNTS[p.type])
		.sort(
			(a, b) =>
				FURNITURE_COUNTS[a.type] -
				FURNITURE_COUNTS[b.type]
		)[0];
	const wall = String(field(uf, 'wallVariant') || 'default');
	const room =
		placed.length > 0
			? {
					wall,
					wallCount: WALLPAPER_COUNTS[wall] || null,
					items: placed.map(({ author, ...p }) => p),
					things: things.length,
					stickyNotes: stickies.length,
					stickyAuthors: new Set(stickies.map((s) => s.author).filter(Boolean)).size,
					rarest: rarest
						? {
								name: furnitureName(rarest.type),
								count: FURNITURE_COUNTS[rarest.type]
							}
						: null
				}
			: null;

	/* shop haul */
	/** @type {Map<string, any>} */
	const haul = new Map();
	for (const r of raw.purchases) {
		const f = r.fields;
		const itemId = (field(f, 'item') || [])[0];
		if (!itemId) continue;
		const name = cleanItemName((field(f, 'name_of_item') || [])[0]);
		const row = haul.get(itemId) || {
			name,
			qty: 0,
			coins: 0,
			stellarships: 0,
			photo: shopPhotos.get(itemId) || null,
			cutout: CUTOUT_ITEMS.has(itemId),
			bought: SHOP_BOUGHT[itemId] || null
		};
		row.qty += 1;
		row.coins += num(field(f, 'coins_price'));
		row.stellarships += num(field(f, 'stellarships_price'));
		haul.set(itemId, row);
	}
	const prizes = [...haul.values()]
		.filter((p) => p.name.toLowerCase() !== 'nothing')
		.map((p) => ({
			name: p.name,
			qty: p.qty,
			coins: p.coins,
			stellarships: p.stellarships,
			photo: p.photo,
			cutout: p.photo ? p.cutout : true,
			bought: p.bought
		}))
		.sort((a, b) => b.coins - a.coins);
	const rarestPrize = prizes.filter((p) => p.bought).sort((a, b) => a.bought - b.bought)[0] || null;
	const shop = prizes.length
		? {
				prizes,
				count: prizes.reduce((s, p) => s + p.qty, 0),
				totalCoins: prizes.reduce((s, p) => s + p.coins, 0),
				rarest: rarestPrize ? { name: rarestPrize.name, bought: rarestPrize.bought } : null
			}
		: null;

	/* mimo's casino */
	const wagers = (raw.bets || [])
		.map((/** @type {any} */ r) => {
			const f = r.fields;
			const status = String(field(f, 'status') || '');
			const amount = num(field(f, 'betAmount'));
			const multiplier = num(field(f, 'multiplier')) || 1;
			const goal = num(field(f, 'hoursGoal'));
			const worked = Math.round(num(field(f, 'hoursWorked')) * 10) / 10;
			// "expired" means the goal was hit but the coins were never claimed
			const won = status === 'won' || status === 'claimed';
			const hit = won || status === 'expired';
			const payout = won ? num(field(f, 'coinsEarned')) || Math.round(amount * multiplier) : 0;
			const start = new Date(field(f, 'startDate'));
			return { amount, multiplier, goal, worked, won, hit, payout, start };
		})
		.filter((b) => b.amount > 0 && b.goal > 0);
	const featured =
		[...wagers].filter((b) => b.won).sort((a, b) => b.payout - a.payout)[0] ||
		[...wagers].sort((a, b) => b.worked / b.goal - a.worked / a.goal)[0];
	const bets = wagers.length
		? {
				count: wagers.length,
				won: wagers.filter((b) => b.hit).length,
				/** coins gained (or lost) against Mimo overall */
				net: Math.round(wagers.reduce((s, b) => s + b.payout - b.amount, 0)),
				openingNight: wagers.some((b) => !isNaN(+b.start) && b.start.toISOString().slice(0, 10) === BETS.opened),
				slip: {
					amount: featured.amount,
					goal: featured.goal,
					worked: featured.worked,
					hit: featured.hit,
					won: featured.won,
					profit: Math.round(featured.payout - featured.amount)
				},
				house: { bets: BETS.bets, mimoNet: BETS.mimoNet }
			}
		: null;

	/* all of us */
	const together = {
		hours: TOTALS.hours,
		explorers: TOTALS.activeExplorers,
		gamesShipped: TOTALS.gamesShipped,
		/** where the gold dot sits among the explorers, by hours */
		meIndex: totalHours > 0 ? Math.round(pct * (TOTALS.activeExplorers - 1)) : null,
		yourShipped: shippedCount
	};

	const streak = Math.max(bestRun.len, num(field(uf, 'maxDevlogStreak')));

	return {
		username,
		joined: fmtDate(joined),
		joinedMonth: joined.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }).toUpperCase(),
		ended: fmtDate(end),
		endedMonth: end.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }).toUpperCase(),
		nights,
		eggs: projects.length
			? {
					total: projects.length,
					shipped: shippedCount,
					shown: projects.slice(0, 6).map((p) => ({ egg: p.egg, shipped: p.shipped, name: p.name }))
				}
			: null,
		hours:
			totalHours > 0
				? {
						total: Math.round(totalHours),
						code: Math.round(totalHours - artHours),
						art: Math.round(artHours),
						days: daysPhrase(totalHours),
						compare: comparePhrase(pct)
					}
				: null,
		top,
		tamagotchi,
		room,
		shop,
		bets,
		together,
		pass: {
			hours: Math.round(totalHours),
			shipped: shippedCount,
			devlogs: devlogs.length,
			streak,
			roomThings: things.length,
			prizes: shop ? shop.count : 0
		}
	};
}

/** @typedef {ReturnType<typeof buildWrapped>} Wrapped */
