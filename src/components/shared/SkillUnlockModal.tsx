// =============================================================================
// components/shared/SkillUnlockModal.tsx — dismiss-only notification shown
// when a hero auto-acquires a basic skill (refill at L5, cleanUp at L10).
// =============================================================================

import type { AcquiredSkill, BasicSkillKind } from '../../types';
import './SkillUnlockModal.css';

const SKILL_NAMES: Record<BasicSkillKind, string> = {
  refill: 'Refill',
  cleanUp: 'Clean Up',
};

const SKILL_DESCRIPTIONS: Record<BasicSkillKind, string> = {
  refill: 'One-time stamina rescue — fires immediately if depleted, otherwise saves for the next depletion.',
  cleanUp: 'The next loss status will be blocked.',
};

interface SkillUnlockModalProps {
  heroName: string;
  skill: AcquiredSkill;
  onDismiss: () => void;
}

export function SkillUnlockModal({ heroName, skill, onDismiss }: SkillUnlockModalProps) {
  const name = SKILL_NAMES[skill.kind as BasicSkillKind] ?? skill.kind;
  const description = SKILL_DESCRIPTIONS[skill.kind as BasicSkillKind] ?? '';

  return (
    <div className='skill-modal-overlay' onClick={onDismiss}>
      <div className='skill-modal' onClick={(e) => e.stopPropagation()}>
        <p className='skill-modal__hero'>{heroName}</p>
        <h2 className='skill-modal__title'>Skill Unlocked</h2>
        <p className='skill-modal__name'>{name}</p>
        <p className='skill-modal__description'>{description}</p>
        <button className='skill-modal__ok' onClick={onDismiss}>
          OK
        </button>
      </div>
    </div>
  );
}
