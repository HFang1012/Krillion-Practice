/**
 * Broad topic for a question, from its wording. First matching rule wins, so
 * narrower rules (a dish named after a country) sit above wider ones (country).
 */
export const TOPICS = [
  'Geography',
  'Animals & nature',
  'Food & drink',
  'Movies & TV',
  'Music',
  'Games',
  'Sports & fitness',
  'Books & myth',
  'History & religion',
  'Science & body',
  'Famous people',
  'Tech & brands',
  'Fashion & beauty',
  'Transport & travel',
  'Work & money',
  'Words & language',
  'Everyday things',
]

const RULES = [
  // Animals before food, so "an animal that eats fish" is about animals.
  ['Animals & nature', /\b(animals?|mammals?|reptiles?|birds?|fish|insects?|arachnids?|spiders?|sharks?|whales?|primates?|dinosaurs?|creatures?|cryptids?|marsupials?|rodents?|beetles?|crabs?|crustaceans?|owls?|parrots?|turtles?|tortoises?|waterfowl|prey|pets?|breeds?|species|habitats?|flowers?|trees?|plants?|mushrooms?|weather|clouds?|amphibians?|songbirds?|mollusks?|shellfish|cats?|dogs?)\b/i],
  // Food before places and brands: "Italian dish", "chocolate brand".
  ['Food & drink', /\b(dish|dishes|food|foods|drinks?|fruits?|vegetables?|berry|berries|legumes?|cuisine|cooking|sauces?|dip|condiments?|dressing|pasta|salad|soup|cake|pastry|doughnuts?|dumplings?|pancakes?|flatbread|bread|cereal|cheese|chocolates?|ice cream|candy|snacks?|tea|coffee|juice|milk|water brand|beef|meat|spices?|herbs?|ingredients?|fast food|restaurants?|nutrition|diet|vitamins?|potato(es)?|nuts?|leafy|apple variety|pies?|sandwich(es)?|pizza|toppings?|menu|curry|curries|cocktails?|sausages?|desserts?|eggs|chili|chefs?|baking)\b/i],
  ['Fashion & beauty', /\b(clothing|clothes|shirts?|dress(es)?|jeans|shoes?|boots?|hats?|bags?|jewel(le)?ry|formal wear|fashion|hair|nail|skincare|makeup|cosmetic|perfume|fragrance|shampoo|deodorant|sunglasses|watch brand|facial hair|hairstyles?|fabrics?|textiles?|beauty|salon)\b/i],
  ['Transport & travel', /\b(vehicles?|cars?(?! movies)|bicycles?|bikes?|boats?|ships?|trains?|airlines?|airplanes?|aircraft|airports?|travel|transport(ation)?|hotels?|ride|wheels)\b/i],
  ['Tech & brands', /\bbrands?\b/i],
  ['Sports & fitness', /\b(sports?|athletes?|olympics?|nba|nfl|mlb|nhl|fifa|world cup|premier league|la liga|ipl|afl|golfers?|tennis|formula 1|soccer|football|basketball|cricket|rugby|hockey|goalkeeper|stadium|gym|exercises?|calisthenics|yoga|martial arts?|boxing|(?<!justice )league(?! of legends)|teammates?|racquet|ball|golf)\b/i],
  ['Games', /\b(video games?|pok[eé]mon|minecraft|mario|zelda|sonic|kirby|smash bros|valorant|overwatch|league of legends|apex|chess|monopoly|wordle|playstation|nintendo|xbox|gaming|esports|games?(?! show| of thrones))\b/i],
  ['Books & myth', /\b(books?|novels?|authors?|literary|poems?|shakespeare|seuss|fairy tales?|harry potter|goodreads|manga|roald dahl|stephen king|lord of the rings|magazines?|comics?|vampires?|werewolf|werewolves|ghosts?|gods?|goddess(es)?|mythology|cryptid)\b/i],
  ['Movies & TV', /\b(movies?|films?|tv|shows?|sitcoms?|series|netflix|hbo|disney|pixar|dreamworks|imdb|oscars?|anime|actors?|actress|directors?|directed|marvel|mcu|avengers|justice league|batman|superman|superheroe?s?|superpowers?|villains?|shrek|toy story|friends character|the office|seinfeld|game of thrones|sesame street|scooby|avatar|ghibli|transformers|star wars|james bond|talk show|game show|stage show|nolan|spielberg|wes anderson|princess|robot|attack on titan|one piece|naruto|cars movies|looney tunes|star trek|cartoons?|breaking bad|simpsons|saturday night live|comedians?)\b/i],
  ['Music', /\b(songs?|albums?|music|musical|rappers?|rap|bands?|girl group|spotify|composers?|instruments?|beatles|queen song|drake|nursery rhymes?|dance|podcasts?|festival)\b/i],
  ['History & religion', /\b(wars?|empires?|ancient|civilizations?|roman|alexander|soviet|cold war|medieval|renaissance|history|historic|religions?|religious|bible|christianity|islam|judaism|hinduism|buddhism|prayer|sacred|philosophers?|military|world leader|banknote|presidents?|monarchs?)\b/i],
  ['Geography', /\b(country|countries|city|cities|capitals?|states?|provinces?|territory|territories|regions?|continents?|islands?|rivers?|lakes?|seas?|oceans?|gulf|bay|deserts?|mountains?|glaciers?|national parks?|landmarks?|wonders|flags?|borders?|currency|currencies|nationality|metro|europe|european|asia|asian|africa|african|americas?|caribbean|mediterranean|oceania|equator|uk|us city|towns?|airports?|universit(y|ies))\b/i],
  ['Science & body', /\b(elements?|chemical|atoms?|particles?|physicists?|scientists?|planets?|moons?|solar system|space|rocks?|minerals?|gemstones?|metals?|alloys?|math|symbols?|graphs?|charts?|units?|si|prefix|state of matter|body|bones?|muscles?|hormones?|medical|disease|vaccines?|injury|condition|scans?|organs?|blood|skin|human|eye|head|science|fallacy|energy|eon|engineering|geologic|sky|astronauts?|cosmonauts?|surgery|inventions?|gas|constellations?|shapes?|geometric|phobias?|symptoms?|medicine|bodily|biological|environmental)\b/i],
  ['Famous people', /\b(famous|someone|anyone|person who|people named|instagram|youtubers?|twitch|streamers?|followers|subscribers|host|artists?|billionaires?|celebrit(y|ies))\b/i],
  ['Tech & brands', /\b(apps?|websites?|software|program|application|microsoft|google|apple|amazon|windows|macos|iphone|phones?|smartphone|computers?|operating system|email|social media|platform|tiktok|youtube|company|companies|chains?|logo|car|cars|internet|online|browsers?|keyboard|search engine|fonts?|carrier|provider)\b/i],
  ['Work & money', /\b(jobs?|occupations?|careers?|finance|financial|stocks?|pay|paying|money|bills?|cash|ceos?|advertising|banks?|insurance|tax|license|permit|department|s&p|fortune 500|delivery service|office supply)\b/i],
  ['Words & language', /\b(languages?|words?|palindromes?|letters?|vowels?|nouns?|spell|nose|first names|suffix|-ese|-ish|-an\b|-graphy)/i],
]

/** Index into TOPICS. Falls back to Everyday things. */
export function topicOf(text) {
  for (const [topic, pattern] of RULES) if (pattern.test(text)) return TOPICS.indexOf(topic)
  return TOPICS.length - 1
}
