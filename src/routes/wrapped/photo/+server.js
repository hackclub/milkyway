import { error } from '@sveltejs/kit';

/**
 * Same-origin copy of an Airtable attachment, so "Save image" on Milkyway Wrapped can read
 * the top project photo (the page's CSP only lets the browser fetch from this site).
 * Only Airtable's attachment host is allowed, and only for signed-in users.
 */
const MAX_BYTES = 8 * 1024 * 1024;

export async function GET({ url, locals, fetch }) {
	if (!locals.user) throw error(401, 'sign in first');

	let target;
	try {
		target = new URL(url.searchParams.get('u') || '');
	} catch {
		throw error(400, 'bad url');
	}
	if (target.protocol !== 'https:' || !target.hostname.endsWith('.airtableusercontent.com')) {
		throw error(400, 'not an Airtable attachment');
	}

	const res = await fetch(target, { redirect: 'error' });
	if (!res.ok) throw error(502, 'could not load the photo');
	const type = res.headers.get('content-type') || '';
	if (!type.startsWith('image/')) throw error(502, 'not an image');
	const body = await res.arrayBuffer();
	if (body.byteLength > MAX_BYTES) throw error(502, 'photo too large');

	return new Response(body, {
		headers: {
			'content-type': type,
			// Airtable links expire after about an hour, so don't keep it longer than that
			'cache-control': 'private, max-age=1800'
		}
	});
}
