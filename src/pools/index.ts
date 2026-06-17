// =============================================================================
// pools/index.ts — content sampled by the spawner (next-phase logic).
// Minimal placeholder content so the game is bootable.
// =============================================================================

import type { ContentPools, SkillEntry } from '../types';

export const POOLS: ContentPools = {
  eventTitles: [
    'Leaked Dossier',
    'A Quiet Word',
    'Vineyard Accident',
    'Silence the Vote',
    'Borrowed Uniform',
    'The Convenient Leak',
    'Gather Data',
    'Missing Manifest',
    'Friendly Persuasion',
    'Clean Exit',
    'Inner Circle',
    'Paper Trail',
    'Decoy Itinerary',
    'Sudden Resignation',
    'Quiet Word, Loud Lie',
    'The Tidy Accident',
    'Customs Black Hole',
    'Whisper Campaign',
    'Plausible Deniability',
    'Confessional Duty',
  ],
  taskTemplates: [
    // intelligence
    { text: 'crack the password', propKey: 'intelligence' },
    { text: 'forge the paperwork', propKey: 'intelligence' },
    { text: 'trace the money trail', propKey: 'intelligence' },
    { text: 'decode the courier logs', propKey: 'intelligence' },
    { text: 'spot the pattern in the chatter', propKey: 'intelligence' },
    { text: 'verify the leak holds up', propKey: 'intelligence' },
    { text: 'build the dossier from scraps', propKey: 'intelligence' },
    { text: 'predict their next move', propKey: 'intelligence' },
    { text: 'reconcile the false ledger', propKey: 'intelligence' },
    { text: 'map the safehouse rotation', propKey: 'intelligence' },
    { text: 'cross-check two informants', propKey: 'intelligence' },
    { text: 'unpick the alibi', propKey: 'intelligence' },
    { text: 'simulate the vote count', propKey: 'intelligence' },

    // perception
    { text: 'find your way in', propKey: 'perception' },
    { text: 'read the room', propKey: 'perception' },
    { text: 'spot the tail', propKey: 'perception' },
    { text: 'read her real schedule', propKey: 'perception' },
    { text: 'notice who flinched', propKey: 'perception' },
    { text: 'catch the unguarded glance', propKey: 'perception' },
    { text: 'sense the setup', propKey: 'perception' },
    { text: 'find the bribable witness', propKey: 'perception' },
    { text: 'clock the hidden camera', propKey: 'perception' },
    { text: 'recognize a planted story', propKey: 'perception' },
    { text: 'feel the room turn against you', propKey: 'perception' },
    { text: 'see past the decoy convoy', propKey: 'perception' },
    { text: 'notice the gap in the rotation', propKey: 'perception' },

    // influence
    { text: 'sway the committee', propKey: 'influence' },
    { text: "earn the inner circle's trust", propKey: 'influence' },
    { text: 'sell her the better story', propKey: 'influence' },
    { text: 'turn an ally into a debt', propKey: 'influence' },
    { text: 'talk the guard into looking away', propKey: 'influence' },
    { text: 'make the lie feel earned', propKey: 'influence' },
    { text: 'convince the minister to resign', propKey: 'influence' },
    { text: 'soften the hostile negotiator', propKey: 'influence' },
    { text: 'make betrayal sound like loyalty', propKey: 'influence' },
    { text: 'flatter the right ego', propKey: 'influence' },
    { text: 'get the staffer to reroute her, willingly', propKey: 'influence' },
    { text: 'reframe the whole negotiation', propKey: 'influence' },
    { text: 'win the room before anyone notices', propKey: 'influence' },

    // courage
    { text: 'hold the line', propKey: 'courage' },
    { text: 'infiltrate the outer circle', propKey: 'courage' },
    { text: 'walk into the hostile compound', propKey: 'courage' },
    { text: 'walk away clean', propKey: 'courage' },
    { text: 'stand your ground under fire', propKey: 'courage' },
    { text: 'bluff past the checkpoint', propKey: 'courage' },
    { text: 'pull the trigger on the plan', propKey: 'courage' },
    { text: 'face the senator alone', propKey: 'courage' },
    { text: 'cross the border on a borrowed name', propKey: 'courage' },
    { text: 'stay when the op turns hot', propKey: 'courage' },
    { text: 'finish the extraction under watch', propKey: 'courage' },
  ],
  heroNames: ['Cuf', 'Din', 'Ruhn', 'Tog'],

  heroSkillPool: [
    { kind: 'speedUp',   name: 'Speed Up',        description: 'Permanently increases movement speed.' },
    { kind: 'staminaUp', name: 'Stamina Up',       description: 'Permanently increases maximum stamina.' },
    { kind: 'propsUp',   name: 'All Props Up',     description: 'Permanently increases all props by a fixed amount.' },
    { kind: 'propXUp', propKey: 'influence',     name: 'Influence Up',     description: 'Permanently increases Influence.' },
    { kind: 'propXUp', propKey: 'courage',       name: 'Courage Up',       description: 'Permanently increases Courage.' },
    { kind: 'propXUp', propKey: 'intelligence',  name: 'Intelligence Up',  description: 'Permanently increases Intelligence.' },
    { kind: 'propXUp', propKey: 'perception',    name: 'Perception Up',    description: 'Permanently increases Perception.' },
    { kind: 'winner',    name: 'Winner',           description: 'Guarantees wins for the next N events (1.5× stamina cost).' },
  ] satisfies SkillEntry[],

  teamSkillPool: [
    { kind: 'goodAsNew',  name: 'Good As New',   description: 'Refills all stamina and clears all loss statuses. Reduces all props slightly.' },
    { kind: 'horsePower', name: 'Horse Power',   description: 'Permanently boosts stamina and speed for all heroes. Reduces all props slightly.' },
    { kind: 'radarSight', name: 'Radar Sight',   description: 'Reveals event requirements on the radar chart at all times.' },
    { kind: 'nearMiss',   name: 'Near Miss',     description: 'Permanently reduces the missed-events count.' },
    { kind: 'timeWarp',   name: 'Time Warp',     description: 'Extends the deadline of all active events.' },
    { kind: 'clone',      name: 'Clone',         description: 'Allows one hero to fill both slots in a 2-hero event alone.' },
  ] satisfies SkillEntry[],
};
