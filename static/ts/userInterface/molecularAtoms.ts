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
    bond_source_url: string;
    geometry: { name: string; angle: string; explanation: string; source_url: string };
    structure: {
        atoms: { id: string; symbol: string; x: number; y: number }[];
        bonds: { from: string; to: string; order: 'single' | 'double'; perspective?: 'wedge' | 'dash' }[];
    };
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
        const diagram = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        diagram.setAttribute('viewBox', '0 0 240 175');
        diagram.setAttribute('role', 'img');
        diagram.setAttribute('aria-label', `${model.name} has ${model.geometry.name.toLowerCase()} molecular geometry and a ${model.geometry.angle} bond angle. ${model.structure.bonds.map(bond => {
            const from = model.structure.atoms.find(atom => atom.id === bond.from)!;
            const to = model.structure.atoms.find(atom => atom.id === bond.to)!;
            return `${from.symbol} to ${to.symbol} ${bond.order} covalent bond`;
        }).join('. ')}.`);
        const atomById = new Map(model.structure.atoms.map(atom => [atom.id, atom]));
        for (const bond of model.structure.bonds) {
            const from = atomById.get(bond.from)!;
            const to = atomById.get(bond.to)!;
            const dx = to.x - from.x;
            const dy = to.y - from.y;
            const length = Math.hypot(dx, dy);
            const offsets = bond.order === 'double' ? [-3, 3] : [0];
            for (const offset of offsets) {
                const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
                const ox = -dy / length * offset;
                const oy = dx / length * offset;
                line.setAttribute('x1', String(from.x + ox));
                line.setAttribute('y1', String(from.y + oy));
                line.setAttribute('x2', String(to.x + ox));
                line.setAttribute('y2', String(to.y + oy));
                line.setAttribute('class', `molecular-bond-line${bond.perspective === 'dash' ? ' molecular-bond-dash' : ''}${bond.perspective === 'wedge' ? ' molecular-bond-wedge' : ''}`);
                diagram.append(line);
            }
        }
        for (const atom of model.structure.atoms) {
            const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
            circle.setAttribute('cx', String(atom.x));
            circle.setAttribute('cy', String(atom.y));
            circle.setAttribute('r', '17');
            circle.setAttribute('class', `molecular-bond-atom molecular-bond-atom-${atom.symbol.toLowerCase()}`);
            const symbol = document.createElementNS('http://www.w3.org/2000/svg', 'text');
            symbol.setAttribute('x', String(atom.x));
            symbol.setAttribute('y', String(atom.y));
            symbol.setAttribute('class', 'molecular-bond-symbol');
            symbol.textContent = atom.symbol;
            diagram.append(circle, symbol);
        }
        const bonds = document.createElement('p');
        bonds.className = 'molecular-bond-description';
        bonds.textContent = model.structure.bonds.map(bond => {
            const from = atomById.get(bond.from)!;
            const to = atomById.get(bond.to)!;
            return `${from.symbol}–${to.symbol} ${bond.order} covalent bond`;
        }).join(' · ');
        const geometry = document.createElement('p');
        geometry.className = 'molecular-geometry';
        const shape = document.createElement('strong');
        shape.textContent = `${model.geometry.name} · ${model.geometry.angle}`;
        geometry.append(shape, document.createTextNode(` ${model.geometry.explanation}`));
        const geometryLimit = document.createElement('p');
        geometryLimit.className = 'molecular-geometry-limit';
        geometryLimit.textContent = model.name === 'Ammonia'
            ? 'Wide bond comes toward you; dashed bond goes away. Flat teaching view, not a measured 3D model.'
            : 'Flat teaching view. Atom sizes and distances are illustrative, not measured.';
        const source = document.createElement('a');
        source.href = model.source_url;
        source.target = '_blank';
        source.rel = 'noopener noreferrer';
        source.textContent = 'Source: PubChem';
        const bondSource = document.createElement('a');
        bondSource.href = model.bond_source_url;
        bondSource.target = '_blank';
        bondSource.rel = 'noopener noreferrer';
        bondSource.textContent = model.geometry.source_url === model.bond_source_url
            ? 'Bonds and shape: OpenStax' : 'Bond source: OpenStax';
        const geometrySource = document.createElement('a');
        geometrySource.href = model.geometry.source_url;
        geometrySource.target = '_blank';
        geometrySource.rel = 'noopener noreferrer';
        geometrySource.textContent = 'Shape source: OpenStax';
        card.append(title, atoms, diagram, geometry, geometryLimit, bonds, description, source, bondSource);
        if (model.geometry.source_url !== model.bond_source_url) card.append(geometrySource);
        list.append(card);
    }
}
