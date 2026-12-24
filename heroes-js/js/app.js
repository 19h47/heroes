// The page around H.createProgram (js/program.js): it paints the 80×25 screen, reads the keyboard, keeps the
// settings in localStorage and turns the printer and the files into a print dialog and downloads.
(() => {
	const H = Heroes;
	// v3: settings and data sets saved before the X.P. mantissas (v2) are no longer read.
	const SETTINGS_KEY = 'heroes.v3.settings';
	const SLOTS_KEY = 'heroes.v3.slots';
	const COLORS_KEY = 'heroes.v2.colors';

	const $ = (selector) => document.querySelector(selector);
	const screen = $('#screen');
	const sheet = $('#sheet');
	const status = $('#status');
	const printout = $('#printout');

	const load = (key, fallback) => {
		try {
			return JSON.parse(localStorage.getItem(key)) ?? fallback;
		} catch {
			return fallback;
		}
	};
	const save = (key, value) => {
		try {
			localStorage.setItem(key, JSON.stringify(value));
		} catch {
			// Storage can be unavailable (private mode, file:// restrictions); settings then last for the session.
		}
	};

	// The page wears the HEROES.CLR colours too: text, background (dark, as a text-mode background) and frame.
	const paint = ([text, back, frame]) => {
		const style = document.documentElement.style;
		style.setProperty('--text', H.PALETTE[text & 15]);
		style.setProperty('--back', H.PALETTE[back & 7]);
		style.setProperty('--frame', H.PALETTE[frame & 15]);
	};

	// ------------------------------------------------------------ Screen

	// The screen is redrawn on every frame for the spinner and the clock; only the rows that changed are
	// replaced, usually just the spinner's.
	let shown = [];
	const paintLines = (lines) => {
		if (shown.length !== lines.length) {
			screen.replaceChildren(...lines.map(() => document.createElement('div')));
			shown = [];
		}
		lines.forEach((html, i) => {
			if (shown[i] !== html) screen.children[i].innerHTML = html;
		});
		shown = lines;
	};

	const draw = (cells) => {
		if (cells) paintLines(H.screenLines(cells));
		else {
			screen.textContent = 'C:\\>_';
			shown = [];
		}
		screen.classList.toggle('dos', !cells);
		const { current, settings } = program;
		const seed = current ? current.seed.toString(16).padStart(6, '0') : '------';
		status.textContent = `RND state ${seed} · data set ${settings.label}`;
	};

	const showSheet = (c) => {
		if (c && !sheet.hidden) sheet.innerHTML = H.renderSheet(c);
	};

	// ------------------------------------------------------------ Output

	const download = (filename, content, type) => {
		const url = URL.createObjectURL(new Blob([content], { type }));
		const link = Object.assign(document.createElement('a'), { href: url, download: filename });
		document.body.append(link);
		link.click();
		link.remove();
		setTimeout(() => URL.revokeObjectURL(url), 1000);
	};
	const saveHtml = (c) => download(H.htmlFileName(c), H.exportHtml([c]), 'text/html');
	const saveHro = (c) => download(H.hroFileName(c), H.renderText(c), 'text/plain');

	// The printer stream: CHR$(14) widens a line, CHR$(146) is dropped by the printer.
	const printSheet = (c) => {
		const text = H.renderPrint(c).replace(/\x92/g, '');
		const escape = (s) => s.replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[ch]);
		printout.innerHTML = text.split('\r\n').map((line) => (line.startsWith('\x0e')
			? `<span class="wide">${escape(line.slice(1))}</span>`
			: escape(line))).join('\n');
		window.print();
	};

	// BEEP: the PC speaker at 800 Hz for a quarter of a second.
	let audio;
	const beep = () => {
		try {
			audio ??= new AudioContext();
			const osc = audio.createOscillator();
			const gain = audio.createGain();
			osc.type = 'square';
			osc.frequency.value = 800;
			gain.gain.value = 0.05;
			osc.connect(gain).connect(audio.destination);
			osc.start();
			osc.stop(audio.currentTime + 0.25);
		} catch {
			// No audio: the beep is only a warning.
		}
	};

	const program = H.createProgram({
		settings: load(SETTINGS_KEY, H.DEFAULT_SETTINGS),
		// The control panel stores data sets in place, so it gets a copy of the shipped ones.
		slots: load(SLOTS_KEY, null) ?? structuredClone(H.PRESETS),
		colors: load(COLORS_KEY, H.DEFAULT_COLORS),
		now: () => performance.now(),
		defer: (fn) => requestAnimationFrame(fn),
		io: {
			draw,
			character: showSheet,
			print: printSheet,
			saveHro,
			saveHtml,
			beep,
			storeColors: (colors) => {
				save(COLORS_KEY, colors);
				paint(colors);
			},
			storeSlots: (slots) => save(SLOTS_KEY, slots),
			storeSettings: (settings) => save(SETTINGS_KEY, settings),
		},
	});

	// ------------------------------------------------------------ Input

	// Alt+1, Alt+2, Alt+3 step the text, background and label colours; Alt+0 restores 14, 0, 6.
	const ALT = { Digit1: 0, Digit2: 1, Digit3: 2, Digit0: -1, Numpad1: 0, Numpad2: 1, Numpad3: 2, Numpad0: -1 };
	const MODIFIERS = ['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'NumLock', 'Dead', 'Unidentified'];

	// The control panel reads keys through SUB 4166: the arrows, Home, End, PgUp and PgDn come as the digits
	// of the keypad, other extended keys as their scan code character (Insert is "R", Delete "S").
	const PANEL_KEYS = {
		Enter: '\r', Escape: '\x1b', Backspace: '\b', Tab: '\t',
		ArrowUp: '8', ArrowDown: '2', ArrowLeft: '4', ArrowRight: '6',
		Home: '7', End: '1', PageUp: '9', PageDown: '3', Insert: 'R', Delete: 'S',
	};
	const panelKey = (key, code, altKey) => {
		if (altKey) {
			const alt = ALT[code];
			return alt === undefined ? null : `Alt${alt < 0 ? 0 : alt + 1}`;
		}
		if (/^F([1-9]|1[0-2])$/.test(key)) return key;
		return PANEL_KEYS[key] ?? (key.length === 1 ? key : null);
	};

	const input = (key, code, altKey) => {
		if (program.mode === 'panel') {
			const k = panelKey(key, code, altKey);
			if (k !== null) program.panelPress(k);
		} else program.press(key, altKey ? ALT[code] : undefined);
	};

	// On French and international layouts "~" is a dead key (Option+N on a Mac, AltGr+2 on Windows, Shift+`
	// on US-International), which the browser only reports as "Dead".
	const deadTilde = (event, altGr) => event.key === 'Dead'
		&& ((event.code === 'KeyN' && event.altKey) || (event.code === 'Digit2' && altGr) || (event.code === 'Backquote' && event.shiftKey));

	document.addEventListener('keydown', (event) => {
		// Windows reports AltGr as Ctrl+Alt; the character it types is the key.
		const altGr = event.getModifierState?.('AltGraph');
		const key = deadTilde(event, altGr) ? '~' : event.key;
		if ((event.ctrlKey && !altGr) || event.metaKey || MODIFIERS.includes(key)) return;
		if (event.target.closest?.('button, input, select, a')) return;
		event.preventDefault();
		input(key, event.code, event.altKey && !altGr && key !== '~');
	});
	screen.addEventListener('click', () => program.press(' '));

	document.querySelector('nav').addEventListener('click', (event) => {
		const button = event.target.closest('[data-action], [data-key]');
		if (!button) return;
		button.blur();
		const action = button.dataset.action;
		if (action === 'sheet') {
			sheet.hidden = !sheet.hidden;
			button.setAttribute('aria-pressed', String(!sheet.hidden));
			showSheet(program.current);
		} else if (action === 'html') saveHtml(program.current);
		else if (action === 'hro') saveHro(program.current);
		else input(button.dataset.key);
	});

	const tick = () => {
		program.tick();
		requestAnimationFrame(tick);
	};

	paint(program.colors);
	program.start();
	requestAnimationFrame(tick);
})();
