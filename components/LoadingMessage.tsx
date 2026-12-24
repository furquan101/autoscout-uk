import React from 'react';

const FUN_WORDS = [
  'Accomplishing', 'Actioning', 'Actualizing', 'Architecting', 'Baking', 'Beaming',
  "Beboppin'", 'Befuddling', 'Billowing', 'Blanching', 'Bloviating', 'Boogieing',
  'Boondoggling', 'Booping', 'Bootstrapping', 'Brewing', 'Bunning', 'Burrowing',
  'Calculating', 'Canoodling', 'Caramelizing', 'Cascading', 'Catapulting',
  'Cerebrating', 'Channeling', 'Channelling', 'Choreographing', 'Churning',
  'Clauding', 'Coalescing', 'Cogitating', 'Combobulating', 'Composing', 'Computing',
  'Concocting', 'Considering', 'Contemplating', 'Cooking', 'Crafting', 'Creating',
  'Crunching', 'Crystallizing', 'Cultivating', 'Deciphering', 'Deliberating',
  'Determining', 'Dilly-dallying', 'Discombobulating', 'Doing', 'Doodling',
  'Drizzling', 'Ebbing', 'Effecting', 'Elucidating', 'Embellishing', 'Enchanting',
  'Envisioning', 'Evaporating', 'Fermenting', 'Fiddle-faddling', 'Finagling',
  'Flambéing', 'Flibbertigibbeting', 'Flowing', 'Flummoxing', 'Fluttering',
  'Forging', 'Forming', 'Frolicking', 'Frosting', 'Gallivanting', 'Galloping',
  'Garnishing', 'Generating', 'Gesticulating', 'Germinating', 'Gitifying',
  'Grooving', 'Gusting', 'Harmonizing', 'Hashing', 'Hatching', 'Herding', 'Honking',
  'Hullaballooing', 'Hyperspacing', 'Ideating', 'Imagining', 'Improvising',
  'Incubating', 'Inferring', 'Infusing', 'Ionizing', 'Jitterbugging', 'Julienning',
  'Kneading', 'Leavening', 'Levitating', 'Lollygagging', 'Manifesting', 'Marinating',
  'Meandering', 'Metamorphosing', 'Misting', 'Moonwalking', 'Moseying', 'Mulling',
  'Mustering', 'Musing', 'Nebulizing', 'Nesting', 'Newspapering', 'Noodling',
  'Nucleating', 'Orbiting', 'Orchestrating', 'Osmosing', 'Perambulating',
  'Percolating', 'Perusing', 'Philosophising', 'Photosynthesizing', 'Pollinating',
  'Pondering', 'Pontificating', 'Pouncing', 'Precipitating', 'Prestidigitating',
  'Processing', 'Proofing', 'Propagating', 'Puttering', 'Puzzling', 'Quantumizing',
  'Razzle-dazzling', 'Razzmatazzing', 'Recombobulating', 'Reticulating', 'Roosting',
  'Ruminating', 'Sautéing', 'Scampering', 'Schlepping', 'Scurrying', 'Seasoning',
  'Shenaniganing', 'Shimmying', 'Simmering', 'Skedaddling', 'Sketching', 'Slithering',
  'Smooshing', 'Sock-hopping', 'Spelunking', 'Spinning', 'Sprouting', 'Stewing',
  'Sublimating', 'Swirling', 'Swooping', 'Symbioting', 'Synthesizing', 'Tempering',
  'Thinking', 'Thundering', 'Tinkering', 'Tomfoolering', 'Topsy-turvying',
  'Transfiguring', 'Transmuting', 'Twisting', 'Undulating', 'Unfurling',
  'Unravelling', 'Vibing', 'Waddling', 'Wandering', 'Warping', 'Whatchamacalliting',
  'Whirlpooling', 'Whirring', 'Whisking', 'Wibbling', 'Working', 'Wrangling',
  'Zesting', 'Zigzagging',
];

const pickFunWord = () => FUN_WORDS[Math.floor(Math.random() * FUN_WORDS.length)];

interface LoadingMessageProps {
  messages: string[];
  intervalMs?: number;
  className?: string;
}

// Cycles through the provided messages and tags a random fun word onto the end
// of each loop so the skeleton feels alive even on long cache fetches.
export const LoadingMessage = ({ messages, intervalMs = 2200, className = 'text-xs text-gray-400' }: LoadingMessageProps) => {
  const [idx, setIdx] = React.useState(0);
  const [funWord, setFunWord] = React.useState(pickFunWord);
  const total = messages.length + 1;

  React.useEffect(() => {
    const t = setInterval(() => {
      setIdx(i => {
        const next = (i + 1) % total;
        if (next === messages.length) setFunWord(pickFunWord());
        return next;
      });
    }, intervalMs);
    return () => clearInterval(t);
  }, [total, messages.length, intervalMs]);

  const current = idx < messages.length ? messages[idx] : `${funWord}…`;
  return <span className={className}>{current}</span>;
};

export default LoadingMessage;
