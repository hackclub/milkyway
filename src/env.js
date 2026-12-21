import { defineEnvVars } from '@sveltejs/kit/env';

export const variables = defineEnvVars({
	PUBLIC_SHOW_BLACKHOLE: { public: true, schema: (value) => value === 'true' }
});
