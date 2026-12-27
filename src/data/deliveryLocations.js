/**
 * Single source of truth for all Bonlee Kenya delivery counties and towns.
 * Used across checkout, buyer delivery addresses, seller delivery zones,
 * order tracking, search filters, logistics, couriers, and pickup stations.
 */
export const DELIVERY_LOCATIONS = {
  "Baringo": ["Kabarnet", "Eldama Ravine", "Marigat"],
  "Bomet": ["Bomet Town", "Sotik", "Longisa", "Chepalungu"],
  "Bungoma": ["Bungoma Town", "Webuye", "Kimilili", "Chwele", "Bumula"],
  "Busia": ["Busia Town", "Malaba", "Nambale", "Butula"],
  "Elgeyo-Marakwet": ["Iten", "Kapsowar", "Chepkorio"],
  "Embu": ["Embu Town", "Runyenjes", "Siakago", "Manyatta"],
  "Garissa": ["Garissa Town", "Dadaab", "Balambala"],
  "Homa Bay": ["Homa Bay Town", "Oyugis", "Kendubay", "Mbita"],
  "Isiolo": ["Isiolo Town", "Merti", "Garbatulla"],
  "Kajiado": ["Ngong", "Kajiado Town", "Kitengela", "Ongata Rongai", "Kiserian"],
  "Kakamega": ["Kakamega Town", "Mumias", "Butere", "Lugari", "Khwisero"],
  "Kericho": ["Kericho Town", "Litein", "Kipkelion", "Londiani"],
  "Kiambu": ["Kiambu Town", "Thika", "Ruiru", "Juja", "Limuru", "Kikuyu", "Githunguri"],
  "Kilifi": ["Kilifi Town", "Malindi", "Watamu", "Mariakani", "Mtwapa"],
  "Kirinyaga": ["Kerugoya", "Kutus", "Sagana", "Wang'uru"],
  "Kisii": ["Kisii Town", "Ogembo", "Nyamache", "Suneka"],
  "Kisumu": ["Kisumu CBD", "Milimani", "Kondele", "Mamboleo", "Maseno", "Ahero"],
  "Kitui": ["Kitui Town", "Mwingi", "Mutomo", "Kibwezi"],
  "Kwale": ["Kwale Town", "Ukunda", "Msambweni", "Kinango"],
  "Laikipia": ["Nanyuki", "Rumuruti", "Nyahururu"],
  "Lamu": ["Lamu Town", "Mpeketoni", "Witu"],
  "Machakos": ["Machakos Town", "Athi River", "Mlolongo", "Syokimau", "Kitengela", "Kangundo"],
  "Makueni": ["Wote", "Mtito Andei", "Kibwezi", "Makindu"],
  "Mandera": ["Mandera Town", "Elwak", "Rhamu"],
  "Marsabit": ["Marsabit Town", "Moyale", "Loiyangalani"],
  "Meru": ["Meru Town", "Maua", "Nkubu", "Timau", "Chuka"],
  "Migori": ["Migori Town", "Rongo", "Awendo", "Kehancha"],
  "Mombasa": ["Mombasa CBD", "Nyali", "Bamburi", "Likoni", "Kisauni", "Changamwe", "Shanzu", "Mtwapa"],
  "Murang'a": ["Murang'a Town", "Kangema", "Kandara", "Maragua", "Kigumo"],
  "Nairobi": ["Westlands", "CBD", "Kilimani", "Kileleshwa", "Karen", "Runda", "Lavington", "Ngong Rd", "Thika Rd", "Ruaka", "Kasarani", "Embakasi", "Donholm", "Buruburu", "South C", "South B", "Langata", "Kawangware", "Kibera"],
  "Nakuru": ["Nakuru CBD", "Milimani", "Section 58", "Njoro", "Naivasha", "Gilgil", "Molo"],
  "Nandi": ["Kapsabet", "Nandi Hills", "Kobujoi"],
  "Narok": ["Narok Town", "Kilgoris", "Ololulung'a"],
  "Nyamira": ["Nyamira Town", "Keroka", "Nyansiongo"],
  "Nyandarua": ["Ol Kalou", "Engineer", "Njabini", "Mai Mahiu"],
  "Nyeri": ["Nyeri Town", "Karatina", "Othaya", "Mukurweini"],
  "Samburu": ["Maralal", "Baragoi", "Wamba"],
  "Siaya": ["Siaya Town", "Bondo", "Ugunja", "Ukunda"],
  "Taita-Taveta": ["Voi", "Taveta", "Mwatate", "Wundanyi"],
  "Tana River": ["Hola", "Garsen", "Madogo"],
  "Tharaka-Nithi": ["Chuka", "Marimanti", "Kathwana"],
  "Trans Nzoia": ["Kitale", "Kiminini", "Endebess"],
  "Turkana": ["Lodwar", "Kakuma", "Lokichogio"],
  "Uasin Gishu": ["Eldoret CBD", "Kapsoya", "Elgon View", "Pioneer", "Langas", "Kimumu", "Moiben", "Turbo"],
  "Vihiga": ["Mbale", "Luanda", "Maseno", "Hamisi"],
  "Wajir": ["Wajir Town", "Habashwein", "Tarbaj"],
  "West Pokot": ["Kapenguria", "Makutano", "Sigor"]
};

export const DELIVERY_COUNTY_NAMES = Object.keys(DELIVERY_LOCATIONS).sort((a, b) =>
  a.localeCompare(b)
);

const COUNTY_ALIASES = {
  "uasin gishu (eldoret)": "Uasin Gishu",
  "elgeyo marakwet": "Elgeyo-Marakwet",
  "taita taveta": "Taita-Taveta",
};

const norm = (value) => String(value || "").trim().toLowerCase();

export function normalizeDeliveryCounty(county) {
  const clean = String(county || "").trim();
  if (!clean) return "";
  if (Object.prototype.hasOwnProperty.call(DELIVERY_LOCATIONS, clean)) {
    return clean;
  }
  const n = norm(clean);
  if (COUNTY_ALIASES[n]) return COUNTY_ALIASES[n];
  return DELIVERY_COUNTY_NAMES.find((c) => norm(c) === n) || clean;
}

export function getTownsForDeliveryCounty(county) {
  const canonical = normalizeDeliveryCounty(county);
  return DELIVERY_LOCATIONS[canonical] ? [...DELIVERY_LOCATIONS[canonical]] : [];
}

export function isValidDeliveryLocation(county, town) {
  const canonicalCounty = normalizeDeliveryCounty(county);
  if (!canonicalCounty || !Object.prototype.hasOwnProperty.call(DELIVERY_LOCATIONS, canonicalCounty)) {
    return false;
  }
  const targetTown = norm(town);
  if (!targetTown) return false;
  return DELIVERY_LOCATIONS[canonicalCounty].some((t) => norm(t) === targetTown);
}

export function getCanonicalTown(county, town) {
  const towns = getTownsForDeliveryCounty(county);
  const targetTown = norm(town);
  if (!targetTown) return "";
  return towns.find((t) => norm(t) === targetTown) || "";
}
