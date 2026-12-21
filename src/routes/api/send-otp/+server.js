// go to airtable
// put in email, generate token, generate otp

import { json } from '@sveltejs/kit';
import { createOTPRecord } from '$lib/server/auth.js';
import {
	isValidEmail,
	checkRateLimit,
	getRealClientIP,
	sanitizeErrorMessage
} from '$lib/server/security.js';

export async function POST({ request }) {
	const { email, referrer, utm_source } = await request.json();

	// Input validation
	if (!email) return json({ error: 'Email required' }, { status: 400 });

	if (!isValidEmail(email)) {
		return json({ error: 'Invalid email format' }, { status: 400 });
	}

	const ipAddress = getRealClientIP(request);
	if (
		!checkRateLimit(`send-otp:ip:${ipAddress}`, 5, 60000) ||
		!checkRateLimit(`send-otp:email:${email.toLowerCase()}`, 5, 15 * 60000)
	) {
		return json({ error: 'Too many requests. Please try again later.' }, { status: 429 });
	}

	try {
		await createOTPRecord(email, referrer, ipAddress, utm_source);
		return json({ success: true }); // success!!
	} catch (err) {
		console.error('Airtable error:', err);
		const errorMessage = sanitizeErrorMessage(
			err instanceof Error ? err : new Error(String(err)),
			'Failed to create OTP record'
		);

		// return json with failure
		return json(
			{
				success: false,
				error: { message: errorMessage }
			},
			{ status: 500 }
		);
	}
}
