import { definePlugin, Field, TextField, Toggle } from 'millennium';
import { useEffect, useState } from 'react';

type Keys = { faceitKey: string; leetifyKey: string };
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

const KeySetting = ({ label, description, name, value }: { label: string; description: string; name: keyof Keys; value: string }) => {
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
				label="API key de FACEIT"
				description="Opcional. Gratis en developers.faceit.com (App Studio → API keys → Server side). Sin key se usa el nivel que informa Leetify."
				name="faceitKey"
				value={keys.faceitKey}
			/>
			<KeySetting
				label="API key de Leetify"
				description="Opcional. Da más margen de consultas. Se obtiene en leetify.com/app/developer."
				name="leetifyKey"
				value={keys.leetifyKey}
			/>
		</>
	);
};

export default definePlugin(() => ({
	title: 'CS2 Profile Stats',
	icon: <span style={{ fontWeight: 'bold', marginRight: 5 }}>CS</span>,
	content: <SettingsContent />,
}));
