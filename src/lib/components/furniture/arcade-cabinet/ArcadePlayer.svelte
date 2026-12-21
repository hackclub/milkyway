<script>
	import { onMount } from 'svelte';

	let { terminalData } = $props();
	let iframeElement;

	$effect(() => {
		let url = null;
		try {
			url = new URL(terminalData.gameUrl);
		} catch {}
		if (
			url &&
			(url.protocol === 'https:' || url.protocol === 'http:') &&
			url.origin !== location.origin
		) {
			iframeElement.setAttribute('sandbox', 'allow-scripts allow-same-origin');
			iframeElement.removeAttribute('srcdoc');
			iframeElement.src = url.href;
		} else if (url?.protocol === 'data:') {
			iframeElement.setAttribute('sandbox', 'allow-scripts');
			iframeElement.removeAttribute('srcdoc');
			iframeElement.src = url.href;
		} else {
			// inline html would share the milkyway origin if allow-same-origin were set
			iframeElement.setAttribute('sandbox', 'allow-scripts');
			iframeElement.src = 'about:blank';
			iframeElement.srcdoc = String(terminalData.gameUrl ?? '');
		}
	});

	onMount(() => {
		if (iframeElement) {
			iframeElement.focus();
		}
	});
</script>

<div class="game-viewer">
	<div class="controls">
		<button
			onclick={() => {
				iframeElement.requestFullscreen();
			}}
			class="fullscreen-control"
		>
			⛶
		</button>
	</div>
	<div class="game-container">
		<iframe
			bind:this={iframeElement}
			title="Game Frame"
			width="1200"
			height="800"
			sandbox="allow-scripts"
			class="game-frame"
		></iframe>
	</div>
</div>

<style>
	iframe {
		display: block;
		border-radius: 4px;
	}
	.game-viewer {
		display: flex;
		background-color: #fbf2bf;
		border: 3px solid #f7c881;
		border-radius: 8px;
		flex-direction: column;
		gap: 16px;
		padding: 16px;
		align-items: center;
	}
	.game-container {
		position: relative;
		width: 600px;
		height: 400px;
		overflow: hidden;
	}
	.game-frame {
		border: none;
		width: 1200px;
		height: 800px;
		transform: scale(0.5);
		transform-origin: top left;
	}
	.controls {
		flex: auto;
		flex-direction: row;
		width: 100%;
		display: flex;
		justify-content: flex-end;
		flex-wrap: wrap;
		gap: 16px;
	}
	.fullscreen-control {
		background: rgba(255, 255, 255, 0.7);
		border: none;
		border-radius: 4px;
		font-size: 16px;
	}
</style>
