import Airtable from 'airtable';

/** @type {Airtable.Base | undefined} */
let instance;

/**
 * @param {string} table
 * @returns {import('airtable').Table<any>}
 */
export function base(table) {
	if (!instance) {
		const AIRTABLE_KEY = process.env.AIRTABLE_API_KEY;
		const AIRTABLE_BASE = process.env.AIRTABLE_BASE_ID;
		if (!AIRTABLE_KEY || !AIRTABLE_BASE) {
			throw new Error('Missing required Airtable environment variables');
		}
		instance = new Airtable({ apiKey: AIRTABLE_KEY }).base(AIRTABLE_BASE);
	}
	return instance(table);
}
