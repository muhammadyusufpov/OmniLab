interface AtomCount {
    symbol: string;
    element: string;
    count: number;
}

interface MoleculeComposition {
    name: string;
    formula: string;
    atoms: AtomCount[];
    description: string;
    source_url: string;
}

let models: Record<string, MoleculeComposition> | null = null;

function getModels(): Record<string, MoleculeComposition> {
    if (models) return models;
    const data = document.getElementById('molecular-atom-models-data');
    models = data?.textContent ? JSON.parse(data.textContent) : {};
    return models!;
}

export function syncMolecularAtoms(selectedChemicals: string[]): void {
    const section = document.getElementById('molecular-atoms');
    const list = document.getElementById('molecular-atoms-list');
    if (!section || !list) return;

    const selected = [...new Set(selectedChemicals)]
        .map(id => getModels()[id])
        .filter((model): model is MoleculeComposition => Boolean(model));
    section.hidden = selected.length === 0;
    list.replaceChildren();

    for (const model of selected) {
        const card = document.createElement('article');
        card.className = 'molecular-atoms-card';
        const title = document.createElement('h4');
        title.textContent = `${model.name} · ${model.formula}`;
        const atoms = document.createElement('ul');
        atoms.setAttribute('aria-label', `Atoms in one ${model.name} molecule`);
        for (const atom of model.atoms) {
            const item = document.createElement('li');
            const symbol = document.createElement('span');
            symbol.className = 'molecular-atom-symbol';
            symbol.textContent = atom.symbol;
            const label = document.createElement('span');
            label.textContent = `${atom.element} × ${atom.count}`;
            item.append(symbol, label);
            atoms.append(item);
        }
        const description = document.createElement('p');
        description.className = 'molecular-atoms-description';
        description.textContent = model.description;
        const source = document.createElement('a');
        source.href = model.source_url;
        source.target = '_blank';
        source.rel = 'noopener noreferrer';
        source.textContent = 'Source: PubChem';
        card.append(title, atoms, description, source);
        list.append(card);
    }
}
