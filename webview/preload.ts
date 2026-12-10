/**
 * CS2 Profile Stats: se inyecta en los perfiles de Steam (steamcommunity.com)
 * y agrega en la columna derecha un bloque con Premier (Leetify) y FACEIT.
 */

const BOX_ID = 'cs2ps-box';

type Wrapped<T> = { status: number; body: T | null; error: string | null };

type LeetifyProfile = {
	name?: string;
	winrate?: number;
	total_matches?: number;
	privacy_mode?: string;
	ranks?: { premier?: number | null; faceit?: number | null; faceit_elo?: number | null; leetify?: number | null };
	recent_matches?: { data_source?: string; rank?: number | null; rank_type?: number | null }[];
};

type Toggles = { showPremier: boolean; showFaceit: boolean };

type FaceitResult = {
	player: {
		nickname?: string;
		faceit_url?: string;
		games?: { cs2?: { skill_level?: number; faceit_elo?: number } };
	} | null;
	stats: { lifetime?: Record<string, string> } | null;
	error: string | null;
};

const asObject = <T,>(v: unknown): T => (typeof v === 'string' ? JSON.parse(v) : v) as T;

/* ---------- Perfil y SteamID ---------- */

function isProfileRoot() {
	return /^https:\/\/steamcommunity\.com\/(id|profiles)\/[^/]+\/?(\?.*)?$/.test(location.href);
}

function getSteamId(): string | null {
	const fromGlobal = (window as any).g_rgProfileData?.steamid;
	if (typeof fromGlobal === 'string' && /^\d{17}$/.test(fromGlobal)) return fromGlobal;

	const fromUrl = location.pathname.match(/^\/profiles\/(\d{17})/);
	if (fromUrl) return fromUrl[1];

	const fromHtml = document.documentElement.innerHTML.match(/"steamid":"(\d{17})"/);
	return fromHtml ? fromHtml[1] : null;
}

/* ---------- Máximos registrados ---------- */

/** Premier más alto entre las partidas que tiene Leetify (rank_type 11 = Premier) */
function premierPeak(p: LeetifyProfile | null) {
	let best = 0;
	for (const m of p?.recent_matches ?? []) {
		const r = Number(m.rank);
		if (Number(m.rank_type) === 11 && r > best) best = r;
	}
	return best;
}

/** Nivel de FACEIT más alto entre las partidas de FACEIT que tiene Leetify */
function faceitPeakLevel(p: LeetifyProfile | null) {
	let best = 0;
	for (const m of p?.recent_matches ?? []) {
		const r = Number(m.rank);
		if (m.data_source === 'faceit' && r >= 1 && r <= 10 && r > best) best = r;
	}
	return best;
}

/** Corta una consulta que tarda demasiado, para que el bloque nunca quede cargando */
function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
	return Promise.race([promise, new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms))]);
}

/* ---------- Colores como en CS2 / FACEIT ---------- */

/** Imágenes que el usuario exportó de su CS2: bg (fondo) y none (sin rating) */
let premierImages: Record<string, string> = {};

const safeSvg = (v: string | undefined) => (v && /^data:image\/svg\+xml;base64,[A-Za-z0-9+/=]+$/.test(v) ? v : null);

/** Insignia sin rating ("---") */
function premierNoneHtml() {
	const none = safeSvg(premierImages.none);
	return none
		? `<div class="cs2ps-pr cs2ps-pr-none" style="background-image:url('${none}')"></div>`
		: `<div class="cs2ps-premier" style="color:#8f98a0">---</div>`;
}

function premierColor(rating: number) {
	if (rating >= 30000) return '#fdd835'; // dorado
	if (rating >= 25000) return '#eb4b4b'; // rojo
	if (rating >= 20000) return '#d32ce6'; // rosa
	if (rating >= 15000) return '#8847ff'; // violeta
	if (rating >= 10000) return '#4b69ff'; // azul
	if (rating >= 5000) return '#5e98d9'; // celeste
	return '#b0c3d9'; // gris
}

/**
 * Íconos oficiales de nivel de FACEIT, tal como los publica FACEIT en su
 * centro de ayuda (support.faceit.com). No se incluyen copias en el plugin.
 */
const FACEIT_LEVEL_ICONS: Record<number, string> = {
	1: 'https://support.faceit.com/hc/article_attachments/10525200575516',
	2: 'https://support.faceit.com/hc/article_attachments/10525189649308',
	3: 'https://support.faceit.com/hc/article_attachments/10525200576796',
	4: 'https://support.faceit.com/hc/article_attachments/10525185037724',
	5: 'https://support.faceit.com/hc/article_attachments/10525215800860',
	6: 'https://support.faceit.com/hc/article_attachments/10525245409692',
	7: 'https://support.faceit.com/hc/article_attachments/10525185034012',
	8: 'https://support.faceit.com/hc/article_attachments/10525189648796',
	9: 'https://support.faceit.com/hc/article_attachments/10525200576028',
	10: 'https://support.faceit.com/hc/article_attachments/10525189646876',
};

function faceitColor(level: number) {
	if (level >= 10) return '#fe1f00';
	if (level >= 8) return '#ff6309';
	if (level >= 4) return '#ffc800';
	if (level >= 2) return '#1ce400';
	return '#eeeeee';
}

const num = (n: number) => n.toLocaleString('en-US');

/** Escapa texto que viene de APIs externas antes de insertarlo en el HTML */
const esc = (v: unknown) =>
	String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Solo se aceptan enlaces https a los sitios esperados */
const safeUrl = (url: string | null | undefined, hosts: string[]) => {
	try {
		const u = new URL(url ?? '');
		return u.protocol === 'https:' && hosts.some((h) => u.hostname === h || u.hostname.endsWith('.' + h)) ? u.toString() : null;
	} catch {
		return null;
	}
};

/* ---------- Render ---------- */

function injectStyles() {
	if (document.getElementById('cs2ps-styles')) return;
	const style = document.createElement('style');
	style.id = 'cs2ps-styles';
	style.textContent = `
		#${BOX_ID} { margin-bottom: 16px; font-family: "Motiva Sans", Arial, Helvetica, sans-serif; }
		#${BOX_ID} .cs2ps-header { font-size: 16px; color: #fff; font-weight: 300; margin-bottom: 6px; display: flex; justify-content: space-between; align-items: baseline; }
		#${BOX_ID} .cs2ps-header small { font-size: 11px; color: #8f98a0; }
		#${BOX_ID} .cs2ps-card { background: rgba(0, 0, 0, 0.3); border-radius: 3px; padding: 10px 12px; margin-bottom: 6px; display: flex; align-items: center; gap: 12px; text-decoration: none; transition: background .15s; }
		#${BOX_ID} a.cs2ps-card:hover { background: rgba(255, 255, 255, 0.06); }
		#${BOX_ID} .cs2ps-label { font-size: 11px; text-transform: uppercase; letter-spacing: 1px; color: #8f98a0; }
		#${BOX_ID} .cs2ps-sub { font-size: 12px; color: #8f98a0; margin-top: 2px; }
		#${BOX_ID} .cs2ps-sub b { color: #c6d4df; font-weight: normal; }
		#${BOX_ID} .cs2ps-main { flex: 1; min-width: 0; }
		#${BOX_ID} .cs2ps-premier { font-size: 22px; font-weight: bold; font-style: italic; padding: 0 10px; line-height: 30px;
			clip-path: polygon(8% 0, 100% 0, 92% 100%, 0 100%); background: rgba(255,255,255,.08); }
		#${BOX_ID} .cs2ps-premier small { font-size: 15px; }
		#${BOX_ID} .cs2ps-nick { color: #c6d4df; text-transform: none; letter-spacing: 0; }
		#${BOX_ID} .cs2ps-level-img { width: 40px; height: 40px; object-fit: contain; flex: none; }
		#${BOX_ID} .cs2ps-level { width: 34px; height: 34px; border-radius: 50%; border: 3px solid; display: flex; align-items: center; justify-content: center; font-size: 15px; font-weight: bold; box-sizing: border-box; flex: none; }
		#${BOX_ID} .cs2ps-peak { display: inline-flex; align-items: center; gap: 6px; margin-top: 5px; padding: 2px 8px 2px 6px;
			background: rgba(255, 255, 255, 0.05); border-radius: 10px; }
		#${BOX_ID} .cs2ps-peak-label { font-size: 9px; text-transform: uppercase; letter-spacing: 1px; color: #8f98a0; }
		#${BOX_ID} .cs2ps-pr { position: relative; flex: none; width: 94px; height: 34px; font-size: 17px; }
		#${BOX_ID} .cs2ps-pr.mini { width: 56px; height: 20px; font-size: 10px; }
		#${BOX_ID} .cs2ps-pr-none { background: center / 100% 100% no-repeat; }
		#${BOX_ID} .cs2ps-pr-img, #${BOX_ID} .cs2ps-pr-tint { position: absolute; inset: 0; background-size: 100% 100%;
			-webkit-mask-size: 100% 100%; mask-size: 100% 100%; }
		#${BOX_ID} .cs2ps-pr-tint { background-color: var(--c); mix-blend-mode: color; }
		#${BOX_ID} .cs2ps-pr-num { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
			padding-left: 12%; font-weight: bold; font-style: italic; color: color-mix(in srgb, var(--c) 30%, white); text-shadow: 0 1px 3px #000e; }
		#${BOX_ID} .cs2ps-pr-num small { font-size: 0.72em; }
		#${BOX_ID} .cs2ps-premier.mini { font-size: 12px; line-height: 17px; padding: 0 7px; }
		#${BOX_ID} .cs2ps-premier.mini small { font-size: 9px; }
		#${BOX_ID} .cs2ps-level-img.mini { width: 18px; height: 18px; }
		#${BOX_ID} .cs2ps-level.mini { width: 16px; height: 16px; border-width: 2px; font-size: 9px; }
		#${BOX_ID} .cs2ps-leetify { color: #f84982; font-size: 11px; font-weight: bold; text-decoration: none; }
		#${BOX_ID} .cs2ps-leetify:hover { text-decoration: underline; }
		#${BOX_ID} .cs2ps-credit { font-size: 10px; color: #8f98a0; text-align: right; margin-top: 2px; }
		#${BOX_ID} .cs2ps-credit a { color: #8f98a0; }
		#${BOX_ID} .cs2ps-empty { font-size: 12px; color: #8f98a0; }
		#${BOX_ID} .cs2ps-empty a { color: #66c0f4; }
		#${BOX_ID} .cs2ps-loading { font-size: 12px; color: #8f98a0; padding: 10px 12px; background: rgba(0,0,0,.3); border-radius: 3px; }
	`;
	document.head.appendChild(style);
}

function premierHtml(rating: number, mini = false) {
	const s = num(rating);
	const cut = s.lastIndexOf(',');
	const pretty = cut > 0 ? `${s.slice(0, cut)}<small>${s.slice(cut)}</small>` : s;
	const bg = safeSvg(premierImages.bg);
	if (bg) {
		// Fondo del propio CS2 del usuario, pintado con el color del tramo
		return `<div class="cs2ps-pr${mini ? ' mini' : ''}" style="--c:${premierColor(rating)}">
			<div class="cs2ps-pr-img" style="background-image:url('${bg}')"></div>
			<div class="cs2ps-pr-tint" style="-webkit-mask-image:url('${bg}');mask-image:url('${bg}')"></div>
			<span class="cs2ps-pr-num">${pretty}</span></div>`;
	}
	return `<div class="cs2ps-premier${mini ? ' mini' : ''}" style="color:${premierColor(rating)}">${pretty}</div>`;
}

/** Ícono de nivel de FACEIT (oficial, con un círculo de respaldo si no carga) */
function faceitBadge(level: number, mini = false) {
	const color = faceitColor(level);
	const icon = FACEIT_LEVEL_ICONS[level];
	const cls = mini ? ' mini' : '';
	const fallback = `<div class="cs2ps-level${cls}" style="color:${color};border-color:${color}${icon ? ';display:none' : ''}">${level}</div>`;
	return icon
		? `<img class="cs2ps-level-img${cls}" src="${icon}" alt="Nivel ${level}" title="Nivel ${level} de FACEIT" referrerpolicy="no-referrer">${fallback}`
		: fallback;
}

/** Renglón chico con el máximo registrado */
function peakRow(badge: string, title: string) {
	return `<div><div class="cs2ps-peak" title="${title}"><span class="cs2ps-peak-label">Máx.</span>${badge}</div></div>`;
}

function renderPremier(steamid: string, leetify: Wrapped<LeetifyProfile>) {
	const link = `https://leetify.com/app/profile/${steamid}`;
	const p = leetify.body;
	const rating = Number(p?.ranks?.premier) || 0;
	const peak = premierPeak(p);

	if (leetify.status !== 200 || !p) {
		const why =
			leetify.error === 'sin_key'
				? 'Falta la API key de Leetify. Cargala en Millennium → Plugins → CS2 Profile Stats.'
				: leetify.status === 401 || leetify.status === 403
					? 'La API key de Leetify no es válida.'
					: leetify.status === 404
						? 'Este jugador no está registrado en Leetify.'
						: leetify.status === 429
							? 'Leetify limitó las consultas. Probá en unos minutos.'
							: 'No se pudo conectar con Leetify.';
		return `<div class="cs2ps-card"><div class="cs2ps-main"><div class="cs2ps-label">Premier</div>
			<div class="cs2ps-empty">${why} <a class="cs2ps-leetify" href="${link}" target="_blank">View on Leetify</a></div></div></div>`;
	}

	const winrate = typeof p.winrate === 'number' ? Math.round((p.winrate <= 1 ? p.winrate * 100 : p.winrate)) : null;
	const sub = [
		Number(p.total_matches) > 0 ? `<b>${num(Number(p.total_matches))}</b> partidas` : '',
		winrate !== null ? `<b>${winrate}%</b> victorias` : '',
	].filter(Boolean).join(' · ');

	return `<div class="cs2ps-card">
		${rating ? premierHtml(rating) : premierNoneHtml()}
		<div class="cs2ps-main">
			<div class="cs2ps-label">Premier</div>
			<div class="cs2ps-sub">${rating ? '' : 'Sin rating esta temporada · '}${sub}</div>
			${peak > rating ? peakRow(premierHtml(peak, true), 'Máximo entre las partidas registradas en Leetify') : ''}
			<a class="cs2ps-leetify" href="${link}" target="_blank">View on Leetify</a>
		</div>
	</div>`;
}

function renderFaceit(faceit: FaceitResult, leetify: Wrapped<LeetifyProfile>) {
	const cs2 = faceit.player?.games?.cs2;
	let level: number | null = Number(cs2?.skill_level) || null;
	let elo: number | null = Number(cs2?.faceit_elo) || null;
	let source = 'FACEIT';

	// Sin API key de FACEIT: usar lo que informa Leetify
	if (!level && leetify.body?.ranks?.faceit) {
		level = Number(leetify.body.ranks.faceit) || null;
		elo = Number(leetify.body.ranks.faceit_elo) || null;
		source = 'Leetify';
	}

	if (!level) {
		const msg =
			faceit.error === 'sin_key'
				? 'Falta la API key de FACEIT. Cargala en Millennium → Plugins → CS2 Profile Stats.'
				: faceit.error === 'key_invalida'
					? 'La API key de FACEIT no es válida.'
					: faceit.error === 'no_encontrado'
						? 'Este jugador no tiene cuenta de FACEIT.'
						: faceit.error === 'timeout'
							? 'FACEIT no respondió a tiempo. Probá recargar el perfil.'
							: 'No se pudo conectar con FACEIT.';
		return `<div class="cs2ps-card"><div class="cs2ps-main"><div class="cs2ps-label">FACEIT</div><div class="cs2ps-empty">${msg}</div></div></div>`;
	}

	const life = faceit.stats?.lifetime ?? {};
	const sub = [
		elo ? `<b>${num(elo)}</b> ELO` : '',
		Number(life['Matches']) > 0 ? `<b>${num(Number(life['Matches']))}</b> partidas` : '',
		life['Average K/D Ratio'] ? `<b>${esc(life['Average K/D Ratio'])}</b> K/D` : '',
		life['Win Rate %'] ? `<b>${esc(life['Win Rate %'])}%</b> victorias` : '',
	].filter(Boolean).join(' · ');

	const nickname = faceit.player?.nickname ?? '';
	const url = safeUrl(
		faceit.player?.faceit_url?.replace('{lang}', 'es') ?? (nickname ? `https://www.faceit.com/es/players/${encodeURIComponent(nickname)}` : null),
		['faceit.com'],
	);
	const tag = url ? 'a' : 'div';
	const href = url ? ` href="${esc(url)}" target="_blank"` : '';
	level = Math.min(10, Math.max(1, Math.round(level)));
	const peakLevel = faceitPeakLevel(leetify.body);
	// Si la imagen oficial no carga, se muestra el nivel en un círculo con el color de FACEIT
	const badge = faceitBadge(level);

	return `<${tag} class="cs2ps-card"${href}>
		${badge}
		<div class="cs2ps-main">
			<div class="cs2ps-label">FACEIT${nickname ? ` · <span class="cs2ps-nick">${esc(nickname)}</span>` : ''}</div>
			<div class="cs2ps-sub">${sub}${source === 'Leetify' ? ' <span title="Dato informado por Leetify">ⓛ</span>' : ''}</div>
			${peakLevel > level ? peakRow(faceitBadge(peakLevel, true), 'Nivel máximo entre las partidas de FACEIT registradas en Leetify') : ''}
		</div>
	</${tag}>`;
}

/** Si FACEIT se muestra con datos de Leetify, también corresponde el crédito */
function leetifyUsedForFaceit(faceit: FaceitResult, leetify: Wrapped<LeetifyProfile>) {
	return !faceit.player?.games?.cs2?.skill_level && !!leetify.body?.ranks?.faceit;
}

function mountBox(): HTMLElement | null {
	const col = document.querySelector('.profile_rightcol');
	if (!col) return null;
	let box = document.getElementById(BOX_ID);
	if (!box) {
		box = document.createElement('div');
		box.id = BOX_ID;
		col.insertBefore(box, col.firstChild);
	}
	return box;
}

async function render(steamid: string) {
	let toggles: Toggles = { showPremier: true, showFaceit: true };
	try {
		toggles = asObject<Toggles>(await withTimeout<unknown>(backend.getToggles(), 5000, { showPremier: true, showFaceit: true }));
	} catch {
		/* si falla, se muestra todo */
	}
	if (!toggles.showPremier && !toggles.showFaceit) return;

	const box = mountBox();
	if (!box) return;
	box.innerHTML = `<div class="cs2ps-header">Counter-Strike 2</div><div class="cs2ps-loading">Cargando estadísticas…</div>`;

	if (toggles.showPremier) {
		try {
			const imgs = asObject<{ premier?: Record<string, string> }>(await withTimeout<unknown>(backend.getRankImages(), 5000, { premier: {} }));
			premierImages = imgs.premier ?? {};
		} catch {
			premierImages = {};
		}
	}

	// Leetify también aporta el nivel de FACEIT cuando no hay API key, así que se pide siempre
	const TIMEOUT = 35000;
	const [leetifyRaw, faceitRaw] = await Promise.all([
		withTimeout<unknown>(
			backend.getLeetify(steamid).catch((e: unknown) => ({ status: 0, body: null, error: String(e) })),
			TIMEOUT,
			{ status: 0, body: null, error: 'timeout' },
		),
		toggles.showFaceit
			? withTimeout<unknown>(
					backend.getFaceit(steamid).catch((e: unknown) => ({ player: null, stats: null, error: String(e) })),
					TIMEOUT,
					{ player: null, stats: null, error: 'timeout' },
				)
			: Promise.resolve({ player: null, stats: null, error: 'oculto' }),
	]);
	const leetify = asObject<Wrapped<LeetifyProfile>>(leetifyRaw);
	const faceit = asObject<FaceitResult>(faceitRaw);

	const subtitle = [toggles.showPremier ? 'Premier' : '', toggles.showFaceit ? 'FACEIT' : ''].filter(Boolean).join(' · ');
	box.innerHTML = `
		<div class="cs2ps-header">Counter-Strike 2 <small>${subtitle}</small></div>
		${toggles.showPremier ? renderPremier(steamid, leetify) : ''}
		${toggles.showFaceit ? renderFaceit(faceit, leetify) : ''}
		${toggles.showPremier || leetifyUsedForFaceit(faceit, leetify) || faceitPeakLevel(leetify.body) > 0 ? '<div class="cs2ps-credit"><a href="https://leetify.com/" target="_blank">Data Provided by Leetify</a></div>' : ''}
	`;

	// Si el ícono oficial de FACEIT no carga, se muestra el nivel en un círculo
	box.querySelectorAll<HTMLImageElement>('.cs2ps-level-img').forEach((img) =>
		img.addEventListener(
			'error',
			() => {
				img.style.display = 'none';
				const next = img.nextElementSibling as HTMLElement | null;
				if (next) next.style.display = 'flex';
			},
			{ once: true },
		),
	);
}

export default async function main() {
	if (!isProfileRoot()) return;

	const start = () => {
		const steamid = getSteamId();
		if (!steamid) {
			console.warn('[CS2 Profile Stats] No encontré el SteamID del perfil');
			return;
		}
		injectStyles();
		render(steamid).catch((e) => {
			console.error('[CS2 Profile Stats]', e);
			const box = document.getElementById(BOX_ID);
			if (box) box.innerHTML = '<div class="cs2ps-header">Counter-Strike 2</div><div class="cs2ps-loading">No se pudieron mostrar las estadísticas.</div>';
		});
	};

	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
	else start();
}
