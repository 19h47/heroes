// The main program of Heroes.exe around the generator: the key-wait loop, the output keys, the exit prompt and the
// chain to the control panel (HEROES.CP). It touches no page: whoever runs it gives it a clock (`now`, in ms), a way
// to run a function on the next frame (`defer`) and its input/output (`io`), and paints the cells handed to io.draw.
window.Heroes = window.Heroes || {};

(() => {
	const H = Heroes;
	// Passes of the key-wait loop per millisecond, each drawing one RND(1): measured in DOSBox Staging at
	// 20,000 cycles (7,257 passes between key presses 0.8 s apart).
	const DRAWS_PER_MS = 9.1;
	const ERROR_52 = ' Unknown Error 52 ; Press Any Key ';

	// HEROES.DAT keeps each X.P. bound as a mantissa in quarters and a power of ten, which the control panel
	// steps; settings saved by earlier versions only have the amounts.
	const mantissa = (amount) => {
		if (!(amount > 0)) return [0, 0];
		const exp = Math.floor(Math.log10(amount));
		return [Math.round((amount / 10 ** exp) * 4) / 4, exp];
	};
	H.normalizeSettings = (s) => {
		const n = {
			...H.DEFAULT_SETTINGS,
			...s,
			races: H.DEFAULT_SETTINGS.races.map((d, i) => Number(s.races?.[i] ?? d)),
			social: H.DEFAULT_SETTINGS.social.map((d, i) => Number(s.social?.[i] ?? d)),
		};
		if (s.xpMinMant === undefined) [n.xpMinMant, n.xpMinExp] = mantissa(n.xpMin);
		if (s.xpMaxMant === undefined) [n.xpMaxMant, n.xpMaxExp] = mantissa(n.xpMax);
		return n;
	};

	// io: draw(cells), character(c), print(c), saveHro(c), saveHtml(c), beep(), storeColors(colors),
	// storeSlots(slots) and storeSettings(settings). draw receives null once the program has exited to DOS.
	H.createProgram = ({ settings: initialSettings, slots, colors: initialColors, now, defer, io }) => {
		let settings = initialSettings;
		let colors = initialColors;

		// One run of HEROES.EXE: the trait pool, the shield bonus and the paladin blessing carry over between
		// characters. Leaving for the control panel (CHAIN) ends the run, so coming back starts a new one.
		let state;
		let counter;
		let current;
		let bursting;
		// 'main' (key-wait loop), 'error' (printer error, waiting for a key), 'exit' (confirm letter), 'panel'
		// (HEROES.CP) or 'dos'.
		let mode;
		let panel;
		let letter;
		let idleFrom = now();
		let spin = 0;

		// Passes the key-wait loop made since the last call; each one drew a RND and stepped the spinner. In a
		// burst the key is read on the pass right after a character.
		const idlePasses = () => {
			const time = now();
			const passes = bursting && mode === 'main' ? 1 : Math.round((time - idleFrom) * DRAWS_PER_MS);
			idleFrom = time;
			spin += passes;
			return passes;
		};

		const setColors = (next) => {
			colors = next;
			io.storeColors(colors);
		};

		// ------------------------------------------------------------ Screen

		const draw = () => {
			let cells;
			if (mode === 'exit') cells = H.renderExitScreen(letter, colors);
			else if (mode === 'panel') cells = panel.cells;
			else if (mode === 'dos') cells = null;
			else {
				cells = H.renderScreen(current, {
					colors,
					names: settings.names,
					output: settings.output,
					burst: bursting,
					message: mode === 'error' ? ERROR_52 : undefined,
					spin: spin + Math.round((now() - idleFrom) * DRAWS_PER_MS),
				});
			}
			io.draw(cells);
		};

		// One frame: the key-wait loop redraws the spinner and the clock.
		const tick = () => {
			if (mode === 'main' || mode === 'error') draw();
		};

		// ------------------------------------------------------------ Characters

		const roll = (idle) => {
			counter++;
			current = H.nextCharacter(settings, state, counter, { idle });
			io.character(current);
		};

		const start = () => {
			state = H.createState(settings);
			counter = 0;
			bursting = false;
			mode = 'main';
			idleFrom = now();
			roll(0);
			draw();
		};

		const newCharacter = (idle = idlePasses()) => {
			mode = 'main';
			roll(idle);
			draw();
		};

		// "~": a character on every pass of the key-wait loop, one RND apart, until a key is pressed. With an even,
		// positive breed setting it also stops on a paladin, barbarian, ranger-cleric, vampire or "True" trait.
		const burstStep = () => {
			if (!bursting || mode !== 'main') return;
			idleFrom = now();
			spin++;
			roll(1);
			if (settings.breed > 0 && settings.breed % 2 === 0 && current.rare) bursting = false;
			draw();
			if (bursting) defer(burstStep);
		};

		// LPRINT holds the program, so the time spent printing draws nothing.
		const printSheet = (c) => {
			io.print(c);
			idleFrom = now();
		};

		// "P": output the character. The printer path stops at the spell table with error 52, as in the
		// original, which waits for a key and rolls a new character. During a burst the burst goes on.
		const output = () => {
			const idle = idlePasses();
			if (settings.output === 1) {
				printSheet(current);
				if (current.spells.length) {
					state.rnd = advance(state.rnd, idle);
					mode = 'error';
					draw();
					return;
				}
			} else if (settings.output === 2) io.saveHro(current);
			else io.saveHtml(current);
			newCharacter(idle);
		};

		const advance = (rnd, draws) => {
			for (let i = 0; i < draws; i++) rnd = H.rndNext(rnd);
			return rnd;
		};

		// Esc: SUB a902 draws a random letter to confirm with; its own key wait draws nothing.
		const askExit = () => {
			state.rnd = H.rndNext(advance(state.rnd, idlePasses()));
			letter = String.fromCharCode(64 + Math.floor((state.rnd / H.RND_PERIOD) * 26) + 1);
			mode = 'exit';
			draw();
		};

		const setColor = (index) => {
			setColors(index < 0 ? [...H.RESET_COLORS] : colors.map((c, i) => (i === index ? (c + 1) % 16 : c)));
			draw();
		};

		// One key as INKEY$ returns it, after the main loop's UCASE$; `alt` is the colour an Alt+digit steps.
		// Other Alt keys come as CHR$(0) + scan code, which the main loop takes as any other key.
		const press = (key, alt) => {
			if (mode === 'panel') return;
			if (mode === 'dos') {
				start();
				return;
			}
			if (mode === 'error') {
				newCharacter();
				if (bursting) defer(burstStep);
				return;
			}
			if (mode === 'exit') {
				if (key.toUpperCase() === letter) {
					mode = 'dos';
					bursting = false;
					draw();
				} else {
					idlePasses();
					newCharacter(0);
					if (bursting) defer(burstStep);
				}
				return;
			}
			if (alt !== undefined) {
				setColor(alt);
				return;
			}
			const k = key.toUpperCase();
			if (k === 'ESCAPE') askExit();
			else if (k === 'C') openPanel();
			else if (k === '~') {
				const idle = idlePasses();
				const wasBursting = bursting;
				bursting = true;
				newCharacter(idle);
				if (!wasBursting) defer(burstStep);
			} else if (k === 'P') output();
			else {
				const idle = idlePasses();
				bursting = false;
				newCharacter(idle);
			}
		};

		// ------------------------------------------------------------ Control panel

		// "C" chains to HEROES.CP, which runs until Esc saves HEROES.DAT and chains back.
		function openPanel() {
			bursting = false;
			mode = 'panel';
			panel = H.createPanel({ settings, slots, colors, beep: io.beep });
			draw();
		}

		// One key as SUB 4166 of HEROES.CP returns it: see H.createPanel.
		const panelPress = (k) => {
			const result = panel.press(k);
			if (result.colors) setColors(result.colors);
			if (result.store) io.storeSlots(slots);
			if (result.exit) {
				settings = H.normalizeSettings(panel.settings());
				io.storeSettings(settings);
				panel = null;
				start();
				return;
			}
			draw();
		};

		return {
			start,
			tick,
			press,
			panelPress,
			get mode() { return mode; },
			get current() { return current; },
			get settings() { return settings; },
			get colors() { return colors; },
		};
	};
})();
