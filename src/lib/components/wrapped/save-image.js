/**
 * Save a DOM element as a PNG without extra dependencies: copy it with every computed style
 * inlined, swap images and fonts for data URLs, wrap it in an SVG <foreignObject>, and draw
 * that onto a canvas. Pseudo-elements aren't copied, so the share card uses real elements.
 */

/** @param {string} url */
async function toDataUrl(url) {
	if (url.startsWith('data:')) return url;
	// the page may only fetch from this site, so photos hosted elsewhere go through /wrapped/photo
	if (new URL(url, location.href).origin !== location.origin) {
		url = `/wrapped/photo?u=${encodeURIComponent(url)}`;
	}
	const res = await fetch(url);
	if (!res.ok) throw new Error(`could not load ${url}`);
	const blob = await res.blob();
	return await new Promise((resolve, reject) => {
		const fr = new FileReader();
		fr.onload = () => resolve(/** @type {string} */ (fr.result));
		fr.onerror = reject;
		fr.readAsDataURL(blob);
	});
}

/**
 * @param {Element} src
 * @param {Element} dst
 */
function inlineStyles(src, dst) {
	const cs = getComputedStyle(src);
	let style = '';
	for (let i = 0; i < cs.length; i++) {
		const prop = cs[i];
		style += `${prop}:${cs.getPropertyValue(prop)};`;
	}
	dst.setAttribute('style', style);
	dst.removeAttribute('class');
	for (let i = 0; i < src.children.length; i++) inlineStyles(src.children[i], dst.children[i]);
}

/**
 * @param {HTMLElement} el
 * @param {{ filename?: string, padding?: number, background?: string, scale?: number }} [opts]
 */
export async function saveElementAsPng(el, opts = {}) {
	const { filename = 'milkyway-wrapped.png', padding = 24, background = '#0e1530', scale = 3 } = opts;
	const rect = el.getBoundingClientRect();
	// measure at the element's own (unscaled) size, ignoring any transform on its parents
	const w = el.offsetWidth;
	const h = el.offsetHeight;
	if (!w || !h || !rect.width) throw new Error('nothing to capture');

	const clone = /** @type {HTMLElement} */ (el.cloneNode(true));
	inlineStyles(el, clone);

	await Promise.all(
		[...clone.querySelectorAll('img')].map(async (img, i) => {
			const original = el.querySelectorAll('img')[i];
			try {
				img.setAttribute('src', await toDataUrl(original.currentSrc || original.src));
				img.removeAttribute('srcset');
			} catch {
				// an image we can't read (e.g. a cross-origin photo) is left out rather than failing the save
				img.remove();
			}
		})
	);
	const withBg = [clone, ...clone.querySelectorAll('*')].filter((n) =>
		/url\(/.test(/** @type {HTMLElement} */ (n).style.backgroundImage)
	);
	await Promise.all(
		withBg.map(async (n) => {
			const node = /** @type {HTMLElement} */ (n);
			const m = node.style.backgroundImage.match(/url\(["']?([^"')]+)["']?\)/);
			if (m) node.style.backgroundImage = `url("${await toDataUrl(m[1])}")`;
		})
	);

	const [regular, bold] = await Promise.all([
		toDataUrl('/fonts/FuturaLT.woff'),
		toDataUrl('/fonts/FuturaLT-Bold.woff')
	]);
	const fonts = `@font-face{font-family:"Futura";src:url("${regular}") format("woff");font-weight:400 500;}
@font-face{font-family:"Futura";src:url("${bold}") format("woff");font-weight:600 900;}`;

	const W = w + padding * 2;
	const H = h + padding * 2;
	const wrapper = document.createElement('div');
	wrapper.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
	wrapper.setAttribute('style', `width:${W}px;height:${H}px;padding:${padding}px;box-sizing:border-box;background:${background};`);
	const styleEl = document.createElement('style');
	styleEl.textContent = fonts;
	wrapper.appendChild(styleEl);
	clone.style.margin = '0';
	clone.style.transform = 'none';
	wrapper.appendChild(clone);

	const xhtml = new XMLSerializer().serializeToString(wrapper);
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><foreignObject width="100%" height="100%">${xhtml}</foreignObject></svg>`;
	const img = new Image();
	img.decoding = 'sync';
	await new Promise((resolve, reject) => {
		img.onload = resolve;
		img.onerror = reject;
		img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
	});
	// give the embedded fonts a moment to apply inside the SVG image
	await new Promise((r) => setTimeout(r, 120));

	const canvas = document.createElement('canvas');
	canvas.width = W * scale;
	canvas.height = H * scale;
	const ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
	ctx.scale(scale, scale);
	ctx.drawImage(img, 0, 0, W, H);

	const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
	if (!blob) throw new Error('could not encode image');
	const a = document.createElement('a');
	a.href = URL.createObjectURL(blob);
	a.download = filename;
	document.body.appendChild(a);
	a.click();
	a.remove();
	setTimeout(() => URL.revokeObjectURL(a.href), 4000);
	return blob;
}
