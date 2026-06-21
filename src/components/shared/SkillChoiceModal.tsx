// =============================================================================
// components/shared/SkillChoiceModal.tsx — choice dialog when a hero reaches
// heroSkillLevel. Shows 3 sampled options with their pre-rolled exact values.
// =============================================================================

import type { HeroSkillKind, PendingSkillOption, PropKey } from '../../types';
import './SkillUnlockModal.css';

function formatSkillValue(opt: PendingSkillOption): string {
  const v = opt.prerolledValue;
  switch (opt.kind) {
    case 'speedUp':   return `Speed +${v}`;
    case 'staminaUp': return `Stamina +${v}`;
    case 'propsUp':   return `All props +${v}`;
    case 'propXUp':   return `${opt.name.replace(' Up', '')} +${v}`;
    case 'winner':    return `Next ${v} events`;
    default:          return `+${v}`;
  }
}

interface SkillChoiceModalProps {
  heroName: string;
  options: PendingSkillOption[];
  onChoose: (kind: HeroSkillKind, propKey?: PropKey) => void;
}

export function SkillChoiceModal({ heroName, options, onChoose }: SkillChoiceModalProps) {
  return (
    <div className='skill-modal-overlay'>
      <div className='skill-modal skill-modal--choice'>
        <p className='skill-modal__hero'>{heroName}</p>
        <h2 className='skill-modal__title'>Choose a Skill</h2>
        <div className='skill-choice__options'>
          {options.map((opt, i) => (
            <button
              key={i}
              className='skill-choice__option'
              onClick={() => onChoose(opt.kind as HeroSkillKind, opt.propKey)}
            >
              <div className='skill-choice__option-header'>
                <span className='skill-choice__option-name'>{opt.name}</span>
                <span className='skill-choice__option-value'>{formatSkillValue(opt)}</span>
              </div>
              <span className='skill-choice__option-desc'>{opt.description}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
