export const fieldGuide = [
  {polishName:'Borowik szlachetny', scientificName:'Boletus edulis', category:'Jadalny',
    description:'Pod brązowym kapeluszem ma rurki. Bywa mylony z goryczakiem żółciowym.'},
  {polishName:'Pieprznik jadalny', scientificName:'Cantharellus cibarius', category:'Jadalny',
    description:'Od spodu kapelusza ma grube fałdy zbiegające na trzon. Podobnie ubarwiona lisówka pomarańczowa ma cienkie blaszki.'},
  {polishName:'Goryczak żółciowy', scientificName:'Tylopilus felleus', category:'Niejadalny',
    description:'U dojrzałych okazów pory nabierają różowego odcienia. Może przypominać borowika szlachetnego.'},
  {polishName:'Muchomor zielonawy (sromotnikowy)', scientificName:'Amanita phalloides', category:'Śmiertelnie trujący',
    description:'Ma jasne blaszki, a u podstawy trzonu workowatą pochwę. Bywa mylony m.in. z zielonymi gołąbkami.'},
  {polishName:'Muchomor jadowity', scientificName:'Amanita virosa', category:'Śmiertelnie trujący',
    description:'Biały muchomor, którego można pomylić z pieczarką. Sama barwa kapelusza nie pozwala określić gatunku.'},
  {polishName:'Podgrzybek brunatny', scientificName:'Imleria badia', category:'Jadalny',
    description:'Najczęściej rośnie w lasach iglastych i mieszanych. Pod brązowym kapeluszem ma pory, które mogą sinieć pod naciskiem.'},
  {polishName:'Mleczaj rydz', scientificName:'Lactarius deliciosus', category:'Jadalny',
    description:'Po uszkodzeniu wydziela pomarańczowe mleczko. Jednym z podobnych gatunków jest mleczaj wełnianka.'},
  {polishName:'Mleczaj wełnianka', scientificName:'Lactarius torminosus', category:'Trujący',
    description:'Brzeg kapelusza jest pokryty włoskami. Gatunek można spotkać w sąsiedztwie brzóz.'},
  {polishName:'Lisówka pomarańczowa', scientificName:'Hygrophoropsis aurantiaca', category:'Niejadalna',
    description:'Ma cienkie, gęsto ułożone blaszki zbiegające na trzon. Przypomina pieprznika jadalnego.'},
  {polishName:'Muchomor czerwony', scientificName:'Amanita muscaria', category:'Trujący',
    description:'Kapelusz bywa czerwony lub pomarańczowy. Zwykle pokrywają go jasne plamki.'},
  {polishName:'Muchomor plamisty', scientificName:'Amanita pantherina', category:'Silnie trujący',
    description:'Ma brązowawy kapelusz z jasnymi łatkami i biały pierścień na trzonie.'},
];

export const lookAlikesSource = 'https://www.lasy.gov.pl/pl/informacje/publikacje/do-poczytania/plakat-o-grzybach';

const lookAlikePairs = [
  [{polishName:'Borowik szlachetny', scientificName:'Boletus edulis'},
   {polishName:'Goryczak żółciowy', scientificName:'Tylopilus felleus'}],
  [{polishName:'Pieprznik jadalny', scientificName:'Cantharellus cibarius'},
   {polishName:'Lisówka pomarańczowa', scientificName:'Hygrophoropsis aurantiaca'}],
  [{polishName:'Muchomor zielonawy', scientificName:'Amanita phalloides'},
   {polishName:'Gołąbki o zielonych kapeluszach', scientificName:'Russula spp.'}],
  [{polishName:'Muchomor jadowity', scientificName:'Amanita virosa'},
   {polishName:'Pieczarki', scientificName:'Agaricus spp.'}],
  [{polishName:'Mleczaj rydz', scientificName:'Lactarius deliciosus'},
   {polishName:'Mleczaj wełnianka', scientificName:'Lactarius torminosus'}],
  [{polishName:'Muchomor czerwony', scientificName:'Amanita muscaria'},
   {polishName:'Muchomor plamisty', scientificName:'Amanita pantherina'}],
];

export function findLookAlikes(scientificName: string) {
  const name = scientificName.trim().toLowerCase();
  return lookAlikePairs.flatMap(([first, second]) => {
    if (first.scientificName.toLowerCase() === name) return [second];
    if (second.scientificName.toLowerCase() === name) return [first];
    return [];
  });
}
