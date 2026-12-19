export const KENYA_COUNTY_TOWNS: Record<string, string[]> = {
  Nairobi: [
    'CBD / City Centre',
    'Westlands',
    'Kilimani',
    'Kasarani',
    'Embakasi',
    'South B / South C',
    'Langata',
    'Kileleshwa',
    'Roysambu',
    'Karen',
  ],
  Mombasa: ['Mombasa CBD', 'Nyali', 'Bamburi', 'Changamwe', 'Likoni', 'Kisauni'],
  Kisumu: ['Kisumu CBD', 'Milimani', 'Kondele', 'Mamboleo', 'Nyalenda', 'Ahero'],
  Nakuru: ['Nakuru CBD', 'Naivasha', 'Milimani', 'Gilgil', 'Molo', 'Lanet'],
  Kiambu: ['Thika', 'Ruiru', 'Kikuyu', 'Kiambu Town', 'Juja', 'Limuru'],
  'Uasin Gishu (Eldoret)': ['Eldoret CBD', 'Langas', 'Kimumu', 'Kapseret', 'Huruma', 'Turbo'],
  Machakos: ['Machakos Town', 'Mlolongo', 'Syokimau', 'Athi River', 'Kangundo'],
  Kajiado: ['Kitengela', 'Ongata Rongai', 'Ngong', 'Kiserian', 'Kajiado Town'],
  Kilifi: ['Kilifi Town', 'Mtwapa', 'Malindi', 'Watamu', 'Mariakani'],
  Nyeri: ['Nyeri CBD', 'Karatina', 'Othaya', 'Naro Moru'],
  Meru: ['Meru CBD', 'Makutano', 'Maua', 'Nkubu'],
  Kakamega: ['Kakamega CBD', 'Mumias', 'Lurambi', 'Malava'],
  Kisii: ['Kisii CBD', 'Nyanchwa', 'Ogembo', 'Suneka'],
  Kericho: ['Kericho CBD', 'Litein', 'Kipkelion', 'Londiani'],
  Laikipia: ['Nanyuki', 'Nyahururu', 'Rumuruti'],
  Nandi: ['Kapsabet', 'Nandi Hills', 'Mosoriot'],
  Baringo: ['Kabarnet', 'Eldama Ravine', 'Marigat'],
  Bomet: ['Bomet Town', 'Sotik', 'Silibwet'],
  Bungoma: ['Bungoma Town', 'Webuye', 'Kimilili', 'Chwele'],
  Busia: ['Busia Town', 'Malaba', 'Nambale'],
  'Elgeyo Marakwet': ['Iten', 'Kapsowar', 'Chepkorio'],
  Embu: ['Embu Town', 'Runyenjes', 'Siakago'],
  Garissa: ['Garissa Town', 'Dadaab', 'Masalani'],
  'Homa Bay': ['Homa Bay Town', 'Mbita', 'Oyugis', 'Kendu Bay'],
  Isiolo: ['Isiolo Town', 'Garbatulla', 'Merti'],
  Kirinyaga: ['Kerugoya', 'Sagana', 'Kutus', 'Wanguru (Mwea)'],
  Kitui: ['Kitui Town', 'Mwingi', 'Mutomo'],
  Kwale: ['Ukunda / Diani', 'Kwale Town', 'Msambweni', 'Lunga Lunga'],
  Lamu: ['Lamu Town', 'Mpeketoni', 'Mokowe'],
  Makueni: ['Wote', 'Mtito Andei', 'Emali', 'Makindu'],
  Mandera: ['Mandera Town', 'Elwak', 'Rhamu'],
  Marsabit: ['Marsabit Town', 'Moyale', 'Laisamis'],
  Migori: ['Migori Town', 'Awendo', 'Rongo', 'Isebania'],
  "Murang'a": ["Murang'a Town", 'Kenol', 'Kangema', 'Maragua'],
  Narok: ['Narok Town', 'Kilgoris', "Ololulung'a"],
  Nyamira: ['Nyamira Town', 'Keroka', 'Nyansiongo'],
  Nyandarua: ['Ol Kalou', 'Engineer', 'Ndaragwa'],
  Samburu: ['Maralal', 'Baragoi', "Archer's Post"],
  Siaya: ['Siaya Town', 'Bondo', 'Ugunja', 'Yala'],
  'Taita Taveta': ['Voi', 'Wundanyi', 'Taveta', 'Mwatate'],
  'Tana River': ['Hola', 'Garsen', 'Bura'],
  'Tharaka-Nithi': ['Chuka', 'Chogoria', 'Kathwana'],
  'Trans Nzoia': ['Kitale CBD', 'Kiminini', 'Endebess'],
  Turkana: ['Lodwar', 'Kakuma', 'Lokichogio'],
  Vihiga: ['Mbale', 'Luanda', 'Chavakali'],
  Wajir: ['Wajir Town', 'Habaswein', 'Buna'],
  'West Pokot': ['Kapenguria', 'Makutano (West Pokot)', 'Sigor'],
};

export const KENYA_COUNTIES: string[] = Object.keys(KENYA_COUNTY_TOWNS);

// Physical collection station blueprints across all 47 Kenyan counties.
// Seeded strictly into the canonical `pickup_stations` collection.
interface StationSeedInput {
  id: string;
  name: string;
  county: string;
  town: string;
  areaNote: string;
  operatingHours?: string;
  feeKES?: number;
  managedBy?: string;
  active?: boolean;
}

const RAW_PICKUP_STATION_SEEDS: StationSeedInput[] = [
  {
    id: 'pp-nrb-cbd-moi',
    name: 'adBay Nairobi CBD Moi Avenue Hub',
    county: 'Nairobi',
    town: 'CBD / City Centre',
    areaNote: 'Bazaar Plaza, 1st Floor Room 104, Moi Avenue',
    operatingHours: 'Mon–Sat 8:00 AM – 7:00 PM',
    feeKES: 100,
  },
  {
    id: 'pp-nrb-cbd-archive',
    name: 'adBay Tom Mboya Parcel Desk',
    county: 'Nairobi',
    town: 'CBD / City Centre',
    areaNote: 'Opposite National Archives, Ground Floor Wing B',
    operatingHours: 'Mon–Sat 8:30 AM – 6:00 PM',
  },
  {
    id: 'pp-nrb-westlands',
    name: 'adBay Westlands Sarit Collection Desk',
    county: 'Nairobi',
    town: 'Westlands',
    areaNote: 'Westlands Commercial Centre, Karuna Rd',
    operatingHours: 'Mon–Sat 8:30 AM – 6:30 PM',
    feeKES: 120,
    managedBy: 'admin',
    active: true,
  },
  {
    id: 'pp-nrb-kilimani',
    name: 'adBay Kilimani Yaya Area Point',
    county: 'Nairobi',
    town: 'Kilimani',
    areaNote: 'Argwings Kodhek Rd, next to TotalEnergies',
    operatingHours: 'Mon–Sat 8:30 AM – 6:30 PM',
    feeKES: 120,
    managedBy: 'admin',
    active: true,
  },
  {
    id: 'pp-nrb-kasarani',
    name: 'adBay Kasarani TRM Drive Hub',
    county: 'Nairobi',
    town: 'Kasarani',
    areaNote: 'Thika Road Mall Service Lane, Shop 12',
    operatingHours: 'Mon–Sat 9:00 AM – 6:30 PM',
    feeKES: 120,
    managedBy: 'admin',
    active: true,
  },
  {
    id: 'pp-nrb-embakasi',
    name: 'adBay Embakasi Fedha Station',
    county: 'Nairobi',
    town: 'Embakasi',
    areaNote: 'Outering Rd near Fedha Estate Gate',
    operatingHours: 'Mon–Sat 8:30 AM – 6:00 PM',
    feeKES: 120,
    managedBy: 'admin',
    active: true,
  },
  {
    id: 'pp-nrb-southb',
    name: 'adBay South B Capital Hub',
    county: 'Nairobi',
    town: 'South B / South C',
    areaNote: 'Mombasa Rd, Capital Centre Mezzanine',
    operatingHours: 'Mon–Sat 8:30 AM – 6:30 PM',
    feeKES: 120,
    managedBy: 'admin',
    active: true,
  },
  {
    id: 'pp-nrb-langata',
    name: 'adBay Langata Galleria Point',
    county: 'Nairobi',
    town: 'Langata',
    areaNote: 'Langata Rd near Freedom Heights Mall',
    operatingHours: 'Mon–Sat 9:00 AM – 6:00 PM',
    feeKES: 130,
    managedBy: 'admin',
    active: true,
  },
  {
    id: 'pp-nrb-kileleshwa',
    name: 'adBay Kileleshwa Kasuku Hub',
    county: 'Nairobi',
    town: 'Kileleshwa',
    areaNote: 'Migori Rd, Kasuku Shopping Centre',
    operatingHours: 'Mon–Sat 8:30 AM – 6:00 PM',
    feeKES: 120,
    managedBy: 'admin',
    active: true,
  },
  {
    id: 'pp-nrb-roysambu',
    name: 'adBay Roysambu Mirema Point',
    county: 'Nairobi',
    town: 'Roysambu',
    areaNote: 'Mirema Drive, Roysambu Stage Arcade',
    operatingHours: 'Mon–Sat 9:00 AM – 6:30 PM',
    feeKES: 120,
    managedBy: 'admin',
    active: true,
  },
  {
    id: 'pp-nrb-karen',
    name: 'adBay Karen Crossroads Desk',
    county: 'Nairobi',
    town: 'Karen',
    areaNote: 'Ngong Rd, The Crossroads Arcade',
    operatingHours: 'Mon–Sat 9:00 AM – 6:00 PM',
    feeKES: 140,
    managedBy: 'admin',
    active: true,
  },

  // Mombasa
  {
    id: 'pp-msa-cbd',
    name: 'adBay Mombasa CBD Moi Ave Hub',
    county: 'Mombasa',
    town: 'Mombasa CBD',
    areaNote: 'Moi Avenue near Uhuru Garden, Ambalal House',
    operatingHours: 'Mon–Sat 8:00 AM – 6:00 PM',
    feeKES: 150,
    managedBy: 'admin',
    active: true,
  },
  {
    id: 'pp-msa-nyali',
    name: 'adBay Nyali City Mall Point',
    county: 'Mombasa',
    town: 'Nyali',
    areaNote: 'Links Road, Nyali Cinemax Plaza Wing B',
    operatingHours: 'Mon–Sat 9:00 AM – 6:30 PM',
    feeKES: 160,
    managedBy: 'admin',
    active: true,
  },
  {
    id: 'pp-msa-bamburi',
    name: 'adBay Bamburi Naivas Desk',
    county: 'Mombasa',
    town: 'Bamburi',
    areaNote: 'Mombasa–Malindi Hwy, Bamburi Mwisho',
    operatingHours: 'Mon–Sat 9:00 AM – 6:00 PM',
    feeKES: 160,
    managedBy: 'admin',
    active: true,
  },
  {
    id: 'pp-msa-changamwe',
    name: 'adBay Changamwe Airport Rd Hub',
    county: 'Mombasa',
    town: 'Changamwe',
    areaNote: 'Magongo Plaza, Ground Floor Shop 3',
    operatingHours: 'Mon–Sat 8:30 AM – 5:30 PM',
    feeKES: 160,
    managedBy: 'admin',
    active: true,
  },

  // Kisumu
  {
    id: 'pp-ksm-cbd',
    name: 'adBay Kisumu Oginga Odinga Hub',
    county: 'Kisumu',
    town: 'Kisumu CBD',
    areaNote: 'Reinsurance Plaza Annex, Oginga Odinga St',
    operatingHours: 'Mon–Sat 8:00 AM – 6:00 PM',
    feeKES: 150,
    managedBy: 'admin',
    active: true,
  },
  {
    id: 'pp-ksm-kondele',
    name: 'adBay Kondele Roundabout Station',
    county: 'Kisumu',
    town: 'Kondele',
    areaNote: 'Kisumu–Kakamega Hwy, Kondele Plaza',
    operatingHours: 'Mon–Sat 8:30 AM – 6:00 PM',
    feeKES: 160,
    managedBy: 'admin',
    active: true,
  },
  {
    id: 'pp-ksm-milimani',
    name: 'adBay Kisumu Mega City Desk',
    county: 'Kisumu',
    town: 'Milimani',
    areaNote: 'Nairobi Rd, Mega City Mall Ground Wing',
    operatingHours: 'Mon–Sat 9:00 AM – 6:00 PM',
    feeKES: 160,
    managedBy: 'admin',
    active: true,
  },

  // Nakuru
  {
    id: 'pp-nkr-cbd',
    name: 'adBay Nakuru Kenyatta Ave Hub',
    county: 'Nakuru',
    town: 'Nakuru CBD',
    areaNote: 'Westside Mall Service Corridor, Kenyatta Ave',
    operatingHours: 'Mon–Sat 8:00 AM – 6:00 PM',
    feeKES: 140,
    managedBy: 'admin',
    active: true,
  },
  {
    id: 'pp-nkr-naivasha',
    name: 'adBay Naivasha Buffalo Mall Point',
    county: 'Nakuru',
    town: 'Naivasha',
    areaNote: 'Moi South Lake Rd, Buffalo Mall Entrance',
    operatingHours: 'Mon–Sat 8:30 AM – 6:00 PM',
    feeKES: 150,
    managedBy: 'admin',
    active: true,
  },
  {
    id: 'pp-nkr-gilgil',
    name: 'adBay Gilgil Highway Parcel Desk',
    county: 'Nakuru',
    town: 'Gilgil',
    areaNote: 'Kenyatta Hwy opposite Gilgil Post Office',
    operatingHours: 'Mon–Sat 8:30 AM – 5:30 PM',
    feeKES: 150,
    managedBy: 'admin',
    active: true,
  },

  // Kiambu
  {
    id: 'pp-kbu-thika',
    name: 'adBay Thika CBD Commercial Hub',
    county: 'Kiambu',
    town: 'Thika',
    areaNote: 'Commercial St, Maisha Heights Ground Floor',
    operatingHours: 'Mon–Sat 8:00 AM – 6:30 PM',
    feeKES: 130,
    managedBy: 'admin',
    active: true,
  },
  {
    id: 'pp-kbu-ruiru',
    name: 'adBay Ruiru Spur Mall Station',
    county: 'Kiambu',
    town: 'Ruiru',
    areaNote: 'Thika Superhighway Exit 13, Spur Mall',
    operatingHours: 'Mon–Sat 8:30 AM – 6:30 PM',
    feeKES: 120,
    managedBy: 'admin',
    active: true,
  },
  {
    id: 'pp-kbu-kikuyu',
    name: 'adBay Kikuyu Town Arcade Point',
    county: 'Kiambu',
    town: 'Kikuyu',
    areaNote: 'Kikuyu-Ondiri Rd, Equity Bank Building',
    operatingHours: 'Mon–Sat 8:30 AM – 6:00 PM',
    feeKES: 120,
    managedBy: 'admin',
    active: true,
  },
  {
    id: 'pp-kbu-juja',
    name: 'adBay Juja City Mall Desk',
    county: 'Kiambu',
    town: 'Juja',
    areaNote: 'Juja City Mall Ground Floor, Shop 9',
    operatingHours: 'Mon–Sat 9:00 AM – 6:30 PM',
    feeKES: 130,
    managedBy: 'admin',
    active: true,
  },

  // Uasin Gishu (Eldoret)
  {
    id: 'pp-eld-cbd',
    name: 'adBay Eldoret Zion Mall Hub',
    county: 'Uasin Gishu (Eldoret)',
    town: 'Eldoret CBD',
    areaNote: 'Uganda Rd, Zion Mall Mezzanine',
    operatingHours: 'Mon–Sat 8:00 AM – 6:00 PM',
    feeKES: 150,
    managedBy: 'admin',
    active: true,
  },
  {
    id: 'pp-eld-langas',
    name: 'adBay Langas Kisumu Rd Point',
    county: 'Uasin Gishu (Eldoret)',
    town: 'Langas',
    areaNote: 'Eldoret–Kisumu Rd, Langas Kona Mbaya',
    operatingHours: 'Mon–Sat 8:30 AM – 5:30 PM',
    feeKES: 160,
    managedBy: 'admin',
    active: true,
  },

  // Machakos
  {
    id: 'pp-mck-town',
    name: 'adBay Machakos Town Ngei Rd Hub',
    county: 'Machakos',
    town: 'Machakos Town',
    areaNote: 'Ngei Rd, Kiamba Mall Ground Floor',
    operatingHours: 'Mon–Sat 8:00 AM – 6:00 PM',
    feeKES: 140,
    managedBy: 'admin',
    active: true,
  },
  {
    id: 'pp-mck-syokimau',
    name: 'adBay Syokimau Gateway Mall Desk',
    county: 'Machakos',
    town: 'Syokimau',
    areaNote: 'Mombasa Rd, Gateway Mall Express Desk',
    operatingHours: 'Mon–Sat 8:30 AM – 6:30 PM',
    feeKES: 120,
    managedBy: 'admin',
    active: true,
  },
  {
    id: 'pp-mck-mlolongo',
    name: 'adBay Mlolongo Highway Point',
    county: 'Machakos',
    town: 'Mlolongo',
    areaNote: 'Mombasa Rd, Signature Mall Service Desk',
    operatingHours: 'Mon–Sat 8:30 AM – 6:00 PM',
    feeKES: 130,
    managedBy: 'admin',
    active: true,
  },

  // Kajiado
  {
    id: 'pp-kjd-kitengela',
    name: 'adBay Kitengela Mall Collection Hub',
    county: 'Kajiado',
    town: 'Kitengela',
    areaNote: 'Namanga Rd, Kitengela Mall Wing A',
    operatingHours: 'Mon–Sat 8:30 AM – 6:30 PM',
    feeKES: 130,
    managedBy: 'admin',
    active: true,
  },
  {
    id: 'pp-kjd-rongai',
    name: 'adBay Ongata Rongai Maasai Mall Desk',
    county: 'Kajiado',
    town: 'Ongata Rongai',
    areaNote: 'Magadi Rd, Maasai Mall Ground Floor',
    operatingHours: 'Mon–Sat 8:30 AM – 6:30 PM',
    feeKES: 130,
    managedBy: 'admin',
    active: true,
  },
  {
    id: 'pp-kjd-ngong',
    name: 'adBay Ngong Milele Mall Point',
    county: 'Kajiado',
    town: 'Ngong',
    areaNote: 'Ngong Rd, Milele Mall Main Entrance',
    operatingHours: 'Mon–Sat 8:30 AM – 6:00 PM',
    feeKES: 130,
    managedBy: 'admin',
    active: true,
  },

  // Kilifi
  {
    id: 'pp-klf-town',
    name: 'adBay Kilifi Town Bofa Rd Hub',
    county: 'Kilifi',
    town: 'Kilifi Town',
    areaNote: 'Biashara St, Kilifi Arcade Ground Floor',
    operatingHours: 'Mon–Sat 8:30 AM – 5:30 PM',
    feeKES: 160,
    managedBy: 'admin',
    active: true,
  },
  {
    id: 'pp-klf-mtwapa',
    name: 'adBay Mtwapa Mall Collection Desk',
    county: 'Kilifi',
    town: 'Mtwapa',
    areaNote: 'Mombasa–Malindi Rd, Mtwapa Mall',
    operatingHours: 'Mon–Sat 8:30 AM – 6:00 PM',
    feeKES: 160,
    managedBy: 'admin',
    active: true,
  },
  {
    id: 'pp-klf-malindi',
    name: 'adBay Malindi Oasis Mall Point',
    county: 'Kilifi',
    town: 'Malindi',
    areaNote: 'Lamu Rd, Oasis Mall Service Desk',
    operatingHours: 'Mon–Sat 8:30 AM – 5:30 PM',
    feeKES: 180,
    managedBy: 'admin',
    active: true,
  },

  // Nyeri
  {
    id: 'pp-nyr-cbd',
    name: 'adBay Nyeri Kimathi Way Hub',
    county: 'Nyeri',
    town: 'Nyeri CBD',
    areaNote: 'Kimathi Way, Ruringu Plaza Shop 5',
    operatingHours: 'Mon–Sat 8:30 AM – 5:30 PM',
    feeKES: 150,
    managedBy: 'admin',
    active: true,
  },
  {
    id: 'pp-nyr-karatina',
    name: 'adBay Karatina Market Arcade Desk',
    county: 'Nyeri',
    town: 'Karatina',
    areaNote: 'Commercial St near Karatina Main Bus Park',
    operatingHours: 'Mon–Sat 8:30 AM – 5:30 PM',
    feeKES: 150,
    managedBy: 'admin',
    active: true,
  },

  // Meru
  {
    id: 'pp-mru-cbd',
    name: 'adBay Meru CBD Harambee St Hub',
    county: 'Meru',
    town: 'Meru CBD',
    areaNote: 'Harambee St, Greenwood City Mall Desk',
    operatingHours: 'Mon–Sat 8:30 AM – 5:30 PM',
    feeKES: 160,
    managedBy: 'admin',
    active: true,
  },
  {
    id: 'pp-mru-makutano',
    name: 'adBay Meru Makutano Junction Point',
    county: 'Meru',
    town: 'Makutano',
    areaNote: 'Meru–Nanyuki Hwy, Makutano Stage Plaza',
    operatingHours: 'Mon–Sat 8:30 AM – 5:30 PM',
    feeKES: 160,
    managedBy: 'admin',
    active: true,
  },

  // Kakamega
  {
    id: 'pp-kkm-cbd',
    name: 'adBay Kakamega CBD Kenyatta St Hub',
    county: 'Kakamega',
    town: 'Kakamega CBD',
    areaNote: 'Kenyatta Ave, Holden Mall Ground Wing',
    operatingHours: 'Mon–Sat 8:30 AM – 5:30 PM',
    feeKES: 160,
    managedBy: 'admin',
    active: true,
  },
  {
    id: 'pp-kkm-mumias',
    name: 'adBay Mumias Town Parcel Point',
    county: 'Kakamega',
    town: 'Mumias',
    areaNote: 'Mumias–Bungoma Rd, Mumias Central Arcade',
    operatingHours: 'Mon–Sat 8:30 AM – 5:30 PM',
    feeKES: 170,
    managedBy: 'admin',
    active: true,
  },

  // Kisii
  {
    id: 'pp-ksi-cbd',
    name: 'adBay Kisii CBD Sansora Plaza Hub',
    county: 'Kisii',
    town: 'Kisii CBD',
    areaNote: 'Hospital Rd, Ouru Towers Ground Floor',
    operatingHours: 'Mon–Sat 8:30 AM – 5:30 PM',
    feeKES: 160,
    managedBy: 'admin',
    active: true,
  },

  // Kericho
  {
    id: 'pp-krc-cbd',
    name: 'adBay Kericho CBD Isaac Salat Rd Hub',
    county: 'Kericho',
    town: 'Kericho CBD',
    areaNote: 'Moi Hwy, Green Square Mall Wing B',
    operatingHours: 'Mon–Sat 8:30 AM – 5:30 PM',
    feeKES: 160,
    managedBy: 'admin',
    active: true,
  },
  {
    id: 'pp-krc-litein',
    name: 'adBay Litein Town Centre Desk',
    county: 'Kericho',
    town: 'Litein',
    areaNote: 'Kericho–Sotik Rd, Litein Stage Arcade',
    operatingHours: 'Mon–Sat 8:30 AM – 5:30 PM',
    feeKES: 170,
    managedBy: 'admin',
    active: true,
  },

  // Laikipia
  {
    id: 'pp-lkp-nanyuki',
    name: 'adBay Nanyuki Cedar Mall Hub',
    county: 'Laikipia',
    town: 'Nanyuki',
    areaNote: 'Nyeri–Nanyuki Rd, Cedar Mall Desk',
    operatingHours: 'Mon–Sat 8:30 AM – 5:30 PM',
    feeKES: 160,
  },
  {
    id: 'pp-lkp-nyahururu',
    name: 'adBay Nyahururu Kenyatta Ave Point',
    county: 'Laikipia',
    town: 'Nyahururu',
    areaNote: 'Kenyatta Ave, Buffalo Plaza Ground Floor',
    operatingHours: 'Mon–Sat 8:30 AM – 5:30 PM',
    feeKES: 160,
  },

  // Nandi
  {
    id: 'pp-nnd-kapsabet',
    name: 'adBay Kapsabet Town Centre Hub',
    county: 'Nandi',
    town: 'Kapsabet',
    areaNote: 'Eldoret–Kapsabet Rd, Kiptum Building',
    operatingHours: 'Mon–Sat 8:30 AM – 5:30 PM',
    feeKES: 160,
  },
  // Remaining 31 Kenyan counties default hubs
  ...[
    { id: 'pp-brg-kabarnet', county: 'Baringo', town: 'Kabarnet', area: 'Kabarnet Town Arcade, Ground Floor', fee: 180 },
    { id: 'pp-bmt-bomet', county: 'Bomet', town: 'Bomet Town', area: 'Bomet Highway Plaza, Shop 4', fee: 170 },
    { id: 'pp-bgm-town', county: 'Bungoma', town: 'Bungoma Town', area: 'Moi Ave, Bungoma Business Centre', fee: 170 },
    { id: 'pp-bsa-town', county: 'Busia', town: 'Busia Town', area: 'Kisumu–Busia Rd, Bordergate Arcade', fee: 180 },
    { id: 'pp-egm-iten', county: 'Elgeyo Marakwet', town: 'Iten', area: 'Iten View Plaza, Main St', fee: 180 },
    { id: 'pp-emb-town', county: 'Embu', town: 'Embu Town', area: 'Kenyatta Hwy, Kamuketha Arcade', fee: 150 },
    { id: 'pp-grs-town', county: 'Garissa', town: 'Garissa Town', area: 'Kismayu Rd, Nomad Commercial Desk', fee: 220 },
    { id: 'pp-hmb-town', county: 'Homa Bay', town: 'Homa Bay Town', area: 'Homa Bay Pier Rd, Lakeview Mall', fee: 180 },
    { id: 'pp-isl-town', county: 'Isiolo', town: 'Isiolo Town', area: 'Isiolo Highway Plaza, Ground Floor', fee: 190 },
    { id: 'pp-kry-kerugoya', county: 'Kirinyaga', town: 'Kerugoya', area: 'Kerugoya–Karatina Rd, Uhuru Arcade', fee: 150 },
    { id: 'pp-kti-town', county: 'Kitui', town: 'Kitui Town', area: 'Kilungya St, Kitui Central Point', fee: 170 },
    { id: 'pp-kwl-ukunda', county: 'Kwale', town: 'Ukunda / Diani', area: 'Diani Beach Rd, Ukunda Plaza', fee: 170 },
    { id: 'pp-lmu-town', county: 'Lamu', town: 'Lamu Town', area: 'Harambee Ave, Mokowe & Lamu Pier Desk', fee: 240 },
    { id: 'pp-mkn-wote', county: 'Makueni', town: 'Wote', area: 'Wote Market St, Unoa Arcade', fee: 160 },
    { id: 'pp-mnd-town', county: 'Mandera', town: 'Mandera Town', area: 'Mandera Bulla Mpya Dispatch Hub', fee: 280 },
    { id: 'pp-mrs-town', county: 'Marsabit', town: 'Marsabit Town', area: 'Marsabit Town Centre Arcade', fee: 250 },
    { id: 'pp-mgr-town', county: 'Migori', town: 'Migori Town', area: 'Sirare Hwy, Migori Central Hub', fee: 180 },
    { id: 'pp-mrg-town', county: "Murang'a", town: "Murang'a Town", area: 'Kenyatta Hwy, Kangema House', fee: 140 },
    { id: 'pp-nrk-town', county: 'Narok', town: 'Narok Town', area: 'Narok–Bomet Hwy, Maasai Mara Gateway', fee: 170 },
    { id: 'pp-nym-town', county: 'Nyamira', town: 'Nyamira Town', area: 'Nyamira Stage Arcade, Ground Wing', fee: 170 },
    { id: 'pp-nyd-olkalou', county: 'Nyandarua', town: 'Ol Kalou', area: 'Ol Kalou Commercial St Hub', fee: 160 },
    { id: 'pp-smb-maralal', county: 'Samburu', town: 'Maralal', area: 'Maralal Town Kenyatta Way Hub', fee: 220 },
    { id: 'pp-sya-town', county: 'Siaya', town: 'Siaya Town', area: 'Siaya Stage Arcade, Ground Floor', fee: 170 },
    { id: 'pp-ttv-voi', county: 'Taita Taveta', town: 'Voi', area: 'Mombasa–Nairobi Hwy, Voi Finefair Hub', fee: 180 },
    { id: 'pp-trv-hola', county: 'Tana River', town: 'Hola', area: 'Hola Town Main Commercial St', fee: 230 },
    { id: 'pp-thn-chuka', county: 'Tharaka-Nithi', town: 'Chuka', area: 'Meru–Nairobi Hwy, Chuka Central', fee: 160 },
    { id: 'pp-tnz-kitale', county: 'Trans Nzoia', town: 'Kitale CBD', area: 'Kenyatta St, Mega Centre Kitale', fee: 170 },
    { id: 'pp-tur-lodwar', county: 'Turkana', town: 'Lodwar', area: 'Lodwar Town Highway Parcel Desk', fee: 260 },
    { id: 'pp-vhg-mbale', county: 'Vihiga', town: 'Mbale', area: 'Kisumu–Kakamega Hwy, Mbale Market', fee: 170 },
    { id: 'pp-wjr-town', county: 'Wajir', town: 'Wajir Town', area: 'Wajir Central Bazaar Collection Point', fee: 260 },
    { id: 'pp-wpk-kapenguria', county: 'West Pokot', town: 'Kapenguria', area: 'Makutano–Kapenguria Rd Hub', fee: 200 },
  ].map(
    (entry): StationSeedInput => ({
      id: entry.id,
      name: `adBay ${entry.town} Hub`,
      county: entry.county,
      town: entry.town,
      areaNote: entry.area,
      operatingHours: 'Mon–Sat 8:30 AM – 5:30 PM',
      feeKES: entry.fee,
    })
  ),
];

function norm(value: string): string {
  return value.trim().toLowerCase();
}

export interface RouteZoneCountySource {
  status?: string;
  routeZones?: Array<{ county: string; towns: string[]; active?: boolean }>;
}

export function getTownsForCounty(
  county: string,
  pickupPoints: Array<{ county: string; town: string; active?: boolean }> = [],
  logisticsRates: RouteZoneCountySource[] = []
): string[] {
  const seen = new Map<string, string>();
  const addTown = (raw: string) => {
    const clean = raw.trim();
    const tn = norm(clean);
    if (!clean || tn === '*' || tn === 'all' || tn === 'all towns') return;
    if (!seen.has(tn)) seen.set(tn, clean);
  };

  for (const t of KENYA_COUNTY_TOWNS[county] || []) {
    addTown(t);
  }

  for (const pt of pickupPoints) {
    if (pt.active === false) continue;
    if (norm(pt.county) === norm(county)) {
      addTown(pt.town);
    }
  }

  for (const lr of logisticsRates) {
    if (lr.status && lr.status !== 'approved') continue;
    for (const z of lr.routeZones || []) {
      if (z.active === false) continue;
      if (norm(z.county) === norm(county)) {
        for (const t of z.towns || []) {
          addTown(t);
        }
      }
    }
  }

  return Array.from(seen.values());
}

export const KENYA_COUNTY_COORDINATES: Record<string, { lat: number; lng: number }> = {
  Nairobi: { lat: -1.2921, lng: 36.8219 },
  Mombasa: { lat: -4.0435, lng: 39.6682 },
  Kisumu: { lat: -0.0917, lng: 34.768 },
  Nakuru: { lat: -0.3031, lng: 36.08 },
  Kiambu: { lat: -1.1714, lng: 36.8356 },
  'Uasin Gishu (Eldoret)': { lat: 0.5143, lng: 35.2698 },
  Machakos: { lat: -1.5177, lng: 37.2634 },
  Kajiado: { lat: -1.8524, lng: 36.7768 },
  Kilifi: { lat: -3.6305, lng: 39.8499 },
  Nyeri: { lat: -0.4197, lng: 36.9476 },
  Meru: { lat: 0.0463, lng: 37.6559 },
  Kakamega: { lat: 0.2827, lng: 34.7519 },
  Kisii: { lat: -0.6817, lng: 34.7667 },
  Kericho: { lat: -0.3689, lng: 35.2863 },
  Laikipia: { lat: 0.0167, lng: 37.0667 },
  Nandi: { lat: 0.2016, lng: 35.105 },
  Baringo: { lat: 0.4919, lng: 35.743 },
  Bomet: { lat: -0.7813, lng: 35.3416 },
  Bungoma: { lat: 0.5635, lng: 34.5606 },
  Busia: { lat: 0.4608, lng: 34.1115 },
  'Elgeyo Marakwet': { lat: 0.6703, lng: 35.5081 },
  Embu: { lat: -0.5389, lng: 37.4574 },
  Garissa: { lat: -0.4532, lng: 39.6461 },
  'Homa Bay': { lat: -0.5273, lng: 34.4571 },
  Isiolo: { lat: 0.3556, lng: 37.5833 },
  Kirinyaga: { lat: -0.4989, lng: 37.2803 },
  Kitui: { lat: -1.367, lng: 38.0106 },
  Kwale: { lat: -4.1737, lng: 39.4521 },
  Lamu: { lat: -2.2717, lng: 40.902 },
  Makueni: { lat: -1.7808, lng: 37.6288 },
  Mandera: { lat: 3.9366, lng: 41.867 },
  Marsabit: { lat: 2.3347, lng: 37.9909 },
  Migori: { lat: -1.0634, lng: 34.4731 },
  "Murang'a": { lat: -0.721, lng: 37.1526 },
  Narok: { lat: -1.0876, lng: 35.8711 },
  Nyamira: { lat: -0.5669, lng: 34.9341 },
  Nyandarua: { lat: -0.2643, lng: 36.3788 },
  Samburu: { lat: 1.0967, lng: 36.698 },
  Siaya: { lat: 0.0607, lng: 34.2881 },
  'Taita Taveta': { lat: -3.3961, lng: 38.5561 },
  'Tana River': { lat: -1.4998, lng: 40.0334 },
  'Tharaka-Nithi': { lat: -0.3335, lng: 37.6459 },
  'Trans Nzoia': { lat: 1.0157, lng: 35.0062 },
  Turkana: { lat: 3.1191, lng: 35.5973 },
  Vihiga: { lat: 0.0807, lng: 34.7226 },
  Wajir: { lat: 1.7471, lng: 40.0573 },
  'West Pokot': { lat: 1.2389, lng: 35.1119 },
};

export function getCountyCoordinates(county: string, seedIndex = 0): { lat: number; lng: number } {
  const clean = county.trim().toLowerCase();
  const matchedKey = Object.keys(KENYA_COUNTY_COORDINATES).find(
    (k) => k.toLowerCase() === clean || clean.includes(k.toLowerCase()) || k.toLowerCase().includes(clean)
  );
  const base = matchedKey ? KENYA_COUNTY_COORDINATES[matchedKey] : KENYA_COUNTY_COORDINATES.Nairobi;
  if (!seedIndex) return base;
  const angle = (seedIndex * 137.5 * Math.PI) / 180;
  const offset = 0.012 + (seedIndex % 4) * 0.004;
  return {
    lat: Number((base.lat + Math.cos(angle) * offset).toFixed(5)),
    lng: Number((base.lng + Math.sin(angle) * offset).toFixed(5)),
  };
}

export const DEFAULT_ADBAY_COMPANY_ID = 'adbay-central';

export const DEFAULT_ADBAY_COMPANY = {
  id: DEFAULT_ADBAY_COMPANY_ID,
  ownerUid: 'system-adbay',
  companyType: 'adbay_internal' as const,
  companyName: 'adBay Express Network',
  slug: 'adbay-express',
  registrationNumber: 'ADB-LOG-001',
  businessAddress: 'Bazaar Plaza & Embakasi Central Hub, Nairobi',
  county: 'Nairobi',
  town: 'CBD / City Centre',
  contactName: 'adBay Central Dispatch',
  email: 'dispatch@adbay.co.ke',
  phone: '+254700123456',
  description: 'Official adBay internal hybrid logistics, regional sorting branches, and nationwide pickup station network.',
  capacityParcelsPerDay: 5000,
  deliveryCapabilities: ['home_delivery', 'office_delivery', 'pickup_station', 'seller_direct', 'intercounty_hub'] as const,
  serviceCounties: KENYA_COUNTIES,
  serviceTowns: ['All Towns'],
  fleetSummary: 'Vans, Trucks, Motorbikes & Regional Intercounty Linehaul',
  settlementMethod: 'bank' as const,
  settlementAccountMasked: 'KCB ****8821',
  status: 'approved' as const,
  verified: true,
  isOfficial: true,
  successRatePercent: 98.4,
  avgDeliveryHours: 18,
  staffUids: [] as string[],
};

export const DEFAULT_LOGISTICS_BRANCHES = [
  {
    id: 'branch-nrb-embakasi',
    companyId: DEFAULT_ADBAY_COMPANY_ID,
    companyName: 'adBay Express Network',
    name: 'Nairobi Embakasi Central Sorting Hub',
    code: 'HUB-NRB-01',
    branchType: 'sorting_hub' as const,
    county: 'Nairobi',
    town: 'Embakasi',
    address: 'North Airport Rd Logistics Park, Embakasi, Nairobi',
    lat: -1.3219,
    lng: 36.9012,
    capacityParcels: 4000,
    activeLoadCount: 0,
    operatingHours: '24/7 Linehaul Operations',
    isMainIntercountyHub: true,
    staffUids: [] as string[],
    active: true,
  },
  {
    id: 'branch-msa-changamwe',
    companyId: DEFAULT_ADBAY_COMPANY_ID,
    companyName: 'adBay Express Network',
    name: 'Mombasa Changamwe Coast Hub',
    code: 'HUB-MSA-01',
    branchType: 'sorting_hub' as const,
    county: 'Mombasa',
    town: 'Changamwe',
    address: 'Airport Rd Freight Complex, Changamwe, Mombasa',
    lat: -4.0289,
    lng: 39.6114,
    capacityParcels: 1800,
    activeLoadCount: 0,
    operatingHours: 'Mon–Sun 6:00 AM – 10:00 PM',
    isMainIntercountyHub: true,
    staffUids: [] as string[],
    active: true,
  },
  {
    id: 'branch-ksm-kondele',
    companyId: DEFAULT_ADBAY_COMPANY_ID,
    companyName: 'adBay Express Network',
    name: 'Kisumu Lake Region Sorting Hub',
    code: 'HUB-KSM-01',
    branchType: 'sorting_hub' as const,
    county: 'Kisumu',
    town: 'Kisumu CBD',
    address: 'Obote Rd Industrial Depot, Kisumu',
    lat: -0.0983,
    lng: 34.7568,
    capacityParcels: 1500,
    activeLoadCount: 0,
    operatingHours: 'Mon–Sun 6:30 AM – 9:30 PM',
    isMainIntercountyHub: true,
    staffUids: [] as string[],
    active: true,
  },
  {
    id: 'branch-nkr-industrial',
    companyId: DEFAULT_ADBAY_COMPANY_ID,
    companyName: 'adBay Express Network',
    name: 'Nakuru Rift Valley Transit Hub',
    code: 'HUB-NKR-01',
    branchType: 'sorting_hub' as const,
    county: 'Nakuru',
    town: 'Nakuru CBD',
    address: 'Kenyatta Hwy Industrial Depot, Nakuru',
    lat: -0.2965,
    lng: 36.0714,
    capacityParcels: 1400,
    activeLoadCount: 0,
    operatingHours: 'Mon–Sun 6:30 AM – 9:30 PM',
    isMainIntercountyHub: true,
    staffUids: [] as string[],
    active: true,
  },
  {
    id: 'branch-eld-uganda',
    companyId: DEFAULT_ADBAY_COMPANY_ID,
    companyName: 'adBay Express Network',
    name: 'Eldoret North Rift Hub',
    code: 'HUB-ELD-01',
    branchType: 'sorting_hub' as const,
    county: 'Uasin Gishu (Eldoret)',
    town: 'Eldoret CBD',
    address: 'Uganda Rd Freight Wing, Eldoret',
    lat: 0.5179,
    lng: 35.2761,
    capacityParcels: 1200,
    activeLoadCount: 0,
    operatingHours: 'Mon–Sat 7:00 AM – 9:00 PM',
    isMainIntercountyHub: true,
    staffUids: [] as string[],
    active: true,
  },
  {
    id: 'branch-nyr-mtkenya',
    companyId: DEFAULT_ADBAY_COMPANY_ID,
    companyName: 'adBay Express Network',
    name: 'Nyeri Mt. Kenya Regional Hub',
    code: 'HUB-NYR-01',
    branchType: 'sorting_hub' as const,
    county: 'Nyeri',
    town: 'Nyeri CBD',
    address: 'Kimathi Way Dispatch Annex, Nyeri',
    lat: -0.4215,
    lng: 36.9512,
    capacityParcels: 900,
    activeLoadCount: 0,
    operatingHours: 'Mon–Sat 7:00 AM – 8:00 PM',
    isMainIntercountyHub: true,
    staffUids: [] as string[],
    active: true,
  },
];

const URBAN_COUNTIES = new Set(['Nairobi', 'Mombasa', 'Kisumu', 'Nakuru', 'Kiambu', 'Uasin Gishu (Eldoret)']);
const PERI_URBAN_COUNTIES = new Set(['Machakos', 'Kajiado', 'Kilifi', 'Nyeri', 'Meru', 'Kakamega', 'Kisii', 'Kericho', "Murang'a", 'Kirinyaga', 'Embu', 'Laikipia']);
const REMOTE_COUNTIES = new Set(['Garissa', 'Mandera', 'Marsabit', 'Turkana', 'Wajir', 'Lamu', 'Tana River', 'Samburu', 'West Pokot', 'Isiolo']);

export const DEFAULT_DELIVERY_ZONES = KENYA_COUNTIES.map((county) => {
  const coords = KENYA_COUNTY_COORDINATES[county] || KENYA_COUNTY_COORDINATES.Nairobi;
  const tier: 'urban' | 'peri_urban' | 'upcountry' | 'remote' = URBAN_COUNTIES.has(county)
    ? 'urban'
    : PERI_URBAN_COUNTIES.has(county)
      ? 'peri_urban'
      : REMOTE_COUNTIES.has(county)
        ? 'remote'
        : 'upcountry';
  const remoteSurchargeKES = tier === 'remote' ? 280 : tier === 'upcountry' ? 90 : tier === 'peri_urban' ? 40 : 0;
  return {
    id: `zone-${county.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`,
    name: `${county} Delivery Zone`,
    county,
    towns: KENYA_COUNTY_TOWNS[county] || [],
    tier,
    remoteSurchargeKES,
    centroidLat: coords.lat,
    centroidLng: coords.lng,
    active: true,
  };
});

export const DEFAULT_DELIVERY_METHODS = [
  {
    id: 'method-home-delivery',
    code: 'home_delivery' as const,
    name: 'Home / Doorstep Delivery',
    description: 'Direct courier drop-off to your residential address or gate with OTP & POD.',
    supportsStationSelection: false,
    supportsSellerDirect: false,
    speedTiers: ['standard', 'next_day', 'same_day', 'express'] as const,
    active: true,
    sortOrder: 1,
  },
  {
    id: 'method-office-delivery',
    code: 'office_delivery' as const,
    name: 'Office / Workplace Delivery',
    description: 'Scheduled weekday delivery to your workplace reception or business suite.',
    supportsStationSelection: false,
    supportsSellerDirect: false,
    speedTiers: ['standard', 'next_day', 'same_day', 'express'] as const,
    active: true,
    sortOrder: 2,
  },
  {
    id: 'method-pickup-station',
    code: 'pickup_station' as const,
    name: 'Pickup Station Collection',
    description: 'Collect at an adBay or partner pickup point near you using your pickup OTP.',
    supportsStationSelection: true,
    supportsSellerDirect: false,
    speedTiers: ['standard', 'next_day'] as const,
    active: true,
    sortOrder: 3,
  },
  {
    id: 'method-seller-direct',
    code: 'seller_direct' as const,
    name: 'Seller-Managed Direct Delivery',
    description: 'Delivered directly by the verified merchant or their assigned rider.',
    supportsStationSelection: false,
    supportsSellerDirect: true,
    speedTiers: ['standard', 'same_day'] as const,
    active: true,
    sortOrder: 4,
  },
  {
    id: 'method-intercounty-hub',
    code: 'intercounty_hub' as const,
    name: 'Intercounty Hub-to-Door Relay',
    description: 'Multi-hub linehaul across Kenyan counties with final-mile courier dispatch.',
    supportsStationSelection: false,
    supportsSellerDirect: false,
    speedTiers: ['standard', 'next_day', 'express'] as const,
    active: true,
    sortOrder: 5,
  },
];

export const DEFAULT_DELIVERY_RATES = [
  {
    id: 'rate-adbay-home-standard',
    companyId: DEFAULT_ADBAY_COMPANY_ID,
    companyName: 'adBay Express Network',
    name: 'adBay Home Delivery',
    deliveryMethodCode: 'home_delivery' as const,
    speedTier: 'standard' as const,
    originCounty: '*',
    destinationCounty: '*',
    zoneTier: 'all' as const,
    baseFeeKES: 220,
    perKgFeeKES: 40,
    perKmFeeKES: 0.4,
    volumetricDivisor: 5000,
    stationHandlingFeeKES: 0,
    remoteSurchargeKES: 0,
    fragileSurchargeKES: 100,
    courierPayoutPercent: 72,
    platformCommissionPercent: 14,
    estimatedHoursMin: 12,
    estimatedHoursMax: 48,
    minWeightKg: 0.1,
    maxWeightKg: 250,
    active: true,
  },
  {
    id: 'rate-adbay-home-express',
    companyId: DEFAULT_ADBAY_COMPANY_ID,
    companyName: 'adBay Express Network',
    name: 'adBay Same-Day / Express Priority',
    deliveryMethodCode: 'home_delivery' as const,
    speedTier: 'express' as const,
    originCounty: '*',
    destinationCounty: '*',
    zoneTier: 'all' as const,
    baseFeeKES: 480,
    perKgFeeKES: 65,
    perKmFeeKES: 0.7,
    volumetricDivisor: 5000,
    stationHandlingFeeKES: 0,
    remoteSurchargeKES: 0,
    fragileSurchargeKES: 120,
    courierPayoutPercent: 74,
    platformCommissionPercent: 14,
    estimatedHoursMin: 2,
    estimatedHoursMax: 8,
    minWeightKg: 0.1,
    maxWeightKg: 60,
    active: true,
  },
  {
    id: 'rate-adbay-office-standard',
    companyId: DEFAULT_ADBAY_COMPANY_ID,
    companyName: 'adBay Express Network',
    name: 'adBay Office / Business Suite Delivery',
    deliveryMethodCode: 'office_delivery' as const,
    speedTier: 'next_day' as const,
    originCounty: '*',
    destinationCounty: '*',
    zoneTier: 'all' as const,
    baseFeeKES: 240,
    perKgFeeKES: 40,
    perKmFeeKES: 0.4,
    volumetricDivisor: 5000,
    stationHandlingFeeKES: 0,
    remoteSurchargeKES: 0,
    fragileSurchargeKES: 100,
    courierPayoutPercent: 72,
    platformCommissionPercent: 14,
    estimatedHoursMin: 6,
    estimatedHoursMax: 24,
    minWeightKg: 0.1,
    maxWeightKg: 150,
    active: true,
  },
  {
    id: 'rate-adbay-pickup-station',
    companyId: DEFAULT_ADBAY_COMPANY_ID,
    companyName: 'adBay Express Network',
    name: 'adBay Pickup Station Network',
    deliveryMethodCode: 'pickup_station' as const,
    speedTier: 'standard' as const,
    originCounty: '*',
    destinationCounty: '*',
    zoneTier: 'all' as const,
    baseFeeKES: 120,
    perKgFeeKES: 25,
    perKmFeeKES: 0.2,
    volumetricDivisor: 5000,
    stationHandlingFeeKES: 45,
    remoteSurchargeKES: 0,
    fragileSurchargeKES: 60,
    courierPayoutPercent: 58,
    platformCommissionPercent: 12,
    estimatedHoursMin: 12,
    estimatedHoursMax: 48,
    minWeightKg: 0.1,
    maxWeightKg: 100,
    active: true,
  },
  {
    id: 'rate-adbay-intercounty-hub',
    companyId: DEFAULT_ADBAY_COMPANY_ID,
    companyName: 'adBay Express Network',
    name: 'adBay Intercounty Hub Linehaul',
    deliveryMethodCode: 'intercounty_hub' as const,
    speedTier: 'standard' as const,
    originCounty: '*',
    destinationCounty: '*',
    zoneTier: 'all' as const,
    baseFeeKES: 350,
    perKgFeeKES: 55,
    perKmFeeKES: 0.55,
    volumetricDivisor: 5000,
    stationHandlingFeeKES: 50,
    remoteSurchargeKES: 0,
    fragileSurchargeKES: 120,
    courierPayoutPercent: 68,
    platformCommissionPercent: 14,
    estimatedHoursMin: 24,
    estimatedHoursMax: 72,
    minWeightKg: 0.1,
    maxWeightKg: 300,
    active: true,
  },
];

export const DEFAULT_PICKUP_STATIONS = RAW_PICKUP_STATION_SEEDS.map((pt, index) => {
  const coords = getCountyCoordinates(pt.county, index + 1);
  const feeKES = pt.feeKES ?? 140;
  return {
    id: pt.id,
    companyId: DEFAULT_ADBAY_COMPANY_ID,
    companyName: 'adBay Express Network',
    ownerUid: 'system-adbay',
    isIndependent: false,
    name: pt.name,
    stationCode: pt.id.toUpperCase().replace(/^PP-/, 'STN-'),
    county: pt.county,
    town: pt.town,
    areaNote: pt.areaNote || '',
    address: pt.areaNote || `${pt.town}, ${pt.county}`,
    lat: coords.lat,
    lng: coords.lng,
    operatingHours: pt.operatingHours || 'Mon–Sat 8:30 AM – 6:00 PM',
    feeKES,
    handlingFeeKES: Math.round(feeKES * 0.25),
    capacityParcels: 250,
    activeParcelsCount: 0,
    storageRacksCount: 12,
    staffUids: [] as string[],
    status: 'approved' as const,
    active: true,
  };
});


export function getTownsForCountyWithRoutes(
  county: string,
  pickupPoints: Array<{ county: string; town: string; active?: boolean }> = [],
  logisticsRates: RouteZoneCountySource[] = []
): string[] {
  return getTownsForCounty(county, pickupPoints, logisticsRates);
}

export function filterPickupStationsByTown<
  T extends { county: string; town: string; active?: boolean }
>(pickupPoints: T[], county: string, town?: string): T[] {
  const cNorm = norm(county);
  const tNorm = norm(town || '');
  return pickupPoints.filter((pt) => {
    if (pt.active === false) return false;
    if (norm(pt.county) !== cNorm) return false;
    if (!tNorm) return true;
    const ptTown = norm(pt.town);
    return ptTown === tNorm || ptTown.includes(tNorm) || tNorm.includes(ptTown);
  });
}

export function getTownsWithStations<
  T extends { county: string; town: string; active?: boolean }
>(pickupPoints: T[], county: string): string[] {
  const cNorm = norm(county);
  const seen = new Map<string, string>();
  for (const pt of pickupPoints) {
    if (pt.active === false) continue;
    if (norm(pt.county) !== cNorm) continue;
    const clean = pt.town.trim();
    if (clean && !seen.has(norm(clean))) {
      seen.set(norm(clean), clean);
    }
  }
  return Array.from(seen.values());
}
