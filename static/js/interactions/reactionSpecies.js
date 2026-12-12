// This view is limited to the exact, sourced equation below. Aqueous strong
// electrolytes appear as ions; water is the only covalent molecule shown.
export const NEUTRALIZATION_EQUATION = 'HCl(aq) + NaOH(aq) -> NaCl(aq) + H2O(l)';
export function renderReactionSpecies(equation) {
    if (equation !== NEUTRALIZATION_EQUATION)
        return null;
    const section = document.createElement('section');
    section.className = 'reaction-species';
    section.setAttribute('aria-labelledby', 'reaction-species-title');
    section.innerHTML = `
        <div class="reaction-species-heading">
            <p>MOLECULAR VIEW</p>
            <h3 id="reaction-species-title">Before and after</h3>
        </div>
        <div class="reaction-species-sides">
            <div class="reaction-species-side">
                <h4>Reactants</h4>
                <div class="reaction-species-compound">
                    <strong>HCl(aq)</strong><span class="reaction-species-particles" aria-label="Hydrogen ion and chloride ion"><span>H⁺</span><span>Cl⁻</span></span>
                </div>
                <div class="reaction-species-compound">
                    <strong>NaOH(aq)</strong><span class="reaction-species-particles" aria-label="Sodium ion and hydroxide ion"><span>Na⁺</span><span>OH⁻</span></span>
                </div>
            </div>
            <div class="reaction-species-side">
                <h4>Products</h4>
                <div class="reaction-species-compound">
                    <strong>NaCl(aq)</strong><span class="reaction-species-particles" aria-label="Dissolved sodium and chloride ions"><span>Na⁺</span><span>Cl⁻</span></span>
                </div>
                <div class="reaction-species-compound">
                    <strong>H₂O(l)</strong><span class="reaction-species-water" role="img" aria-label="Water molecule: two hydrogen atoms bonded to one oxygen atom"><span>H</span><i></i><span>O</span><i></i><span>H</span></span>
                </div>
            </div>
        </div>
        <p class="reaction-species-count">Each side: H × 2 · O × 1 · Na × 1 · Cl × 1</p>
        <p class="reaction-species-note">Aqueous ions are separate. H⁺ is shorthand for a hydrated proton. This is a teaching diagram, not a verified simulation.</p>
        <a href="https://openstax.org/books/chemistry-2e/pages/4-2-classifying-chemical-reactions" target="_blank" rel="noopener noreferrer">Ion model: OpenStax Chemistry 2e</a>
    `;
    return section;
}
//# sourceMappingURL=reactionSpecies.js.map