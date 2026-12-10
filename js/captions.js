// Captions courtes en anglais, dans l'esprit "From Both Sides". Hors ligne.

const LINES = {
  architecture: {
    overcast: [
      'Grey sky. Stone that doesn\'t need the sun.',
      'No light to flatter it. It stands anyway.',
      'Built to be looked up to.',
      'The sky gave nothing. The stone gave everything.',
      'Some corners were designed to be remembered.'
    ],
    night: [
      'The city goes dark. The lights keep talking.',
      'By night, the facades keep their secrets.',
      'Same street. Different city after dark.'
    ],
    bw: [
      'Take the colour away. The lines remain.',
      'Black, white, and everything in between.',
      'Iron balconies, stone silence.',
      'Without colour, the city shows its bones.'
    ],
    day: [
      'Every facade has a front and a back.',
      'Look up. The city was always there.',
      'Lines that lead nowhere and everywhere.'
    ]
  },
  monument: {
    any: [
      'Everyone photographs it. Few look at what surrounds it.',
      'Close enough to frame. Far enough to stay untouchable.',
      'A landmark from the front. Just a neighbour from the side.',
      'The icon, seen from the street that lives with it.'
    ]
  },
  rue: {
    night: [
      'Red lights, dark walls, one last glow.',
      'The street keeps moving when the sky gives up.',
      'Between the buildings, the last light of the day.'
    ],
    any: [
      'The street tells two stories at once.',
      'Same path, two directions.',
      'Ordinary street. Unusual angle.'
    ]
  },
  lumieres: {
    any: [
      'Light doesn\'t ask for attention. It takes it.',
      'In the dark, every light becomes a story.',
      'Glow on one side. Shadows on the other.',
      'They came for the lights. I stayed for the silhouettes.'
    ]
  },
  personnes: {
    any: [
      'People pass. The city stays.',
      'Strangers, sharing the same frame for one second.',
      'Everyone is the main character of their own street.'
    ]
  },
  nature: {
    any: [
      'The city lets nature speak, sometimes.',
      'Between concrete and leaves, a quiet balance.'
    ]
  }
};

const TAGS = {
  architecture: '#architecturephotography', monument: '#landmark', rue: '#streetphotography',
  lumieres: '#nightphotography', personnes: '#streetphotography', nature: '#urbannature'
};

export const SUBJECTS = [
  ['architecture', 'Architecture'], ['monument', 'Monument'], ['rue', 'Rue'],
  ['lumieres', 'Lumières'], ['personnes', 'Personnes'], ['nature', 'Nature']
];

export function guessSubject(style) {
  if (style.night && style.lights && !style.architecture) return 'lumieres';
  if (style.night) return 'rue';
  if (style.architecture) return 'architecture';
  return 'rue';
}

function moodOf(style) {
  if (style.night) return 'night';
  if (style.bw) return 'bw';
  if (style.overcast) return 'overcast';
  return 'day';
}

const hashCity = s => '#' + (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');

// seed : pour proposer d'autres variantes à chaque appui sur "Autres idées"
export function makeCaptions({ style, subject, place, series, number, seed = 0 }) {
  const bank = LINES[subject] || LINES.rue;
  const mood = moodOf(style);
  let pool = [...(bank[mood] || []), ...(bank.any || [])];
  if (!pool.length) pool = [...Object.values(bank).flat()];
  if (style.bw && subject !== 'architecture') pool.push(...LINES.architecture.bw.slice(0, 2));
  const pick = k => pool[(seed * 3 + k) % pool.length];

  const tags = ['#frombothsides'];
  if (place) tags.push(hashCity(place));
  tags.push(TAGS[subject] || '#streetphotography');
  if (style.bw) tags.push('#blackandwhitephotography');
  tags.push('#k1');
  const tagStr = [...new Set(tags)].join(' ');
  const head = series ? `${series}${number ? ' #' + String(number).padStart(3, '0') : ''}\n` : '';

  const a = pick(0), b = pick(1), c = pick(2);
  return [
    `${head}${a}\n\n${tagStr}`,
    `${head}${b}${place ? ' ' + place + '.' : ''}\n\n${tagStr}`,
    `${head}${c}\nBecause nothing reveals itself from only one side.\n\n${tagStr}`
  ];
}
