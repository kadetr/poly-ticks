// =============================================================================
// components/shared/TeamSkillChoiceModal.tsx — choice dialog when a hero
// reaches teamSkillLevel. Shows up to 3 sampled options with pre-rolled values.
// =============================================================================

import type { PendingTeamSkillOption, TeamSkillKind } from '../../types';
import './SkillUnlockModal.css';

function formatTeamSkillValue(opt: PendingTeamSkillOption): string {
  switch (opt.kind as TeamSkillKind) {
    case 'goodAsNew':
      return `All props −${opt.propPenalty ?? 0}`;
    case 'horsePower':
      return `+${opt.staminaDelta ?? 0} stamina, +${opt.speedDelta ?? 0} speed, all props −${opt.propPenalty ?? 0}`;
    case 'nearMiss':
      return `Remove ${opt.delta ?? 0} missed events`;
    case 'timeWarp':
      return `+${opt.delta ?? 0} deadline ticks`;
    case 'radarSight':
    case 'clone':
      return '';
    default:
      return '';
  }
}

interface TeamSkillChoiceModalProps {
  heroName: string;
  options: PendingTeamSkillOption[];
  onChoose: (kind: TeamSkillKind) => void;
}

export function TeamSkillChoiceModal({ heroName, options, onChoose }: TeamSkillChoiceModalProps) {
  return (
    <div className='skill-modal-overlay'>
      <div className='skill-modal skill-modal--choice'>
        <p className='skill-modal__hero'>{heroName}</p>
        <h2 className='skill-modal__title'>Choose a Team Skill</h2>
        <div className='skill-choice__options'>
          {options.map((opt, i) => {
            const valueStr = formatTeamSkillValue(opt);
            return (
              <button
                key={i}
                className='skill-choice__option'
                onClick={() => onChoose(opt.kind as TeamSkillKind)}
              >
                <div className='skill-choice__option-header'>
                  <span className='skill-choice__option-name'>{opt.name}</span>
                  {valueStr && <span className='skill-choice__option-value'>{valueStr}</span>}
                </div>
                <span className='skill-choice__option-desc'>{opt.description}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
