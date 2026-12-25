export const FLAGS: Record<string, string> = {
  Australia: '🇦🇺', France: '🇫🇷', Japan: '🇯🇵', USA: '🇺🇸', Brazil: '🇧🇷',
  Nigeria: '🇳🇬', India: '🇮🇳', Canada: '🇨🇦', Ukraine: '🇺🇦', China: '🇨🇳',
  Argentina: '🇦🇷', Senegal: '🇸🇳', Germany: '🇩🇪', Spain: '🇪🇸', Italy: '🇮🇹',
  Mexico: '🇲🇽', 'United Kingdom': '🇬🇧', Russia: '🇷🇺', Kenya: '🇰🇪',
  'Saudi Arabia': '🇸🇦', 'South Korea': '🇰🇷', Netherlands: '🇳🇱', Sweden: '🇸🇪',
  Portugal: '🇵🇹', Turkey: '🇹🇷', Egypt: '🇪🇬', Pakistan: '🇵🇰', Indonesia: '🇮🇩',
};

export const CHART_COLORS = ['#00FFD1', '#C084FC', '#FFB347', '#FF6B9D', '#7DD3FC', '#86EFAC'];

export const COORD_MAP: Record<string, [number, number]> = {
  France: [46, 2], Senegal: [14, -14], Vietnam: [16, 108], Japan: [36, 138],
  Brazil: [-15, -47], Nigeria: [9, 8], China: [35, 105], India: [20, 77],
  'United Kingdom': [55, -3], Germany: [51, 10], Italy: [42, 12], Spain: [40, -4],
  Australia: [-25, 133], Canada: [56, -106], Russia: [61, 105], Ukraine: [49, 32],
  Mexico: [24, -102], Argentina: [-34, -64], USA: [38, -97], Kenya: [-1, 38],
  'South Korea': [36, 128], Netherlands: [52, 5], Sweden: [60, 18], Portugal: [39, -8],
  Turkey: [39, 35], Egypt: [26, 30], Pakistan: [30, 69], Indonesia: [-2, 118],
};

export const DNA_SERVICES = [
  { name: '23andMe', desc: 'Health + ancestry DNA · most popular worldwide', url: 'https://www.23andme.com' },
  { name: 'Ancestry', desc: 'Largest family history database · 18B+ records', url: 'https://www.ancestry.com' },
  { name: 'MyHeritage', desc: 'Best for European origins · family tree builder', url: 'https://www.myheritage.com' },
  { name: 'FamilyTreeDNA', desc: 'Most detailed Y-DNA · mtDNA analysis', url: 'https://www.familytreedna.com' },
  { name: 'LivingDNA', desc: 'Best for African & British ancestry details', url: 'https://www.livingdna.com' },
  { name: 'Geneanet', desc: 'Free genealogy · 6B+ records · strong in France', url: 'https://www.geneanet.org' },
];
