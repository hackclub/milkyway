<script>
	/**
	 * A small, read-only copy of a user's room for Milkyway Wrapped.
	 * It lays the room out exactly like Room.svelte / FurnitureItem.svelte do (same wall image,
	 * floor tiles and furniture offsets from the centre), then scales the whole thing down.
	 */
	let { wall = 'default', items = [], width = 198 } = $props();

	const BASE_W = 600;
	const BASE_H = 720;
	const scale = $derived(width / BASE_W);
	const tiles = Array.from({ length: 36 }, (_, i) => ({ x: i % 6, y: Math.floor(i / 6) }));
	const physicalFlip = ['cow_statue'];
</script>

<div class="mini" style:width="{width}px" style:height="{BASE_H * scale}px">
	<div class="stage" style:transform="scale({scale})">
		<img class="wall" src="/room/walls/room_{wall}.png" alt="" />
		<div class="floor">
			{#each tiles as t}
				<img class="tile" style:--x={t.x} style:--y={t.y} src="/room/floor/wood.png" alt="" />
			{/each}
		</div>
		{#each items as item}
			{@const flipFile = item.flipped && physicalFlip.includes(item.type)}
			<div
				class="item"
				style:--x={item.x}
				style:--y={item.y}
				style:z-index={500 + item.layer * 700 + Math.round(item.y)}
			>
				<img
					class:flip={item.flipped && !flipFile}
					src="/room/{item.type}{flipFile ? '_flipped' : ''}.png"
					alt=""
				/>
			</div>
		{/each}
	</div>
</div>

<style>
	.mini {
		position: relative;
		margin: 0 auto;
		filter: drop-shadow(0 10px 18px rgba(0, 0, 0, 0.35));
	}
	.stage {
		position: absolute;
		top: 0;
		left: 0;
		width: 600px;
		height: 720px;
		transform-origin: 0 0;
		display: flex;
		align-items: center;
		justify-content: center;
	}
	.wall {
		position: absolute;
		height: 700px;
	}
	.floor {
		position: absolute;
		margin-left: -96px;
	}
	.tile {
		width: 96px;
		position: absolute;
		left: calc((var(--x) - var(--y)) * 48px);
		top: calc((var(--x) + var(--y)) * 96px * 0.587 / 2);
	}
	.item {
		position: absolute;
		display: flex;
		align-items: center;
		justify-content: center;
		transform: translate(calc(var(--x) * 1px), calc(var(--y) * 1px));
	}
	.item img {
		position: absolute;
		transform: scale(0.3);
	}
	.item img.flip {
		transform: scale(0.3) scaleX(-1);
	}
</style>
