<script>
	import { onMount } from 'svelte';
	import MiniRoom from '$lib/components/wrapped/MiniRoom.svelte';
	import { saveElementAsPng } from '$lib/components/wrapped/save-image.js';

	let { data } = $props();
	/** each card is only shown when its section exists, so treat sections as present */
	const w = $derived(/** @type {any} */ (data.wrapped));

	/* ------------------------------------------------------------ the story */

	/** cards in order; each one only shows up when there's something to say */
	const cards = $derived(
		[
			{ id: 'intro', ms: 6000 },
			w.eggs && { id: 'eggs', ms: 6500 },
			w.hours && { id: 'hours', ms: 7000 },
			w.top && { id: 'top', ms: 7000 },
			w.tamagotchi && { id: 'tamagotchi', ms: 8000 },
			w.room && { id: 'room', ms: 8000 },
			w.shop && { id: 'shop', ms: 8500 },
			w.bets && { id: 'bets', ms: 8000 },
			{ id: 'together', ms: 7500 },
			{ id: 'share', ms: 0 }
		].filter((c) => !!c)
	);

	let index = $state(0);
	let progress = $state(0);
	let paused = $state(false);
	const current = $derived(/** @type {{ id: string, ms: number }} */ (cards[index]));

	function go(/** @type {number} */ i) {
		index = Math.max(0, Math.min(cards.length - 1, i));
		progress = 0;
	}
	const next = () => index < cards.length - 1 && go(index + 1);
	const prev = () => go(index - 1);

	onMount(() => {
		// ?card=room jumps straight to a card (handy for sharing a moment)
		const params = new URLSearchParams(location.search);
		const start = cards.findIndex((c) => c.id === params.get('card'));
		if (start > 0) go(start);
		let last = performance.now();
		let raf = 0;
		const tick = (/** @type {number} */ now) => {
			const dt = now - last;
			last = now;
			const ms = current?.ms || 0;
			if (ms && !paused && !document.hidden) {
				progress = Math.min(1, progress + dt / ms);
				if (progress >= 1) next();
			}
			raf = requestAnimationFrame(tick);
		};
		raf = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(raf);
	});

	/* tap left/right to move, hold to pause */
	let holdTimer = 0;
	let held = false;
	function down() {
		held = false;
		clearTimeout(holdTimer);
		holdTimer = window.setTimeout(() => {
			held = true;
			paused = true;
		}, 220);
	}
	function up(/** @type {PointerEvent} */ e) {
		clearTimeout(holdTimer);
		if (held) {
			paused = false;
			return;
		}
		const box = /** @type {HTMLElement} */ (e.currentTarget).getBoundingClientRect();
		if (e.clientX - box.left < box.width * 0.3) prev();
		else next();
	}
	function key(/** @type {KeyboardEvent} */ e) {
		if (e.key === 'ArrowRight' || e.key === ' ') {
			e.preventDefault();
			next();
		} else if (e.key === 'ArrowLeft') prev();
	}

	/* the 270x480 card is designed at phone size and scaled to fit the screen */
	let vw = $state(390);
	let vh = $state(844);
	const scale = $derived(Math.min(vw / 270, (vh - 76) / 480, 2.2));

	/* ------------------------------------------------------------ card bits */

	const fmt = (/** @type {number} */ n) => n.toLocaleString('en-US');
	const plural = (/** @type {number} */ n, /** @type {string} */ one, many = `${one}s`) => (n === 1 ? one : many);

	const RING = 2 * Math.PI * 70;
	const ring = $derived.by(() => {
		const { total, art } = w.hours || { total: 0, art: 0 };
		const artFrac = total ? art / total : 0;
		const gap = artFrac > 0.02 && artFrac < 0.98 ? 12 : 0;
		return {
			code: Math.max(0, RING * (1 - artFrac) - gap),
			art: Math.max(0, RING * artFrac - gap),
			artRotate: (1 - artFrac) * 360
		};
	});

	const eggLine = $derived.by(() => {
		if (!w.eggs) return '';
		const left = w.eggs.total - w.eggs.shipped;
		if (left === 0) return 'You finished every project you started! Impressive!';
		if (w.eggs.shipped === 0) return "you didn't ship any projects this time around :( don't let that discourage you!";
		return `You shipped ${w.eggs.shipped} ${plural(w.eggs.shipped, 'project')}! yay`;
	});

	const shopLine = $derived.by(() => {
		const r = w.shop?.rarest;
		if (!r) return 'Every one of them earned with your own hours';
		const mine = w.shop.prizes.find((/** @type {any} */ p) => p.name === r.name)?.qty || 1;
		if (r.bought > 60) return `You and ${fmt(r.bought - mine)} others treated yourselves to the ${r.name}`;
		if (mine > 1) return `The ${r.name}? Only ${r.bought} were ever claimed, and ${mine} of them were yours!`;
		return `Your ${r.name} is one of only ${r.bought} ever claimed!`;
	});

	const betLine = $derived.by(() => {
		const b = w.bets;
		if (!b) return '';
		if (b.count === 1) {
			const s = b.slip;
			if (s.won) return `You beat Mimo and walked away ${fmt(s.profit)} coins richer`;
			if (s.hit) return `You hit your goal! The coins slipped away unclaimed, but the hours are all yours ✦`;
			return `You got to ${s.worked} hours. Mimo won but you still walked away with the hours`;
		}
		if (b.net > 0) return `You beat Mimo ${b.won} of ${b.count} times and came out ${fmt(b.net)} coins ahead 💵`;
		if (b.won > 0) return `You beat Mimo ${b.won} of ${b.count} times.`;
		return '';
	});

	const RECEIPT_ROWS = 5;

	/* ------------------------------------------------------------ sharing */

	/** @type {HTMLElement | undefined} */
	let passEl = $state();
	let saving = $state(false);
	let saveError = $state('');
	async function saveImage() {
		if (!passEl || saving) return;
		saving = true;
		saveError = '';
		try {
			await saveElementAsPng(passEl, { filename: `milkyway-wrapped-${w.username}.png`, background: '#1b2752' });
		} catch (e) {
			console.error(e);
			saveError = "Couldn't save the image here. A screenshot works too!";
		} finally {
			saving = false;
		}
	}
</script>

<svelte:head>
	<title>Your Milkyway Wrapped</title>
</svelte:head>

<svelte:window bind:innerWidth={vw} bind:innerHeight={vh} onkeydown={key} />

<main class="wrapped">
	<a class="close" href="/home" aria-label="Back to home">✕</a>

	<div class="frame" style:width="{270 * scale}px" style:height="{480 * scale}px">
		<div class="scaler" style:transform="scale({scale})">
			<div
				class="card"
				class:intro-card={current.id === 'intro'}
				class:share-bg={current.id === 'share'}
				class:casino-bg={current.id === 'bets'}
				role="button"
				tabindex="0"
				aria-label="Next card"
				onpointerdown={down}
				onpointerup={up}
				onpointercancel={() => {
					clearTimeout(holdTimer);
					paused = false;
				}}
				oncontextmenu={(e) => e.preventDefault()}
			>
				<div class="bars">
					{#each cards as c, i}
						<span><i style:width="{i < index ? 100 : i === index ? progress * 100 : 0}%"></i></span>
					{/each}
				</div>

				{#key index}
					{#if current.id === 'intro'}
						<img class="hero-art" src="/wrapped/milkyway-lettering.png" alt="Hack Club Milkyway" />
						<div class="content intro">
							<div class="hello">Hey {w.username}!</div>
							<p>You joined on <span class="hl nw">{w.joined}</span>.</p>
							<p class="tight"><span class="hl">{w.nights} days</span> later</p>
							<div class="tap">tap to begin</div>
						</div>
					{:else if current.id === 'eggs'}
						<div class="content">
							{#if w.eggs.shipped > 0}
								<div class="big">{w.eggs.shipped}<small> / {w.eggs.total}</small></div>
								<h2>{plural(w.eggs.total, 'game')} you finished and shipped</h2>
							{:else}
								<div class="big">{w.eggs.total}</div>
								<h2>{plural(w.eggs.total, 'game')} you started</h2>
							{/if}
							<div class="eggs" class:many={w.eggs.shown.length > 3}>
								{#each w.eggs.shown as egg, i}
									<img
										class:unshipped={!egg.shipped}
										src={egg.egg}
										alt={egg.name}
										title={egg.name}
										style:animation-delay="{0.15 + i * 0.12}s"
									/>
								{/each}
							</div>
							<div class="spacer"></div>
							<div class="mimi">
								<img src="/mimi.png" alt="" />
								<div class="bubble">{eggLine}</div>
							</div>
						</div>
					{:else if current.id === 'hours'}
						<div class="content">
							<div class="ring">
								<svg width="170" height="170" viewBox="0 0 170 170">
									<circle cx="85" cy="85" r="70" fill="none" stroke="rgba(251,242,191,.12)" stroke-width="14" />
									{#if ring.code > 0}
										<circle class="arc" cx="85" cy="85" r="70" fill="none" stroke="#73ace0" stroke-width="14"
											stroke-linecap="round" style:stroke-dasharray="{ring.code} {RING}" />
									{/if}
									{#if ring.art > 0}
										<circle class="arc" cx="85" cy="85" r="70" fill="none" stroke="#f7c881" stroke-width="14"
											stroke-linecap="round" transform="rotate({ring.artRotate} 85 85)"
											style:stroke-dasharray="{ring.art} {RING}" style:animation-delay=".4s" />
									{/if}
								</svg>
								<div class="center"><b>{fmt(w.hours.total)}</b><small>hours</small></div>
							</div>
							<div class="legend">
								{#if w.hours.code > 0}<span><i style="background:#73ace0"></i>{fmt(w.hours.code)}h code</span>{/if}
								{#if w.hours.art > 0}<span><i style="background:#f7c881"></i>{fmt(w.hours.art)}h art</span>{/if}
							</div>
							<div class="spacer"></div>
							<p>
								You spent {fmt(w.hours.total)} {plural(w.hours.total, 'hour')} on your keyboard{w.hours.art > 0
									? ' and your (digital) brush making awesome games!'
									: '.'}
								{#if w.hours.days}That's <span class="hl">{w.hours.days}</span>{w.hours.compare ? `, ${w.hours.compare}!` : '!'}
								{:else if w.hours.compare}That's {w.hours.compare}!{/if}
							</p>
						</div>
					{:else if current.id === 'top'}
						<div class="content">
							<div class="polaroid">
								<div class="shot" class:photo={!!w.top.image}>
									{#if w.top.image}
										<img
											src={w.top.image}
											alt=""
											onerror={(e) => {
												const img = /** @type {HTMLImageElement} */ (e.currentTarget);
												img.src = w.top.egg;
												img.parentElement?.classList.remove('photo');
											}}
										/>
									{:else}
										<img src={w.top.egg} alt="" />
									{/if}
								</div>
								<b>{w.top.name}</b>
								<span>{w.top.description || (w.top.shipped ? 'shipped ✦' : 'your biggest project')}</span>
							</div>
							<div class="chips">
								<span class="chip">⏱ {fmt(w.top.hours)} {plural(w.top.hours, 'hour')}</span>
								{#if w.top.stellarships > 0}
									<span class="chip"><img src="/stellarship.png" alt="" />{w.top.stellarships} {plural(w.top.stellarships, 'stellarship')}</span>
								{/if}
								{#if w.top.likes > 0}
									<span class="chip">♥ {w.top.likes} devlog {plural(w.top.likes, 'like')}</span>
								{/if}
							</div>
							<div class="spacer"></div>
							<p>
								You poured <span class="hl">{fmt(w.top.hours)} {plural(w.top.hours, 'hour')}</span> into {w.top.name}{w.top.likes >= 5
									? ', and people liked it'
									: w.top.shipped
										? ', and shipped it!'
										: '.'}
							</p>
						</div>
					{:else if current.id === 'tamagotchi'}
						{@const t = w.tamagotchi}
						<div class="content">
							<div class="big">{t.devlogs}</div>
							<h2>Tamagotchi {plural(t.devlogs, 'devlog')}</h2>
							<div class="pet">
								<img src="/tamagotchi/mimi-happy.png" alt="" />
								<p>You and <span class="hl">{t.petName}</span> were one of {fmt(t.pairs)} pairs.</p>
							</div>
							<div class="cal">
								<div class="cal-grid">
									{#each t.calendar as day, i}
										<i class={day} style:animation-delay="{0.2 + i * 0.012}s"></i>
									{/each}
								</div>
								<div class="cal-ends"><span>{t.from}</span><span>{t.to}</span></div>
							</div>
							<div class="spacer"></div>
							<p>
								{#if t.streak >= 2}
									You showed up <span class="hl">{t.streak} days in a row</span>. {t.petName} is proud of you
								{:else if t.devlogs > 0}
									Every devlog made {t.petName} a little happier :D
								{:else}
									{t.petName} was happy just to have you around.
								{/if}
							</p>
						</div>
					{:else if current.id === 'room'}
						{@const r = w.room}
						<div class="content">
							<h2 class="flush">
								{#if r.things > 0}<span class="hl">{r.things} {plural(r.things, 'thing')}</span> in your room
								{:else}Your room{/if}
							</h2>
							<MiniRoom wall={r.wall} items={r.items} width={204} />
							{#if r.rarest}
								<p>Your <span class="hl">{r.rarest.name}</span> was one of {r.rarest.count <= 120 ? 'only ' : ''}{r.rarest.count} in Milkyway. Very stylish :O</p>
							{/if}
							<div class="spacer"></div>
							{#if r.stickyNotes > 0}
								<p>
									{#if r.stickyAuthors > 1}<span class="hl">{r.stickyAuthors} friends</span> left you <span class="nw">{r.stickyNotes} sticky notes 💌</span>
									{:else}A visitor left you <span class="nw">{r.stickyNotes === 1 ? 'a sticky note' : `${r.stickyNotes} sticky notes`} 💌</span>{/if}
								</p>
							{:else if r.wall !== 'default' && r.wallCount}
								<p>Only {r.wallCount} people picked the <span class="hl">{r.wall}</span> wallpaper, just like you.</p>
							{/if}
						</div>
					{:else if current.id === 'shop'}
						{@const s = w.shop}
						<div class="content">
							<h2 class="flush">You turned your hours into <span class="hl">{s.count} real {plural(s.count, 'prize')}</span></h2>
							<div class="spacer"></div>
							<div class="receipt-wrap">
								<div class="receipt">
									{#each s.prizes.slice(0, RECEIPT_ROWS) as p}
										<div class="r-row">
											{#if p.photo}
												<img class="ph" class:cover={!p.cutout} src={p.photo} alt="" />
											{:else}
												<i>🎁</i>
											{/if}
											<span>{p.name}{p.qty > 1 ? ` ×${p.qty}` : ''}</span>
											<b>{fmt(p.coins)}</b>
										</div>
									{/each}
									{#if s.prizes.length > RECEIPT_ROWS}
										<div class="r-more">+ {s.prizes.length - RECEIPT_ROWS} more</div>
									{/if}
									<div class="r-total"><span>total</span><b><img src="/coin.png" alt="" />{fmt(s.totalCoins)}</b></div>
								</div>
							</div>
							<p>{shopLine}</p>
						</div>
					{:else if current.id === 'bets'}
						{@const b = w.bets}
						{@const s = b.slip}
						<div class="content">
							<img class="casino-sign" src="/bet/mimocasino.png" alt="Mimo Casino" />
							<h2 class="flush">
								{#if b.count === 1}You took Mimo's bet{:else}You placed <span class="hl">{b.count} bets</span> with Mimo{/if}
							</h2>
							<div class="slip-wrap">
								<div class="slip">
									<div class="slip-top">
										<b class="slip-coins"><img src="/coin.png" alt="" />{fmt(s.amount)}</b>
										<div class="stamp" class:win={s.hit}>
											{#if s.won}won{:else if s.hit}hit!{:else}lost{/if}
										</div>
									</div>
									<div class="slip-bar">
										<i style:width="{Math.min(100, (s.worked / s.goal) * 100)}%"></i>
									</div>
									<div class="slip-hours"><b>{s.worked}</b> of {s.goal} hours</div>
								</div>
								<img class="mimo" src="/bet/mimo.png" alt="Mimo" />
							</div>
							{#if betLine}<p>{betLine}</p>{/if}
							<div class="spacer"></div>
							<p class="small">
								Across {fmt(b.house.bets)} bets, Mimo finished just <span class="nw">{fmt(b.house.mimoNet)} coins ahead.</span> Close game!
							</p>
						</div>
					{:else if current.id === 'together'}
						{@const g = w.together}
						<div class="content">
							<div class="big mid">{fmt(g.hours)}</div>
							<h2>hours</h2>
							<div class="crowd">
								{#each { length: g.explorers } as _, i}
									<i class:me={i === g.meIndex}></i>
								{/each}
							</div>
							<p>
								You were one of <span class="hl">{fmt(g.explorers)} people</span> who made something
							</p>
							<div class="spacer"></div>
							<p>
								Together we shipped <span class="hl">{fmt(g.gamesShipped)} games</span>{g.yourShipped > 0
									? `, and ${g.yourShipped} of them ${g.yourShipped === 1 ? 'was' : 'were'} yours`
									: ''}
							</p>
						</div>
					{:else if current.id === 'share'}
						{@const p = w.pass}
						<div class="recap" bind:this={passEl}>
							<img class="recap-logo" src="/wrapped/milkyway-lettering.png" alt="Hack Club Milkyway" />
							<div class="recap-who">@{w.username} · 2025–26</div>
							<div class="recap-hero"><b>{fmt(p.hours)}</b><span>{plural(p.hours, 'hour')} of making</span></div>
							<div class="recap-grid">
								<div><b>{p.shipped}</b><small>shipped</small></div>
								<div><b>{p.devlogs}</b><small>{plural(p.devlogs, 'devlog')}</small></div>
								<div><b>{p.streak}</b><small>day streak</small></div>
								<div><b>{w.nights}</b><small>days</small></div>
								<div><b>{p.roomThings}</b><small>furniture</small></div>
								<div><b>{p.prizes}</b><small>{plural(p.prizes, 'prize')}</small></div>
							</div>
							{#if w.top}
								<div class="recap-top">
									{#if w.top.image}
										<img
											class="recap-shot"
											src={w.top.image}
											alt=""
											onerror={(e) => /** @type {HTMLElement} */ (e.currentTarget).remove()}
										/>
									{/if}
									<div>
										<small>top project</small>
										<b><img class="recap-pet" src={w.top.egg} alt="" />{w.top.name}</b>
									</div>
								</div>
							{/if}
						</div>
					{/if}
				{/key}
			</div>
		</div>
	</div>

	<div class="below">
		{#if current.id === 'share'}
			<div class="btns">
				<button class="btn" onclick={saveImage} disabled={saving}>{saving ? 'Saving…' : '⬇ Save image'}</button>
				<button class="btn alt" onclick={() => go(0)}>↺ Watch again</button>
			</div>
			{#if saveError}<p class="err">{saveError}</p>{/if}
		{:else}
			<p class="hint">{paused ? 'paused' : 'tap to continue · hold to pause'}</p>
		{/if}
	</div>
</main>

<style>
	@font-face {
		font-family: 'Futura';
		src: url('/fonts/FuturaLT.woff') format('woff');
		font-weight: 400;
		font-style: normal;
	}

	.wrapped {
		--navy: #0e1530;
		--night: #1f2f5c;
		--sky: #5d8fcf;
		--gold: #f7c881;
		--cream: #fbf2bf;
		--blue: #73ace0;
		position: fixed;
		inset: 0;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 14px;
		background: radial-gradient(ellipse at 50% 30%, #121a3a, #070b1c 70%);
		font-family: Futura, sans-serif;
		color: var(--cream);
		overflow: hidden;
		user-select: none;
		-webkit-user-select: none;
		touch-action: manipulation;
	}
	.close {
		position: absolute;
		top: 14px;
		right: 18px;
		z-index: 5;
		color: var(--cream);
		opacity: 0.6;
		text-decoration: none;
		font-size: 20px;
	}
	.close:hover {
		opacity: 1;
	}
	.frame {
		position: relative;
		flex: none;
	}
	.scaler {
		position: absolute;
		top: 0;
		left: 0;
		width: 270px;
		height: 480px;
		transform-origin: 0 0;
	}
	.below {
		min-height: 34px;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 6px;
	}
	.hint {
		margin: 0;
		font-size: 12px;
		letter-spacing: 0.08em;
		opacity: 0.45;
	}
	.err {
		margin: 0;
		font-size: 12px;
		opacity: 0.8;
	}

	/* phone-sized story card */
	.card {
		position: relative;
		width: 270px;
		height: 480px;
		border-radius: 26px;
		overflow: hidden;
		cursor: pointer;
		outline: none;
		background: linear-gradient(180deg, var(--navy) 0%, var(--night) 55%, var(--sky) 100%);
		box-shadow: 0 20px 50px rgba(0, 0, 0, 0.5), inset 0 0 0 1px rgba(251, 242, 191, 0.08);
		padding: 46px 22px 22px;
		display: flex;
		flex-direction: column;
	}
	.card::before {
		content: '';
		position: absolute;
		inset: 0;
		pointer-events: none;
		opacity: 0.8;
		background-image: radial-gradient(1.5px 1.5px at 20% 15%, #fff, transparent),
			radial-gradient(1px 1px at 70% 8%, #fff, transparent),
			radial-gradient(1.5px 1.5px at 85% 30%, #fff, transparent),
			radial-gradient(1px 1px at 40% 40%, #fff, transparent),
			radial-gradient(1px 1px at 10% 60%, #fff, transparent),
			radial-gradient(1.5px 1.5px at 60% 70%, #fff, transparent),
			radial-gradient(1px 1px at 90% 85%, #fff, transparent);
		animation: twinkle 4s ease-in-out infinite alternate;
	}
	.card::after {
		content: '';
		position: absolute;
		left: -40%;
		right: -40%;
		top: 52%;
		height: 120px;
		pointer-events: none;
		background: radial-gradient(ellipse at center, rgba(251, 242, 191, 0.14), transparent 70%);
		transform: rotate(-14deg);
	}
	@keyframes twinkle {
		from { opacity: 0.45; }
		to { opacity: 0.95; }
	}

	.bars {
		position: absolute;
		top: 14px;
		left: 14px;
		right: 14px;
		display: flex;
		gap: 4px;
		z-index: 3;
	}
	.bars span {
		flex: 1;
		height: 3px;
		border-radius: 3px;
		overflow: hidden;
		background: rgba(251, 242, 191, 0.25);
		box-shadow: 0 0 4px rgba(14, 21, 48, 0.6);
	}
	.bars i {
		display: block;
		height: 100%;
		background: var(--cream);
	}

	.content {
		position: relative;
		z-index: 2;
		display: flex;
		flex-direction: column;
		height: 100%;
		animation: rise 0.45s ease-out both;
	}
	@keyframes rise {
		from { opacity: 0; transform: translateY(8px); }
	}
	.big {
		font-weight: 800;
		font-size: 64px;
		line-height: 0.95;
		margin: 8px 0 4px;
	}
	.big.mid {
		font-size: 52px;
	}
	.big small {
		font-size: 22px;
	}
	h2 {
		font-weight: 800;
		font-size: 24px;
		line-height: 1.22;
		margin: 6px 0;
	}
	h2.flush {
		margin-top: 0;
	}
	p {
		font-size: 14px;
		line-height: 1.4;
		margin: 6px 0;
		opacity: 0.9;
	}
	.hl {
		color: var(--gold);
		font-weight: 800;
	}
	.nw {
		white-space: nowrap;
	}
	.spacer {
		flex: 1;
	}

	.mimi {
		display: flex;
		align-items: flex-end;
		gap: 8px;
	}
	.mimi img {
		width: 62px;
		filter: drop-shadow(0 4px 8px rgba(0, 0, 0, 0.35));
	}
	.bubble {
		background: var(--cream);
		color: var(--night);
		font-size: 12.5px;
		line-height: 1.3;
		padding: 9px 11px;
		border-radius: 14px 14px 14px 4px;
		font-weight: 800;
		max-width: 170px;
	}

	/* intro */
	.intro-card {
		background: linear-gradient(180deg, #0e1530 0%, #1a2550 45%, #2a3f78 75%, #3e63a8 100%);
	}
	.hero-art {
		position: absolute;
		z-index: 1;
		left: 50%;
		top: 116px;
		width: 84%;
		max-width: none;
		transform: translateX(-50%);
		pointer-events: none;
		animation: fade 1.2s ease-out both;
	}
	@keyframes fade {
		from { opacity: 0; }
	}
	.intro {
		text-align: center;
		align-items: center;
		justify-content: flex-end;
		padding-bottom: 34px;
	}
	.intro p {
		text-wrap: balance;
	}
	.intro .tight {
		margin-top: 0;
	}
	.intro .hello {
		font-weight: 800;
		font-size: 30px;
		line-height: 1.1;
		margin: 0 0 8px;
	}
	.intro .tap {
		position: absolute;
		bottom: 4px;
		font-size: 11px;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		opacity: 0.5;
	}

	/* eggs */
	.eggs {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 6px;
		margin-top: 14px;
	}
	.eggs.many {
		gap: 2px 8px;
		margin-top: 8px;
	}
	.eggs img {
		width: 100%;
		filter: drop-shadow(0 6px 8px rgba(0, 0, 0, 0.35));
		animation: pop 0.4s cubic-bezier(0.3, 1.5, 0.6, 1) both;
	}
	.eggs.many img {
		width: 88%;
		justify-self: center;
	}
	.eggs img.unshipped {
		opacity: 0.35;
		filter: grayscale(0.6);
	}
	@keyframes pop {
		from { transform: scale(0.4); opacity: 0; }
	}

	/* hours ring */
	.ring {
		width: 170px;
		height: 170px;
		margin: 14px auto 6px;
		position: relative;
	}
	.ring svg {
		transform: rotate(-90deg);
	}
	.ring .center {
		position: absolute;
		inset: 0;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
	}
	.ring .center b {
		font-size: 46px;
		font-weight: 800;
		line-height: 1;
	}
	.legend {
		display: flex;
		justify-content: center;
		gap: 14px;
		font-size: 13px;
	}
	.legend i {
		display: inline-block;
		width: 10px;
		height: 10px;
		border-radius: 50%;
		margin-right: 5px;
		vertical-align: middle;
	}
	.arc {
		animation: draw 1.6s ease-out both;
	}
	@keyframes draw {
		from { stroke-dashoffset: 440; }
	}

	/* top project */
	.polaroid {
		background: var(--cream);
		color: var(--night);
		padding: 10px 10px 12px;
		border-radius: 6px;
		box-shadow: 0 12px 24px rgba(0, 0, 0, 0.4);
		margin: 14px 6px 10px;
	}
	.polaroid .shot {
		height: 130px;
		border-radius: 3px;
		overflow: hidden;
		display: flex;
		align-items: center;
		justify-content: center;
		background: linear-gradient(135deg, #2b3f78, #73ace0);
	}
	.polaroid .shot img {
		height: 100px;
	}
	.polaroid .shot.photo img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
	.polaroid b {
		display: block;
		margin-top: 8px;
		font-size: 17px;
	}
	.polaroid span {
		display: -webkit-box;
		-webkit-line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
		font-size: 12px;
		opacity: 0.75;
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	.chip {
		font-size: 12px;
		padding: 5px 9px;
		border-radius: 999px;
		background: rgba(251, 242, 191, 0.14);
		border: 1px solid rgba(251, 242, 191, 0.25);
	}
	.chip img {
		height: 13px;
		vertical-align: -2px;
		margin-right: 3px;
	}

	/* tamagotchi */
	.pet {
		display: flex;
		align-items: center;
		gap: 10px;
		margin: 10px 0 0;
	}
	.pet img {
		width: 54px;
		height: 54px;
		border-radius: 50%;
		background: var(--cream);
		padding: 3px;
		flex: none;
	}
	.pet p {
		margin: 0;
		font-size: 13px;
	}
	.cal {
		margin-top: 12px;
	}
	.cal-grid {
		display: grid;
		grid-template-rows: repeat(7, 11px);
		grid-auto-flow: column;
		grid-auto-columns: 11px;
		gap: 3px;
		justify-content: space-between;
	}
	.cal-grid i {
		border-radius: 3px;
		background: rgba(251, 242, 191, 0.1);
		animation: pop 0.3s ease-out both;
	}
	.cal-grid i.on {
		background: rgba(251, 242, 191, 0.45);
	}
	.cal-grid i.run {
		background: var(--gold);
	}
	.cal-ends {
		display: flex;
		justify-content: space-between;
		font-size: 10px;
		opacity: 0.6;
		margin-top: 5px;
	}

	/* shop haul */
	.receipt-wrap {
		margin: 0 16px 12px;
		filter: drop-shadow(0 8px 14px rgba(0, 0, 0, 0.35));
		animation: receipt-in 0.6s 0.2s ease-out both;
	}
	@keyframes receipt-in {
		from { opacity: 0; transform: translateY(16px); }
	}
	/* paper with a torn zigzag edge top and bottom */
	.receipt {
		--zig: 10px;
		position: relative;
		padding: 16px 10px 14px;
		background: var(--cream);
		color: var(--night);
		-webkit-mask:
			conic-gradient(from -45deg at bottom, #0000, #000 1deg 89deg, #0000 90deg) bottom / var(--zig) 51% repeat-x,
			conic-gradient(from 135deg at top, #0000, #000 1deg 89deg, #0000 90deg) top / var(--zig) 51% repeat-x;
		mask:
			conic-gradient(from -45deg at bottom, #0000, #000 1deg 89deg, #0000 90deg) bottom / var(--zig) 51% repeat-x,
			conic-gradient(from 135deg at top, #0000, #000 1deg 89deg, #0000 90deg) top / var(--zig) 51% repeat-x;
	}
	.r-row {
		display: flex;
		align-items: center;
		gap: 6px;
		font-size: 12px;
		padding: 2px 0;
	}
	.r-row img,
	.r-row i {
		width: 28px;
		height: 28px;
		flex: none;
		font-style: normal;
		font-size: 16px;
		text-align: center;
		line-height: 28px;
	}
	.r-row img.ph {
		padding: 2px;
		border-radius: 7px;
		background: #fff;
		object-fit: contain;
		box-shadow: 0 0 0 1px rgba(31, 47, 92, 0.14), 0 1px 2px rgba(31, 47, 92, 0.12);
	}
	.r-row img.ph.cover {
		object-fit: cover;
		padding: 0;
	}
	.r-row span {
		flex: 1;
		line-height: 1.2;
	}
	.r-row b {
		font-weight: 800;
	}
	.r-more {
		font-size: 11px;
		opacity: 0.6;
		padding: 2px 0 0 34px;
	}
	.r-total {
		display: flex;
		justify-content: space-between;
		align-items: center;
		margin-top: 6px;
		padding-top: 8px;
		border-top: 1.5px dashed rgba(31, 47, 92, 0.3);
		font-weight: 800;
		font-size: 15px;
	}
	.r-total img {
		height: 16px;
		vertical-align: -3px;
		margin-right: 4px;
	}

	/* together */
	.crowd {
		display: grid;
		grid-template-columns: repeat(32, 1fr);
		gap: 3px;
		margin: 14px 0 8px;
	}
	.crowd i {
		aspect-ratio: 1;
		border-radius: 50%;
		background: rgba(251, 242, 191, 0.28);
	}
	.crowd i.me {
		background: var(--gold);
		transform: scale(1.9);
	}

	/* recap */
	.share-bg {
		padding: 34px 16px 18px;
		justify-content: center;
	}
	.recap {
		position: relative;
		z-index: 2;
		padding: 10px 14px 14px;
		border-radius: 18px;
		background: linear-gradient(180deg, #16204a 0%, #24366a 100%);
		border: 1px solid rgba(251, 242, 191, 0.14);
		color: var(--cream);
		font-family: Futura, sans-serif;
		text-align: center;
		animation: rise 0.45s ease-out both;
	}
	.recap-logo {
		display: block;
		width: 132px;
		margin: 0 auto;
	}
	.recap-who {
		font-size: 13px;
		opacity: 0.75;
		margin-top: 2px;
	}
	.recap-hero {
		margin: 8px 0 10px;
	}
	.recap-hero b {
		display: block;
		font-size: 46px;
		font-weight: 800;
		line-height: 1;
		color: var(--gold);
	}
	.recap-hero span {
		font-size: 14px;
		opacity: 0.85;
	}
	.recap-grid {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 6px;
	}
	.recap-grid div {
		padding: 6px 4px;
		border-radius: 10px;
		background: rgba(251, 242, 191, 0.08);
	}
	.recap-grid b {
		display: block;
		font-size: 18px;
		font-weight: 800;
		line-height: 1.15;
	}
	.recap-grid small {
		display: block;
		font-size: 10.5px;
		line-height: 1.15;
		opacity: 0.7;
	}
	.recap-top {
		display: flex;
		align-items: center;
		gap: 10px;
		margin-top: 10px;
		padding-top: 10px;
		border-top: 1px solid rgba(251, 242, 191, 0.14);
		text-align: left;
	}
	.recap-shot {
		width: 64px;
		height: 48px;
		flex: none;
		border-radius: 8px;
		object-fit: cover;
		border: 1px solid rgba(251, 242, 191, 0.25);
	}
	.recap-top b {
		display: flex;
		align-items: center;
		gap: 5px;
	}
	.recap-pet {
		width: 26px;
		height: 26px;
		object-fit: contain;
		flex: none;
	}
	.recap-top small {
		display: block;
		font-size: 11px;
		opacity: 0.7;
	}
	.recap-top b {
		font-size: 16px;
		font-weight: 800;
	}
	.btns {
		display: flex;
		gap: 8px;
	}
	.btn {
		font-family: inherit;
		font-size: 13px;
		font-weight: 800;
		border: 0;
		padding: 9px 16px;
		border-radius: 999px;
		background: var(--cream);
		color: var(--night);
		cursor: pointer;
	}
	.btn:disabled {
		opacity: 0.6;
		cursor: default;
	}
	.btn.alt {
		background: transparent;
		color: var(--cream);
		border: 1px solid rgba(251, 242, 191, 0.4);
	}

	/* mimo's casino */
	.card.casino-bg {
		background: linear-gradient(180deg, #120a22 0%, #26113d 55%, #4b1d55 100%);
	}
	.casino-sign {
		width: 196px;
		align-self: center;
		margin: -6px 0 2px;
	}
	.slip-wrap {
		position: relative;
		margin: 12px 0 4px;
	}
	.slip {
		position: relative;
		box-sizing: border-box;
		width: 156px;
		padding: 12px 18px 14px 12px;
		background: var(--cream);
		color: #2a1640;
		border-radius: 6px;
		transform: rotate(-3deg);
		box-shadow: 0 8px 18px rgba(0, 0, 0, 0.35);
		/* torn ticket edge on the right */
		-webkit-mask: radial-gradient(circle at right, transparent 4px, #000 4.5px) right / 8px 12px repeat-y,
			linear-gradient(#000, #000) left / calc(100% - 7px) 100% no-repeat;
		mask: radial-gradient(circle at right, transparent 4px, #000 4.5px) right / 8px 12px repeat-y,
			linear-gradient(#000, #000) left / calc(100% - 7px) 100% no-repeat;
		animation: slip-in 0.5s 0.15s ease-out both;
	}
	@keyframes slip-in {
		from { opacity: 0; transform: translateY(14px) rotate(-8deg); }
	}
	.slip-top {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		margin-bottom: 10px;
	}
	.slip-coins {
		display: flex;
		align-items: center;
		gap: 4px;
		font-size: 26px;
		font-weight: 800;
		line-height: 1;
	}
	.slip-coins img {
		width: 18px;
		height: 18px;
	}
	.slip-bar {
		height: 7px;
		border-radius: 7px;
		background: rgba(42, 22, 64, 0.15);
		overflow: hidden;
	}
	.slip-bar i {
		display: block;
		height: 100%;
		border-radius: 7px;
		background: #2a1640;
		animation: fill 1.2s 0.6s ease-out both;
	}
	@keyframes fill {
		from { width: 0; }
	}
	.slip-hours {
		font-size: 10px;
		margin-top: 4px;
		opacity: 0.7;
	}
	.stamp {
		padding: 1px 7px;
		border: 2.5px solid #d4374f;
		border-radius: 5px;
		color: #d4374f;
		font-size: 13px;
		font-weight: 800;
		letter-spacing: 0.1em;
		text-transform: uppercase;
		transform: rotate(-8deg);
		opacity: 0.85;
		animation: stamp 0.25s 1.9s ease-in both;
	}
	.stamp.win {
		border-color: #2f9a5e;
		color: #2f9a5e;
	}
	@keyframes stamp {
		from { opacity: 0; transform: rotate(-8deg) scale(1.8); }
	}
	.mimo {
		position: absolute;
		right: -6px;
		bottom: -16px;
		width: 82px;
		animation: slip-in 0.5s 0.35s ease-out both;
	}
	p.small {
		font-size: 12px;
		opacity: 0.7;
	}
</style>
