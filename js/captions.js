// Captions courtes en anglais, dans l'esprit "From Both Sides". Hors ligne.
// Elles combinent le sujet choisi, l'ambiance mesurée (nuit, noir et blanc, heure dorée…)
// et ce que l'image montre (beaucoup de ciel, de vert, de vide, des lignes fortes…).

// [clé, libellé, famille] : la famille sert à la recette Snapseed (advice.js)
export const SUBJECTS = [
  ['rue', 'Rue', 'rue'], ['architecture', 'Architecture', 'architecture'], ['monument', 'Monument', 'monument'],
  ['lumieres', 'Nuit et lumières', 'lumieres'], ['personnes', 'Portrait', 'personnes'], ['foule', 'Foule et vie', 'personnes'],
  ['nature', 'Nature', 'nature'], ['paysage', 'Paysage', 'nature'], ['mer', 'Mer et eau', 'nature'],
  ['ciel', 'Ciel et nuages', 'nature'], ['fleurs', 'Fleurs et détails', 'nature'], ['animaux', 'Animaux', 'nature'],
  ['reflets', 'Reflets et ombres', 'rue'], ['abstrait', 'Formes et abstrait', 'architecture'], ['transport', 'Transports', 'rue'],
  ['interieur', 'Cafés et intérieurs', 'rue'], ['cuisine', 'Cuisine', 'rue'], ['sport', 'Sport et mouvement', 'personnes'],
  ['fete', 'Fête et concert', 'lumieres'], ['voyage', 'Voyage', 'rue'], ['meteo', 'Pluie, neige, brume', 'rue']
];
export const familyOf = k => (SUBJECTS.find(s => s[0] === k) || [0, 0, 'rue'])[2];

const SUBJ = {
  rue: ['The street tells two stories at once.', 'Same path, two directions.', 'Ordinary street. Unusual angle.', 'Every corner is a stage if you wait long enough.', 'Nobody looks up. That\'s where I look.', 'A street is just a story nobody finished.', 'Walk slower. The city talks.'],
  architecture: ['Look up. The city was always there.', 'Every facade has a front and a back.', 'Lines that lead nowhere and everywhere.', 'Built to be looked up to.', 'Some corners were designed to be remembered.', 'Stone, patience and a bit of light.', 'The building doesn\'t move. I do.'],
  monument: ['Everyone photographs it. Few look at what surrounds it.', 'A landmark from the front. Just a neighbour from the side.', 'The icon, seen from the street that lives with it.', 'Close enough to frame. Far enough to stay untouchable.', 'Postcard view? I took the other one.'],
  lumieres: ['Light doesn\'t ask for attention. It takes it.', 'In the dark, every light becomes a story.', 'Glow on one side. Shadows on the other.', 'The city goes dark. The lights keep talking.', 'Neon is the city\'s handwriting.', 'Night is just day with better secrets.'],
  personnes: ['A face is a whole street of stories.', 'Some people carry the light with them.', 'The look says what the words don\'t.', 'One second, one person, one story.', 'Seen, not just photographed.'],
  foule: ['People pass. The city stays.', 'Strangers, sharing the same frame for one second.', 'Everyone is the main character of their own street.', 'A hundred stories crossing, none of them stopping.', 'Rush hour has its own choreography.'],
  nature: ['Between concrete and leaves, a quiet balance.', 'Green is a kind of silence.', 'Nature doesn\'t pose. It just stays.', 'Slow down. The leaves already have.', 'The quietest frame I took all week.'],
  paysage: ['Room to breathe, all the way to the horizon.', 'Small me, big world.', 'The horizon is a line I keep chasing.', 'Some places make you lower your voice.', 'Far from the noise, close to the point.'],
  mer: ['The sea never says the same thing twice.', 'Water remembers every light.', 'Salt, wind and a horizon that won\'t stay still.', 'The tide takes everything, except this moment.', 'Blue on blue, and one line between them.'],
  ciel: ['Half the picture is sky. That\'s the point.', 'Clouds are the only thing in a hurry here.', 'The sky did the composition. I just pressed.', 'Look up more often.', 'A ceiling that changes every minute.'],
  fleurs: ['The smallest things ask for the closest look.', 'Details are where the story hides.', 'Fragile, and still standing.', 'A whole season in one petal.', 'Get closer. Then closer again.'],
  animaux: ['It looked at me first.', 'No pose, no script, just presence.', 'Wild for a second, then gone.', 'Some subjects don\'t care about your settings.', 'Patience was the real lens.'],
  reflets: ['Two versions of the same street.', 'The puddle saw it first.', 'Shadows tell the other half of the story.', 'Reality, and its quieter twin.', 'Light on one side, its echo on the other.'],
  abstrait: ['Shapes before meaning.', 'Lines, curves and nothing to explain.', 'Look long enough and it stops being a wall.', 'Geometry in an ordinary place.', 'Not everything needs a subject.'],
  transport: ['Everyone going somewhere. Me, staying.', 'Doors close. Stories keep moving.', 'The in-between is my favourite place.', 'Departures are just stories starting.', 'Window seat, always.'],
  interieur: ['Inside, the city slows down.', 'Coffee, light, and nowhere to be.', 'Some rooms hold the light better than others.', 'The quiet side of the window.', 'Stay a little longer.'],
  cuisine: ['Made by hand, eaten too fast.', 'The best stories start at a table.', 'Colour, steam and a little patience.', 'Taste it with your eyes first.', 'Simple things, done slowly.'],
  sport: ['Motion, frozen for a second.', 'All the effort, in one frame.', 'Speed is easier to feel than to photograph.', 'The moment before everything changes.', 'Sweat, light and a split second.'],
  fete: ['The music is still in the picture.', 'Lights, noise, and a moment worth keeping.', 'Everyone was dancing. I was framing.', 'Some nights are louder than others.', 'Joy has a colour, and it moves.'],
  voyage: ['Far from home, close to the frame.', 'New place, same eyes.', 'I came as a visitor and left with a story.', 'Every journey has its other side.', 'Lost on purpose.'],
  meteo: ['Bad weather, good light.', 'The rain wrote on everything.', 'Fog turns streets into rumours.', 'Grey days have their own colour.', 'The weather chose the mood. I agreed.']
};

// Ambiance mesurée
const MOOD = {
  night: ['After dark, the city shows its other side.', 'Night keeps what the day forgets.', 'Same place, different city after dark.'],
  bw: ['Take the colour away. The story remains.', 'Black, white, and everything in between.', 'Without colour, only what matters stays.'],
  overcast: ['Grey sky, honest light.', 'No sun to flatter it. It holds anyway.', 'Soft light, no shadows to hide behind.'],
  golden: ['Golden hour, borrowed for a minute.', 'Warm light, the kind that doesn\'t last.', 'The sun signed this one.'],
  blue: ['Blue hour: the day hasn\'t decided to leave.', 'Cold light, warm memory.', 'Between day and night, a blue pause.'],
  bright: ['Full light, nowhere to hide.', 'Bright day, sharp edges.', 'Light everywhere, and still a story in the shade.'],
  dark: ['Mostly shadow. Just enough light.', 'Darkness doing half the work.', 'What you don\'t see matters too.']
};

// Ce que l'image montre
function traitLines(m, style) {
  const out = [], K = (m && m.colors) || {};
  if (!m) return out;
  if (m.skyFrac > 0.4) out.push('Half sky, half story.', 'Leave room for the sky. It always has something to say.');
  if (K.green > 0.25) out.push('Green, everywhere you look.', 'The city lets nature speak, sometimes.');
  if (K.blue > 0.25 && !style.night) out.push('Blue on blue.', 'A palette borrowed from the sky.');
  if (K.gold > 0.08) out.push('Gold where the light lands.', 'Warm tones, cold air.');
  if (style.lights) out.push('Every window, a different life.', 'Small lights, big night.');
  if (m.lines && m.lines.vertical && m.lines.vertical.strength > 0.08) out.push('Straight lines, crooked stories.', 'Verticals all the way up.');
  if (Math.abs(m.balance || 0) < 0.1 && m.interest && Math.abs(m.interest.x - 0.5) < 0.08) out.push('Dead centre. On purpose.', 'Symmetry, almost.');
  if (m.skyFrac < 0.05 && m.sd > 60) out.push('Full frame, no escape.', 'Nothing wasted in this frame.');
  if (m.meanSat > 0.4 && !style.bw) out.push('Colour, turned all the way up.', 'Loud colours, quiet moment.');
  return out;
}

const BOTH = ['Because nothing reveals itself from only one side.', 'From both sides, always.', 'There\'s always another side to it.', 'One frame, two sides.'];

const TAGS = {
  rue: ['#streetphotography', '#streetlife'], architecture: ['#architecturephotography', '#lookup'], monument: ['#landmark', '#travelphotography'],
  lumieres: ['#nightphotography', '#citylights'], personnes: ['#portraitphotography', '#humanstories'], foule: ['#streetphotography', '#peoplewatching'],
  nature: ['#naturephotography', '#greenery'], paysage: ['#landscapephotography', '#horizon'], mer: ['#seascape', '#waterscape'],
  ciel: ['#skyporn', '#cloudscape'], fleurs: ['#macrophotography', '#details'], animaux: ['#animalphotography', '#wildlife'],
  reflets: ['#reflections', '#shadowplay'], abstrait: ['#abstractphotography', '#minimalism'], transport: ['#transportphotography', '#inbetween'],
  interieur: ['#interiors', '#cafevibes'], cuisine: ['#foodphotography', '#foodstories'], sport: ['#sportsphotography', '#inmotion'],
  fete: ['#concertphotography', '#nightlife'], voyage: ['#travelphotography', '#wanderlust'], meteo: ['#rainyday', '#moodygrams']
};

function moodsOf(m, style) {
  const K = (m && m.colors) || {}, res = [];
  if (style.night) res.push('night');
  if (style.bw) res.push('bw');
  if (style.overcast) res.push('overcast');
  if (!style.night && !style.bw && (K.gold > 0.06 || (m && m.cast && m.cast.rb > 0.06))) res.push('golden');
  if (!style.night && !style.bw && m && m.mean < 110 && K.blue > 0.2) res.push('blue');
  if (m && m.mean > 165) res.push('bright');
  if (style.lowkey && !style.night) res.push('dark');
  return res;
}

const hashCity = s => '#' + (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
// Tirage stable par photo, qui avance avec « Autres idées »
function picker(seed, salt) {
  let x = (seed * 7919 + salt * 104729) % 2147483647 || 1;
  return arr => { x = (x * 48271) % 2147483647; return arr[x % arr.length]; };
}
const salt = m => Math.round((m && (m.mean * 13 + m.sd * 7 + (m.width || 0))) || 1);

// seed : pour proposer d'autres variantes à chaque appui sur "Autres idées"
export function makeCaptions({ style, measures, subject, place, series, number, seed = 0 }) {
  const pick = picker(seed + 1, salt(measures));
  const subj = SUBJ[subject] || SUBJ.rue;
  const moodPool = moodsOf(measures, style).flatMap(k => MOOD[k]);
  const traits = traitLines(measures, style);

  const tags = ['#frombothsides'];
  if (place) tags.push(hashCity(place));
  tags.push(...(TAGS[subject] || TAGS.rue));
  if (style.bw) tags.push('#blackandwhitephotography');
  if (style.night && subject !== 'lumieres') tags.push('#nightphotography');
  tags.push('#k1');
  const tagStr = [...new Set(tags)].join(' ');
  const head = series ? `${series}${number ? ' #' + String(number).padStart(3, '0') : ''}\n` : '';

  // trois formes différentes : le sujet, ce que l'image montre, l'esprit From Both Sides
  const a = pick(subj);
  let b = pick(traits.length ? traits : moodPool.length ? moodPool : subj);
  if (b === a) b = pick(moodPool.length ? moodPool : subj);
  const c = moodPool.length ? pick(moodPool) : pick(subj);
  return [
    `${head}${a}\n\n${tagStr}`,
    `${head}${b}${place ? '\n' + place + '.' : ''}\n\n${tagStr}`,
    `${head}${c}\n${pick(BOTH)}\n\n${tagStr}`
  ];
}

// Idées de titres courts pour le blog
const TITLE = {
  night: ['After dark', 'Night shift', 'Last light'], bw: ['In grey', 'Monochrome', 'Bones of the city'],
  overcast: ['Grey day', 'Soft light'], golden: ['Golden minute', 'Warm side'], blue: ['Blue hour', 'Between'],
  bright: ['Full light', 'Noon'], dark: ['Mostly shadow', 'Low key']
};
const TITLE_SUBJ = {
  rue: ['Crossing', 'Corner', 'Passing by'], architecture: ['Facade', 'Look up', 'Stone'], monument: ['The other view', 'Landmark'],
  lumieres: ['Glow', 'Neon'], personnes: ['Face', 'Presence'], foule: ['Rush', 'Strangers'], nature: ['Green', 'Quiet'],
  paysage: ['Horizon', 'Far'], mer: ['Tide', 'Salt'], ciel: ['Up there', 'Clouds'], fleurs: ['Detail', 'Fragile'],
  animaux: ['Eye contact', 'Wild'], reflets: ['Twin', 'Echo'], abstrait: ['Shapes', 'Lines'], transport: ['In transit', 'Departure'],
  interieur: ['Inside', 'Window seat'], cuisine: ['At the table', 'Slow food'], sport: ['Motion', 'Split second'],
  fete: ['Loud night', 'Encore'], voyage: ['Elsewhere', 'Postcard'], meteo: ['Rain', 'Fog']
};
export function titleIdeas({ style, measures, subject, place, seed = 0 }) {
  const pick = picker(seed + 3, salt(measures));
  const moods = moodsOf(measures, style).flatMap(k => TITLE[k]);
  const s = TITLE_SUBJ[subject] || TITLE_SUBJ.rue;
  const ideas = [pick(s), moods.length ? pick(moods) : pick(s)];
  if (place) ideas.push(`${pick(s)}, ${place}`);
  return [...new Set(ideas)];
}

// Débuts de phrase pour raconter l'histoire derrière la photo
export const STORY_STARTERS = [
  ['Où j\'étais', 'I was '], ['Ce qui m\'a arrêté', 'What stopped me was '], ['Ce que je ressentais', 'It felt like '],
  ['Juste avant', 'A second before, '], ['L\'autre côté', 'From the other side, '], ['Pourquoi elle', 'I kept this one because ']
];
