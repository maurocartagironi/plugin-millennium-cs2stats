import { DialogButton, definePlugin, Field, TextField, Toggle } from 'millennium';
import { useEffect, useState } from 'react';

type Keys = { faceitKey: string; leetifyKey: string; builtinFaceit: boolean; builtinLeetify: boolean };
type Toggles = { showPremier: boolean; showFaceit: boolean };

const parse = <T,>(v: unknown): T => (typeof v === 'string' ? JSON.parse(v) : v) as T;

const ToggleSetting = ({ label, description, name, value }: { label: string; description: string; name: keyof Toggles; value: boolean }) => {
	const [on, setOn] = useState(value);
	useEffect(() => setOn(value), [value]);
	return (
		<Field label={label} description={description} bottomSeparator="standard">
			<Toggle
				value={on}
				onChange={async (checked) => {
					setOn(checked);
					await backend.setToggle(name, checked);
				}}
			/>
		</Field>
	);
};

const KeySetting = ({ label, description, name, value }: { label: string; description: string; name: 'faceitKey' | 'leetifyKey'; value: string }) => {
	const [text, setText] = useState(value);
	const [status, setStatus] = useState('');

	useEffect(() => setText(value), [value]);

	const save = async (v: string) => {
		setText(v);
		const ok = await backend.setKey(name, v.trim());
		setStatus(ok ? 'Guardado' : 'Error al guardar');
	};

	return (
		<Field label={label} description={`${description}${status ? ` · ${status}` : ''}`} bottomSeparator="standard">
			<TextField value={text} bIsPassword onChange={(e) => save(e.target.value)} />
		</Field>
	);
};

const describe = (status: number) =>
	status === -1 ? 'sin key' : status === 200 ? 'funciona' : status === 401 || status === 403 ? 'key inválida' : status === 0 ? 'sin conexión' : `error ${status}`;

const TestKeys = () => {
	const [result, setResult] = useState('');
	const [busy, setBusy] = useState(false);

	const run = async () => {
		setBusy(true);
		setResult('Probando…');
		try {
			const r = parse<{ leetify: number; faceit: number }>(await backend.testKeys());
			setResult(`Leetify: ${describe(r.leetify)} · FACEIT: ${describe(r.faceit)}`);
		} catch {
			setResult('No se pudo probar.');
		}
		setBusy(false);
	};

	return (
		<Field label="Probar API keys" description={result || 'Verifica que las keys guardadas funcionen.'} bottomSeparator="standard">
			<DialogButton disabled={busy} onClick={run}>
				Probar
			</DialogButton>
		</Field>
	);
};

type FolderInfo = { current: string; default: string; own: string };

const RanksFolder = () => {
	const [info, setInfo] = useState<FolderInfo | null>(null);
	const [text, setText] = useState('');
	const [status, setStatus] = useState('');

	useEffect(() => {
		backend.getRanksFolderInfo().then((v: unknown) => {
			const i = parse<FolderInfo>(v);
			setInfo(i);
			setText(i.own);
		});
	}, []);

	const apply = async () => {
		const r = parse<{ folder: string; premier: Record<string, string> }>(await backend.setRanksFolder(text));
		const n = Object.keys(r.premier ?? {}).length;
		setStatus(n ? `${n} de 7 imágenes encontradas` : 'No se encontraron imágenes');
	};

	return (
		<Field
			label="Imágenes de rango de Premier (opcional)"
			description={`Carpeta con las imágenes exportadas de tu CS2, llamadas premier-1 a premier-7 (de gris a dorado), en PNG, WEBP, SVG o JPG. Vacío = ${info?.default || 'carpeta por defecto'}.${status ? ` · ${status}` : ''}`}
			bottomSeparator="standard"
		>
			<TextField value={text} onChange={(e) => setText(e.target.value)} />
			<DialogButton onClick={apply}>Aplicar</DialogButton>
		</Field>
	);
};

const SettingsContent = () => {
	const [keys, setKeys] = useState<Keys | null>(null);
	const [toggles, setToggles] = useState<Toggles | null>(null);

	useEffect(() => {
		backend.getKeys().then((v: unknown) => setKeys(parse<Keys>(v)));
		backend.getToggles().then((v: unknown) => setToggles(parse<Toggles>(v)));
	}, []);

	if (!keys || !toggles) return <Field label="Cargando…" />;

	return (
		<>
			<ToggleSetting label="Mostrar Premier" description="Rating de Premier (datos de Leetify)." name="showPremier" value={toggles.showPremier} />
			<ToggleSetting label="Mostrar FACEIT" description="Nivel, ELO y estadísticas de FACEIT." name="showFaceit" value={toggles.showFaceit} />
			<KeySetting
				label="API key de FACEIT (opcional)"
				description={
					keys.builtinFaceit
						? 'El plugin ya trae una key. Cargá la tuya solo si querés usar tu propio límite de consultas (developers.faceit.com, App Studio → API keys).'
						: 'Necesaria para FACEIT. Gratis en developers.faceit.com (App Studio → API keys).'
				}
				name="faceitKey"
				value={keys.faceitKey}
			/>
			<KeySetting
				label="API key de Leetify (opcional)"
				description={
					keys.builtinLeetify
						? 'El plugin ya trae una key. Cargá la tuya solo si querés usar tu propio límite de consultas (leetify.com/app/developer).'
						: 'Necesaria para Premier. Gratis en leetify.com/app/developer (iniciando sesión con Steam).'
				}
				name="leetifyKey"
				value={keys.leetifyKey}
			/>
			<TestKeys />
			<RanksFolder />
		</>
	);
};

export default definePlugin(() => ({
	title: 'CS2 Profile Stats',
	icon: <span style={{ fontWeight: 'bold', marginRight: 5 }}>CS</span>,
	content: <SettingsContent />,
}));
