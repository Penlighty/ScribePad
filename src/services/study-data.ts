/**
 * Bible Study Data Service for ScribePad
 *
 * Zero APK bloat: ships with curated starter sets (Places, People, Timeline, Book Intros)
 * AND online-first per-book Related Verses (~10-95 KB per book, cached automatically).
 * Full offline datasets download on demand into IndexedDB & Documents/ScribePad/study/:
 *
 * - crossrefs: OpenBible.info TSK Cross-References (CC-BY, ~7.9 MB, 340k links)
 * - places:    Theographic Bible Metadata places.json (1,296 places, ~2.6 MB)
 * - timeline:  Theographic Bible Metadata events.json (501 events, ~1.9 MB)
 * - people:    Theographic Bible Metadata people.json (3,068 people, ~4.8 MB)
 * - chapters:  Theographic Chapter Context Index (~1.8 MB) — links exact Places, People & Events per chapter
 */

import { BIBLE_BOOKS } from '@/services/bible';
import { getBookIntro } from '@/data/book-intros';

export type StudyPackId = 'places' | 'timeline' | 'crossrefs' | 'people' | 'chapters';

export interface StudyPackInfo {
  id: StudyPackId;
  shortLabel: string;
  name: string;
  description: string;
  downloadUrl: string;
  expectedBytes: number;
  filename: string;
}

export interface DownloadedStudyMeta {
  id: StudyPackId;
  downloadedAt: string;
  itemCount: number;
  sizeBytes: number;
  formatVersion?: number;
}

export interface BiblicalPlace {
  id: string;
  name: string;
  type: string;
  lat: number;
  lon: number;
  comment: string;
  summary: string;
  verseCount: number;
  verseIds?: string[];
}

export interface BiblicalPerson {
  id: string;
  name: string;
  gender?: string;
  birthYear?: string;
  deathYear?: string;
  summary: string;
  verseCount: number;
  verseIds?: string[];
}

export type BiblicalEraId =
  | 'creation'
  | 'exodus'
  | 'judges'
  | 'united'
  | 'divided'
  | 'return'
  | 'gospels'
  | 'church';

export interface BiblicalEra {
  id: BiblicalEraId;
  label: string;
  shortLabel: string;
  rangeLabel: string;
  startYear: number;
  endYear: number;
  color: string;
}

export interface BiblicalEvent {
  id: string;
  title: string;
  year: number;
  yearLabel: string;
  duration: string;
  era: BiblicalEraId;
  bookId?: number;
  chapter?: number;
  verse?: number;
  verseIds?: string[];
}

export interface CrossRefItem {
  toRef: string;
  displayRef: string;
  votes: number;
  bookId?: number;
  chapter?: number;
  verse?: number;
  endVerse?: number;
}

export interface RecentStudyItem {
  id: string;
  kind: 'passage' | 'word' | 'topic' | 'place' | 'person' | 'commentary';
  label: string;
  sublabel?: string;
  bookId?: number;
  chapter?: number;
  verse?: number;
  query?: string;
  commentaryId?: string;
  ts: number;
}

export const STUDY_PACKS: StudyPackInfo[] = [
  {
    id: 'crossrefs',
    shortLabel: 'Related Verses',
    name: 'Related Verses Index (Full 340k)',
    description: 'Complete offline verse-to-verse connections & whole-Bible arc map',
    downloadUrl:
      'https://raw.githubusercontent.com/scrollmapper/bible_databases/master/sources/extras/cross_references.txt',
    expectedBytes: 8293834,
    filename: 'cross_references.txt',
  },
  {
    id: 'places',
    shortLabel: 'Places',
    name: 'Bible Atlas Places (1,296)',
    description: 'Cities, rivers, mountains & regions with map coordinates and notes',
    downloadUrl:
      'https://raw.githubusercontent.com/robertrouse/theographic-bible-metadata/master/json/places.json',
    expectedBytes: 2750970,
    filename: 'places.json',
  },
  {
    id: 'people',
    shortLabel: 'People',
    name: 'Bible People Directory (3,068)',
    description: 'Biographies, dates & verse occurrences for biblical figures',
    downloadUrl:
      'https://raw.githubusercontent.com/robertrouse/theographic-bible-metadata/master/json/people.json',
    expectedBytes: 5064521,
    filename: 'people.json',
  },
  {
    id: 'timeline',
    shortLabel: 'Timeline',
    name: 'Bible Timeline Events (501)',
    description: 'Dated milestones from Creation to the Early Church',
    downloadUrl:
      'https://raw.githubusercontent.com/robertrouse/theographic-bible-metadata/master/json/events.json',
    expectedBytes: 1960098,
    filename: 'events.json',
  },
  {
    id: 'chapters',
    shortLabel: 'Chapter Links',
    name: 'Chapter Context Index (1,189 chapters)',
    description: 'Auto-links Places, People & Events for every chapter you study',
    downloadUrl:
      'https://raw.githubusercontent.com/robertrouse/theographic-bible-metadata/master/json/chapters.json',
    expectedBytes: 1889242,
    filename: 'chapters.json',
  },
];

export const BIBLICAL_ERAS: BiblicalEra[] = [
  {
    id: 'creation',
    label: 'Creation & Patriarchs',
    shortLabel: 'Patriarchs',
    rangeLabel: '4000–1450 BC',
    startYear: -4004,
    endYear: -1451,
    color: '#c27b48',
  },
  {
    id: 'exodus',
    label: 'Exodus & Conquest',
    shortLabel: 'Exodus',
    rangeLabel: '1450–1375 BC',
    startYear: -1450,
    endYear: -1375,
    color: '#b8923a',
  },
  {
    id: 'judges',
    label: 'Judges & Samuel',
    shortLabel: 'Judges',
    rangeLabel: '1375–1050 BC',
    startYear: -1374,
    endYear: -1051,
    color: '#7a8f52',
  },
  {
    id: 'united',
    label: 'United Kingdom',
    shortLabel: 'United',
    rangeLabel: '1050–930 BC',
    startYear: -1050,
    endYear: -931,
    color: '#4f809c',
  },
  {
    id: 'divided',
    label: 'Divided Kingdom & Exile',
    shortLabel: 'Exile',
    rangeLabel: '930–538 BC',
    startYear: -930,
    endYear: -539,
    color: '#7f6294',
  },
  {
    id: 'return',
    label: 'Return & Second Temple',
    shortLabel: 'Return',
    rangeLabel: '538–5 BC',
    startYear: -538,
    endYear: -6,
    color: '#5a7f78',
  },
  {
    id: 'gospels',
    label: 'Gospels & Jesus',
    shortLabel: 'Gospels',
    rangeLabel: '5 BC–30 AD',
    startYear: -5,
    endYear: 30,
    color: '#b55656',
  },
  {
    id: 'church',
    label: 'Early Church & Epistles',
    shortLabel: 'Church',
    rangeLabel: '30–100 AD',
    startYear: 31,
    endYear: 120,
    color: '#3f76a3',
  },
];

// Curated starter places (renders immediately offline before full pack download)
export const STARTER_PLACES: BiblicalPlace[] = [
  { id: 'jerusalem', name: 'Jerusalem', type: 'City', lat: 31.778, lon: 35.235, comment: 'Capital of Judah & Israel; site of the Temple and crucifixion.', summary: 'The central holy city of Scripture, built on Mount Zion and Mount Moriah.', verseCount: 811 },
  { id: 'judea', name: 'Judea', type: 'Region', lat: 31.6, lon: 35.1, comment: 'Southern hill region around Jerusalem and Bethlehem.', summary: 'Historical heartland of the tribe of Judah and setting of much of Jesus’ ministry.', verseCount: 62 },
  { id: 'bethlehem', name: 'Bethlehem', type: 'City', lat: 31.705, lon: 35.202, comment: 'City of David; birthplace of Jesus.', summary: 'A Judean hill town south of Jerusalem, foretold in Micah 5:2.', verseCount: 51 },
  { id: 'nazareth', name: 'Nazareth', type: 'City', lat: 32.699, lon: 35.303, comment: 'Childhood home of Jesus in Galilee.', summary: 'A small hillside village in Lower Galilee where Jesus grew up.', verseCount: 29 },
  { id: 'capernaum', name: 'Capernaum', type: 'City', lat: 32.881, lon: 35.575, comment: 'Hub of Jesus’ Galilean ministry.', summary: 'Fishing town on the northern shore of the Sea of Galilee.', verseCount: 16 },
  { id: 'galilee', name: 'Sea of Galilee', type: 'Water', lat: 32.823, lon: 35.583, comment: 'Also called Lake Gennesaret or Tiberias.', summary: 'Freshwater lake fed by the Jordan River where many miracles took place.', verseCount: 70 },
  { id: 'dead_sea', name: 'Dead Sea', type: 'Water', lat: 31.559, lon: 35.473, comment: 'The Salt Sea of the Old Testament.', summary: 'Lowest body of water on Earth, bordering Judah and Moab.', verseCount: 16 },
  { id: 'jordan', name: 'Jordan River', type: 'Water', lat: 32.25, lon: 35.55, comment: 'Flows from Hermon to the Dead Sea.', summary: 'Site of Israel’s crossing into Canaan and Jesus’ baptism.', verseCount: 185 },
  { id: 'aenon', name: 'Aenon', type: 'City', lat: 32.39, lon: 35.5, comment: 'Springs near Salim where John baptized (John 3:23).', summary: 'Located in the Jordan Valley north of Judea where springs provided abundant water.', verseCount: 1 },
  { id: 'jericho', name: 'Jericho', type: 'City', lat: 31.871, lon: 35.444, comment: 'Ancient oasis city near the Jordan.', summary: 'First city taken by Joshua; healed blind Bartimaeus here.', verseCount: 64 },
  { id: 'hebron', name: 'Hebron', type: 'City', lat: 31.529, lon: 35.103, comment: 'Burial place of the Patriarchs.', summary: 'First capital of King David in the hill country of Judah.', verseCount: 73 },
  { id: 'beersheba', name: 'Beersheba', type: 'City', lat: 31.245, lon: 34.841, comment: 'Southern boundary of Israel.', summary: 'Well of the oath dug by Abraham and confirmed by Isaac.', verseCount: 34 },
  { id: 'samaria', name: 'Samaria', type: 'City', lat: 32.276, lon: 35.191, comment: 'Capital of the Northern Kingdom.', summary: 'Built by King Omri; region central to the Gospel and Acts 8.', verseCount: 118 },
  { id: 'bethel', name: 'Bethel', type: 'City', lat: 31.929, lon: 35.222, comment: '“House of God.”', summary: 'Where Jacob dreamed of the ladder reaching to heaven.', verseCount: 67 },
  { id: 'shiloh', name: 'Shiloh', type: 'City', lat: 32.055, lon: 35.289, comment: 'Early site of the Tabernacle.', summary: 'Spiritual center of Israel during the Judges and young Samuel.', verseCount: 32 },
  { id: 'caesarea', name: 'Caesarea Maritima', type: 'City', lat: 32.5, lon: 34.89, comment: 'Roman capital of Judea.', summary: 'Mediterranean port where Cornelius was baptized and Paul was imprisoned.', verseCount: 17 },
  { id: 'tyre', name: 'Tyre', type: 'City', lat: 33.27, lon: 35.203, comment: 'Ancient Phoenician port.', summary: 'Trading city north of Galilee whose king supplied cedar for Solomon’s Temple.', verseCount: 59 },
  { id: 'sidon', name: 'Sidon', type: 'City', lat: 33.561, lon: 35.375, comment: 'Ancient Phoenician coastal city.', summary: 'Northern neighbor of Tyre visited by Jesus and Paul.', verseCount: 38 },
  { id: 'damascus', name: 'Damascus', type: 'City', lat: 33.513, lon: 36.276, comment: 'Capital of Aram / Syria.', summary: 'On the road to Damascus, Saul of Tarsus encountered the risen Christ.', verseCount: 59 },
  { id: 'sinai', name: 'Mount Sinai', type: 'Mountain', lat: 28.539, lon: 33.975, comment: 'Also called Horeb.', summary: 'Mountain where God gave Moses the Ten Commandments and the Law.', verseCount: 37 },
  { id: 'memphis', name: 'Egypt', type: 'Region', lat: 29.845, lon: 31.251, comment: 'Land of the Nile Delta and Pharaohs.', summary: 'Region of Israel’s sojourn under Joseph and deliverance in the Exodus under Moses.', verseCount: 611 },
  { id: 'alexandria', name: 'Alexandria', type: 'City', lat: 31.2, lon: 29.918, comment: 'Major Egyptian port city.', summary: 'Home of the Septuagint translation and Apollos (Acts 18:24).', verseCount: 4 },
  { id: 'petra', name: 'Edom / Mount Seir', type: 'Region', lat: 30.328, lon: 35.444, comment: 'Highland region south of the Dead Sea.', summary: 'Homeland of Esau’s descendants along the King’s Highway.', verseCount: 95 },
  { id: 'ur', name: 'Ur of the Chaldeans', type: 'City', lat: 30.962, lon: 46.103, comment: 'Southern Mesopotamia.', summary: 'Ancient Sumerian city from which Abraham departed for Canaan.', verseCount: 4 },
  { id: 'babylon', name: 'Babylon', type: 'City', lat: 32.536, lon: 44.42, comment: 'Capital of Babylonia.', summary: 'Major empire of the Exile and setting of Daniel and Ezekiel.', verseCount: 286 },
  { id: 'susa', name: 'Susa (Shushan)', type: 'City', lat: 32.189, lon: 48.257, comment: 'Persian royal capital.', summary: 'Setting of the Book of Esther and Nehemiah’s service.', verseCount: 22 },
  { id: 'nineveh', name: 'Nineveh', type: 'City', lat: 36.359, lon: 43.152, comment: 'Capital of Assyria.', summary: 'Great city on the Tigris to which Jonah was sent to preach repentance.', verseCount: 18 },
  { id: 'haran', name: 'Haran', type: 'City', lat: 36.866, lon: 39.031, comment: 'Upper Mesopotamia.', summary: 'Crossroads where Terah settled and Abraham received his call.', verseCount: 12 },
  { id: 'antioch_syria', name: 'Antioch (Syria)', type: 'City', lat: 36.202, lon: 36.16, comment: 'Sending church of Paul.', summary: 'Where believers were first called Christians (Acts 11:26).', verseCount: 19 },
  { id: 'tarsus', name: 'Tarsus', type: 'City', lat: 36.916, lon: 34.895, comment: 'Capital of Cilicia.', summary: 'Birthplace and early home of the Apostle Paul.', verseCount: 5 },
  { id: 'iconium', name: 'Iconium', type: 'City', lat: 37.871, lon: 32.484, comment: 'Central Galatia (Konya).', summary: 'Key city visited during Paul’s first missionary journey.', verseCount: 6 },
  { id: 'ephesus', name: 'Ephesus', type: 'City', lat: 37.939, lon: 27.341, comment: 'Capital of Roman Asia.', summary: 'Major center of Paul’s ministry and first church of Revelation 2.', verseCount: 20 },
  { id: 'patmos', name: 'Patmos', type: 'Island', lat: 37.308, lon: 26.547, comment: 'Aegean island of exile.', summary: 'Where the Apostle John received the Book of Revelation.', verseCount: 1 },
  { id: 'philippi', name: 'Philippi', type: 'City', lat: 41.012, lon: 24.286, comment: 'Roman colony in Macedonia.', summary: 'First city in Europe where Paul planted a church (Acts 16).', verseCount: 5 },
  { id: 'thessalonica', name: 'Thessalonica', type: 'City', lat: 40.637, lon: 22.944, comment: 'Capital of Macedonia.', summary: 'Recipient of two of Paul’s earliest surviving letters.', verseCount: 7 },
  { id: 'athens', name: 'Athens', type: 'City', lat: 37.971, lon: 23.726, comment: 'Intellectual heart of Greece.', summary: 'Site of Paul’s famous Areopagus speech (Acts 17).', verseCount: 6 },
  { id: 'corinth', name: 'Corinth', type: 'City', lat: 37.906, lon: 22.88, comment: 'Commercial hub of Achaia.', summary: 'Strategic port city where Paul spent 18 months preaching.', verseCount: 8 },
  { id: 'malta', name: 'Malta', type: 'Island', lat: 35.912, lon: 14.442, comment: 'Mediterranean island.', summary: 'Where Paul was shipwrecked en route to Rome (Acts 28).', verseCount: 1 },
  { id: 'rome', name: 'Rome', type: 'City', lat: 41.902, lon: 12.496, comment: 'Capital of the Roman Empire.', summary: 'Destination of Paul’s final recorded ministry and the Book of Romans.', verseCount: 9 },
  { id: 'crete', name: 'Crete', type: 'Island', lat: 35.24, lon: 24.809, comment: 'Large Mediterranean island.', summary: 'Where Titus was left to appoint elders in every town.', verseCount: 5 },
  { id: 'cyprus', name: 'Cyprus (Salamis/Paphos)', type: 'Island', lat: 35.126, lon: 33.429, comment: 'Home island of Barnabas.', summary: 'First stop on Paul and Barnabas’s first missionary journey.', verseCount: 9 },
  { id: 'canaan', name: 'Canaan', type: 'Region', lat: 32.0, lon: 35.1, comment: 'The Promised Land between Jordan and the sea.', summary: 'Land promised to Abraham and inherited by Israel’s twelve tribes.', verseCount: 96 },
  { id: 'israel', name: 'Israel', type: 'Region', lat: 32.3, lon: 35.2, comment: 'Covenant people and northern/united kingdom.', summary: 'Name given to Jacob at Peniel and to the twelve-tribe nation.', verseCount: 2565 },
  { id: 'judah', name: 'Judah', type: 'Region', lat: 31.5, lon: 35.15, comment: 'Royal tribe and Southern Kingdom.', summary: 'Tribe of King David and Jesus the Messiah.', verseCount: 816 },
];

export const STARTER_PEOPLE: BiblicalPerson[] = [
  { id: 'jesus', name: 'Jesus', gender: 'Male', birthYear: '4 BC', deathYear: '30 AD', summary: 'Son of God, promised Messiah, crucified and risen Savior of the world.', verseCount: 983 },
  { id: 'moses', name: 'Moses', gender: 'Male', birthYear: '1526 BC', deathYear: '1406 BC', summary: 'Prophet and deliverer who led Israel out of Egypt and received the Law at Mount Sinai.', verseCount: 847 },
  { id: 'david', name: 'David', gender: 'Male', birthYear: '1040 BC', deathYear: '970 BC', summary: 'Shepherd, psalmist, and Israel’s greatest king with whom God made an everlasting covenant.', verseCount: 1085 },
  { id: 'abraham', name: 'Abraham', gender: 'Male', birthYear: '1996 BC', deathYear: '1821 BC', summary: 'Patriarch of faith called from Ur; promised descendants as numerous as the stars.', verseCount: 250 },
  { id: 'paul', name: 'Paul', gender: 'Male', birthYear: '5 AD', deathYear: '67 AD', summary: 'Apostle to the Gentiles (formerly Saul of Tarsus) who planted churches across the Roman world.', verseCount: 229 },
  { id: 'peter', name: 'Peter', gender: 'Male', summary: 'Galilean fisherman called by Jesus; bold spokesman of the apostles at Pentecost.', verseCount: 162 },
  { id: 'john_baptist', name: 'John the Baptist', gender: 'Male', summary: 'Wilderness prophet who prepared the way for Christ and baptized Him in the Jordan (John 1–3).', verseCount: 89 },
  { id: 'nicodemus', name: 'Nicodemus', gender: 'Male', summary: 'Pharisee and Jewish council member who visited Jesus by night to learn of new birth (John 3).', verseCount: 5 },
  { id: 'aaron', name: 'Aaron', gender: 'Male', birthYear: '1573 BC', deathYear: '1451 BC', summary: 'Elder brother of Moses and first High Priest of Israel.', verseCount: 350 },
  { id: 'joshua', name: 'Joshua', gender: 'Male', summary: 'Moses’ successor who faithfully led Israel across the Jordan into Canaan.', verseCount: 218 },
  { id: 'samuel', name: 'Samuel', gender: 'Male', summary: 'Last judge and prophet who anointed both Saul and David as kings.', verseCount: 140 },
  { id: 'saul', name: 'Saul', gender: 'Male', summary: 'Israel’s first king from the tribe of Benjamin.', verseCount: 398 },
  { id: 'solomon', name: 'Solomon', gender: 'Male', summary: 'David’s son, builder of the first Temple in Jerusalem, renowned for wisdom and proverbs.', verseCount: 300 },
  { id: 'elijah', name: 'Elijah', gender: 'Male', summary: 'Tishbite prophet who confronted Baal on Mount Carmel and departed in a whirlwind.', verseCount: 100 },
  { id: 'elisha', name: 'Elisha', gender: 'Male', summary: 'Successor of Elijah whose prophetic ministry was marked by compassion and miracles.', verseCount: 58 },
  { id: 'isaiah', name: 'Isaiah', gender: 'Male', summary: '8th-century BC prophet in Jerusalem who foretold the virgin birth and Suffering Servant.', verseCount: 54 },
  { id: 'jeremiah', name: 'Jeremiah', gender: 'Male', summary: 'The weeping prophet who warned Judah of exile and foretold the New Covenant.', verseCount: 147 },
  { id: 'daniel', name: 'Daniel', gender: 'Male', summary: 'Exiled Hebrew statesman in Babylon who interpreted dreams and remained faithful in the lions’ den.', verseCount: 83 },
  { id: 'jonah', name: 'Jonah', gender: 'Male', summary: 'Prophet sent to preach repentance to Nineveh.', verseCount: 20 },
  { id: 'mary_jesus', name: 'Mary', gender: 'Female', summary: 'Mother of Jesus, praised for trusting God’s word: "Let it be to me according to your word."', verseCount: 54 },
  { id: 'joseph_ot', name: 'Joseph', gender: 'Male', summary: 'Son of Jacob sold into Egypt who rose to save nations from famine through God’s providence.', verseCount: 245 },
  { id: 'jacob', name: 'Jacob', gender: 'Male', summary: 'Son of Isaac, renamed Israel; father of the twelve tribes.', verseCount: 377 },
  { id: 'sarah', name: 'Sarah', gender: 'Female', summary: 'Wife of Abraham and mother of Isaac, honored for faith in God’s promise.', verseCount: 59 },
  { id: 'ruth', name: 'Ruth', gender: 'Female', summary: 'Moabite widow whose loyalty to Naomi placed her in King David’s and Jesus’ lineage.', verseCount: 12 },
  { id: 'esther', name: 'Esther', gender: 'Female', summary: 'Jewish queen of Persia who risked her life to save her people.', verseCount: 56 },
  { id: 'nehemiah', name: 'Nehemiah', gender: 'Male', summary: 'Cupbearer to Artaxerxes who led the rebuilding of Jerusalem’s walls.', verseCount: 9 },
  { id: 'john_apostle', name: 'John', gender: 'Male', summary: 'Beloved disciple, brother of James; author of the Gospel of John, 1–3 John, and Revelation.', verseCount: 135 },
  { id: 'luke', name: 'Luke', gender: 'Male', summary: 'Beloved physician and companion of Paul; author of the Gospel of Luke and Acts.', verseCount: 3 },
  { id: 'barnabas', name: 'Barnabas', gender: 'Male', summary: '"Son of Encouragement," Cypriot Levite who vouched for Paul and joined his first mission.', verseCount: 29 },
  { id: 'timothy', name: 'Timothy', gender: 'Male', summary: 'Young pastor from Lystra mentored by Paul as his "true child in the faith."', verseCount: 24 },
  { id: 'stephen', name: 'Stephen', gender: 'Male', summary: 'Full of faith and the Holy Spirit; the first Christian martyr (Acts 6–7).', verseCount: 7 },
];

export interface MapRoute {
  id: string;
  label: string;
  color: string;
  points: [number, number][]; // [lat, lon]
}

export const PAUL_JOURNEYS: MapRoute[] = [
  {
    id: 'exodus',
    label: 'Exodus Route',
    color: '#d97706',
    points: [
      [29.845, 31.251],
      [29.96, 32.55],
      [28.539, 33.975],
      [29.55, 35.0],
      [30.328, 35.444],
      [31.77, 35.63],
      [31.871, 35.444],
    ],
  },
  {
    id: 'journey1',
    label: 'Paul 1st Journey',
    color: '#2563eb',
    points: [
      [36.202, 36.16],
      [35.18, 33.9],
      [34.77, 32.42],
      [36.88, 30.7],
      [38.3, 31.18],
      [37.871, 32.484],
      [37.57, 32.45],
      [36.202, 36.16],
    ],
  },
  {
    id: 'journey2',
    label: 'Paul 2nd Journey',
    color: '#059669',
    points: [
      [36.202, 36.16],
      [36.916, 34.895],
      [37.871, 32.484],
      [39.76, 26.15],
      [41.012, 24.286],
      [40.637, 22.944],
      [37.971, 23.726],
      [37.906, 22.88],
      [37.939, 27.341],
      [32.5, 34.89],
      [31.778, 35.235],
    ],
  },
  {
    id: 'rome',
    label: 'Voyage to Rome',
    color: '#dc2626',
    points: [
      [32.5, 34.89],
      [33.561, 35.375],
      [36.26, 29.98],
      [35.24, 24.809],
      [35.912, 14.442],
      [37.07, 15.29],
      [40.82, 14.12],
      [41.902, 12.496],
    ],
  },
];

// Curated starter timeline (renders immediately offline before full pack download)
export const STARTER_EVENTS: BiblicalEvent[] = [
  { id: 'e1', title: 'Creation of all things', year: -4003, yearLabel: '4003 BC', duration: '7D', era: 'creation', bookId: 1, chapter: 1, verse: 1 },
  { id: 'e2', title: 'The Great Flood (Noah)', year: -2348, yearLabel: '2348 BC', duration: '1Y', era: 'creation', bookId: 1, chapter: 7, verse: 11 },
  { id: 'e3', title: 'Tower of Babel', year: -2242, yearLabel: '2242 BC', duration: '', era: 'creation', bookId: 1, chapter: 11, verse: 4 },
  { id: 'e4', title: 'Call of Abraham', year: -1921, yearLabel: '1921 BC', duration: '', era: 'creation', bookId: 1, chapter: 12, verse: 1 },
  { id: 'e5', title: 'Joseph sold into Egypt', year: -1728, yearLabel: '1728 BC', duration: '', era: 'creation', bookId: 1, chapter: 37, verse: 28 },
  { id: 'e6', title: 'The Exodus from Egypt', year: -1446, yearLabel: '1446 BC', duration: '', era: 'exodus', bookId: 2, chapter: 12, verse: 31 },
  { id: 'e7', title: 'Ten Commandments at Sinai', year: -1446, yearLabel: '1446 BC', duration: '', era: 'exodus', bookId: 2, chapter: 20, verse: 1 },
  { id: 'e8', title: 'Israel crosses the Jordan', year: -1406, yearLabel: '1406 BC', duration: '', era: 'exodus', bookId: 6, chapter: 3, verse: 17 },
  { id: 'e9', title: 'Gideon defeats Midian', year: -1191, yearLabel: '1191 BC', duration: '', era: 'judges', bookId: 7, chapter: 7, verse: 19 },
  { id: 'e10', title: 'Samuel called by God', year: -1100, yearLabel: '1100 BC', duration: '', era: 'judges', bookId: 9, chapter: 3, verse: 10 },
  { id: 'e11', title: 'Saul anointed first king', year: -1050, yearLabel: '1050 BC', duration: '40Y', era: 'united', bookId: 9, chapter: 10, verse: 1 },
  { id: 'e12', title: 'David anointed king of Israel', year: -1010, yearLabel: '1010 BC', duration: '40Y', era: 'united', bookId: 10, chapter: 5, verse: 3 },
  { id: 'e13', title: 'Solomon dedicates the Temple', year: -959, yearLabel: '959 BC', duration: '', era: 'united', bookId: 11, chapter: 8, verse: 10 },
  { id: 'e14', title: 'Kingdom divides (Israel & Judah)', year: -931, yearLabel: '931 BC', duration: '', era: 'divided', bookId: 11, chapter: 12, verse: 16 },
  { id: 'e15', title: 'Elijah on Mount Carmel', year: -863, yearLabel: '863 BC', duration: '', era: 'divided', bookId: 11, chapter: 18, verse: 38 },
  { id: 'e16', title: 'Fall of Samaria (Assyria)', year: -722, yearLabel: '722 BC', duration: '', era: 'divided', bookId: 12, chapter: 17, verse: 6 },
  { id: 'e17', title: 'Fall of Jerusalem & Exile', year: -586, yearLabel: '586 BC', duration: '70Y', era: 'divided', bookId: 12, chapter: 25, verse: 9 },
  { id: 'e18', title: 'Decree of Cyrus to return', year: -538, yearLabel: '538 BC', duration: '', era: 'return', bookId: 15, chapter: 1, verse: 1 },
  { id: 'e19', title: 'Second Temple completed', year: -516, yearLabel: '516 BC', duration: '', era: 'return', bookId: 15, chapter: 6, verse: 15 },
  { id: 'e20', title: 'Nehemiah rebuilds Jerusalem wall', year: -445, yearLabel: '445 BC', duration: '52D', era: 'return', bookId: 16, chapter: 6, verse: 15 },
  { id: 'e21', title: 'Birth of Jesus in Bethlehem', year: -4, yearLabel: '4 BC', duration: '', era: 'gospels', bookId: 42, chapter: 2, verse: 7 },
  { id: 'e22', title: 'Baptism & Ministry of Jesus Begins', year: 27, yearLabel: '27 AD', duration: '', era: 'gospels', bookId: 40, chapter: 3, verse: 16 },
  { id: 'e22b', title: 'Jesus Teaches Nicodemus by Night', year: 27, yearLabel: '27 AD', duration: '', era: 'gospels', bookId: 43, chapter: 3, verse: 1 },
  { id: 'e23', title: 'Crucifixion & Resurrection', year: 30, yearLabel: '30 AD', duration: '3D', era: 'gospels', bookId: 43, chapter: 19, verse: 30 },
  { id: 'e24', title: 'Day of Pentecost', year: 30, yearLabel: '30 AD', duration: '', era: 'church', bookId: 44, chapter: 2, verse: 4 },
  { id: 'e25', title: 'Conversion of Saul (Paul)', year: 34, yearLabel: '34 AD', duration: '', era: 'church', bookId: 44, chapter: 9, verse: 4 },
  { id: 'e26', title: 'Council of Jerusalem', year: 49, yearLabel: '49 AD', duration: '', era: 'church', bookId: 44, chapter: 15, verse: 6 },
  { id: 'e27', title: 'Paul arrives in Rome', year: 60, yearLabel: '60 AD', duration: '2Y', era: 'church', bookId: 44, chapter: 28, verse: 16 },
  { id: 'e28', title: 'John writes Revelation on Patmos', year: 95, yearLabel: '95 AD', duration: '', era: 'church', bookId: 66, chapter: 1, verse: 9 },
];

// OSIS book abbreviations used by OpenBible.info / TSK cross references
const OSIS_TO_BOOK_ID: Record<string, number> = {
  Gen: 1, Exod: 2, Lev: 3, Num: 4, Deut: 5, Josh: 6, Judg: 7, Ruth: 8,
  '1Sam': 9, '2Sam': 10, '1Kgs': 11, '2Kgs': 12, '1Chr': 13, '2Chr': 14,
  Ezra: 15, Neh: 16, Esth: 17, Job: 18, Ps: 19, Prov: 20, Eccl: 21, Song: 22,
  Isa: 23, Jer: 24, Lam: 25, Ezek: 26, Dan: 27, Hos: 28, Joel: 29, Amos: 30,
  Obad: 31, Jonah: 32, Mic: 33, Nah: 34, Hab: 35, Zeph: 36, Hag: 37, Zech: 38,
  Mal: 39, Matt: 40, Mark: 41, Luke: 42, John: 43, Acts: 44, Rom: 45,
  '1Cor': 46, '2Cor': 47, Gal: 48, Eph: 49, Phil: 50, Col: 51,
  '1Thess': 52, '2Thess': 53, '1Tim': 54, '2Tim': 55, Titus: 56, Phlm: 57,
  Heb: 58, Jas: 59, '1Pet': 60, '2Pet': 61, '1John': 62, '2John': 63, '3John': 64,
  Jude: 65, Rev: 66,
};

const BOOK_ID_TO_OSIS: Record<number, string> = Object.fromEntries(
  Object.entries(OSIS_TO_BOOK_ID).map(([k, v]) => [v, k])
);

const BOOK_NAME_BY_ID: Record<number, string> = Object.fromEntries(
  BIBLE_BOOKS.map((b) => [b.id, b.name])
);

// Canonical 66 per-book IDs for lightweight online TSK cross-references
const ONLINE_XREF_BOOK_IDS: string[] = [
  'gn', 'ex', 'lv', 'nm', 'dt', 'js', 'jz', 'rt', '1sm', '2sm', '1rs', '2rs',
  '1cr', '2cr', 'ed', 'ne', 'et', 'juf3', 'sl', 'pv', 'ec', 'ct', 'is', 'jr',
  'lm', 'ez', 'dn', 'os', 'jl', 'am', 'ob', 'jn', 'mq', 'na', 'hc', 'sf',
  'ag', 'zc', 'ml', 'mt', 'mc', 'lc', 'jo', 'atos', 'rm', '1co', '2co', 'gl',
  'ef', 'fp', 'cl', '1ts', '2ts', '1tm', '2tm', 'tt', 'fm', 'hb', 'tg', '1pe',
  '2pe', '1jo', '2jo', '3jo', 'jd', 'ap',
];

const ONLINE_CODE_TO_BOOK_ID: Record<string, number> = (() => {
  const map: Record<string, number> = {};
  ONLINE_XREF_BOOK_IDS.forEach((slug, i) => {
    map[slug] = i + 1;
  });
  map['jó'] = 18;
  return map;
})();

export function toOsisKey(bookId: number, chapter: number, verse: number): string {
  const osis = BOOK_ID_TO_OSIS[bookId] || 'John';
  return `${osis}.${chapter}.${verse}`;
}

export function formatOsisRef(osisRef: string): {
  displayRef: string;
  bookId?: number;
  chapter?: number;
  verse?: number;
  endVerse?: number;
} {
  const [startPart, endPart] = osisRef.split('-');
  const m1 = startPart.match(/^([1-3]?[A-Za-z]+)\.(\d+)\.(\d+)$/);
  if (!m1) return { displayRef: osisRef.replace(/\./g, ' ') };
  const bookId = OSIS_TO_BOOK_ID[m1[1]];
  const chapter = Number(m1[2]);
  const verse = Number(m1[3]);
  const bookName = bookId ? BOOK_NAME_BY_ID[bookId] : m1[1];
  if (endPart) {
    const m2 = endPart.match(/^([1-3]?[A-Za-z]+)\.(\d+)\.(\d+)$/);
    if (m2 && m2[1] === m1[1] && Number(m2[2]) === chapter) {
      return {
        displayRef: `${bookName} ${chapter}:${verse}–${m2[3]}`,
        bookId,
        chapter,
        verse,
        endVerse: Number(m2[3]),
      };
    }
    if (m2) {
      const endBookId = OSIS_TO_BOOK_ID[m2[1]];
      const endBookName = endBookId ? BOOK_NAME_BY_ID[endBookId] : m2[1];
      return {
        displayRef: `${bookName} ${chapter}:${verse}–${endBookName} ${m2[2]}:${m2[3]}`,
        bookId,
        chapter,
        verse,
      };
    }
  }
  return {
    displayRef: `${bookName} ${chapter}:${verse}`,
    bookId,
    chapter,
    verse,
  };
}

function formatOnlineTskRef(raw: string): {
  toRef: string;
  displayRef: string;
  bookId?: number;
  chapter?: number;
  verse?: number;
  endVerse?: number;
} {
  const parts = raw.split('.');
  if (parts.length < 3) return { toRef: raw, displayRef: raw };
  const slug = parts[0].toLowerCase();
  const bookId = ONLINE_CODE_TO_BOOK_ID[slug];
  const chapter = Number(parts[1]);
  const [vStr, endStr] = parts[2].split('-');
  const verse = Number(vStr);
  const endVerse = endStr ? Number(endStr) : undefined;
  const bookName = bookId ? BOOK_NAME_BY_ID[bookId] : parts[0];
  const displayRef =
    endVerse && endVerse > verse
      ? `${bookName} ${chapter}:${verse}–${endVerse}`
      : `${bookName} ${chapter}:${verse}`;
  return { toRef: raw, displayRef, bookId, chapter, verse, endVerse };
}

function classifyEra(year: number): BiblicalEraId {
  if (year < -1450) return 'creation';
  if (year < -1374) return 'exodus';
  if (year < -1050) return 'judges';
  if (year < -930) return 'united';
  if (year < -538) return 'divided';
  if (year < -5) return 'return';
  if (year <= 30) return 'gospels';
  return 'church';
}

function formatYear(year: number): string {
  if (!Number.isFinite(year)) return '';
  if (year < 0) return `${Math.abs(Math.round(year))} BC`;
  if (year === 0) return '1 AD';
  return `${Math.round(year)} AD`;
}

function parseVerseSort(verseSort?: string): { bookId?: number; chapter?: number; verse?: number } {
  if (!verseSort || verseSort.length < 8) return {};
  const bookId = Number(verseSort.slice(0, 2));
  const chapter = Number(verseSort.slice(2, 5));
  const verse = Number(verseSort.slice(5, 8));
  if (!bookId || bookId < 1 || bookId > 66 || !chapter || !verse) return {};
  return { bookId, chapter, verse };
}

function stripMarkdownLinks(text: string): string {
  return text.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\s+/g, ' ').trim();
}

const DB_NAME = 'scribepad_study_v1';
const STORE_NAME = 'packs';
const META_KEY = 'scribepad_study_meta_v1';
const RECENT_KEY = 'scribepad_study_recent_v1';
const PROMPT_DISMISSED_KEY = 'scribepad_study_prompt_dismissed_v1';
const DEVICE_DIR = 'ScribePad/study';

function getCapFS(): any | null {
  try {
    const cap = (window as any)?.Capacitor;
    if (cap?.isNativePlatform?.() && cap?.Plugins?.Filesystem) {
      return cap.Plugins.Filesystem;
    }
  } catch {
    // web fallback
  }
  return null;
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Offline storage is unavailable on this device.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open study DB'));
  });
}

async function idbSet(key: string, value: any): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function idbGet<T>(key: string): Promise<T | null> {
  try {
    const db = await openDB();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function idbDelete(key: string): Promise<void> {
  try {
    const db = await openDB();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

export function getDownloadedStudyMeta(): Partial<Record<StudyPackId, DownloadedStudyMeta>> {
  try {
    const raw = localStorage.getItem(META_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveMeta(meta: Partial<Record<StudyPackId, DownloadedStudyMeta>>) {
  try {
    localStorage.setItem(META_KEY, JSON.stringify(meta));
  } catch {
    // ignore
  }
}

export function formatPackSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function isStudyPromptDismissed(): boolean {
  try {
    return localStorage.getItem(PROMPT_DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

export function dismissStudyPrompt(): void {
  try {
    localStorage.setItem(PROMPT_DISMISSED_KEY, '1');
  } catch {
    // ignore
  }
}

export function getRecentStudyItems(): RecentStudyItem[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.slice(0, 8) : [];
  } catch {
    return [];
  }
}

export function recordRecentStudyItem(item: Omit<RecentStudyItem, 'ts'>): RecentStudyItem[] {
  const prev = getRecentStudyItems().filter((r) => r.id !== item.id);
  const next: RecentStudyItem[] = [{ ...item, ts: Date.now() }, ...prev].slice(0, 8);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

interface ChapterIndexEntry {
  verses: string[];
  writer?: string;
}

// Memory caches so switching views is instantaneous
let placesCache: BiblicalPlace[] | null = null;
let peopleCache: BiblicalPerson[] | null = null;
let timelineCache: BiblicalEvent[] | null = null;
let crossRefCache: Record<string, string[]> | null = null;
let chaptersCache: Record<string, ChapterIndexEntry> | null = null;
const onlineBookXrefCache = new Map<number, Record<string, string[]>>();

const FULL_SUMMARY_FORMAT_VERSION = 2;

function parsePlacesJson(text: string): BiblicalPlace[] {
  const raw = JSON.parse(text) as any[];
  const places: BiblicalPlace[] = [];
  for (const row of raw) {
    const f = row?.fields;
    if (!f) continue;
    const lat = Number(f.latitude ?? f.openBibleLat);
    const lon = Number(f.longitude ?? f.openBibleLong);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const rawDict = Array.isArray(f.dictText) ? f.dictText[0] || '' : '';
    places.push({
      id: row.id || f.placeLookup || f.displayTitle,
      name: f.displayTitle || f.kjvName || 'Unknown',
      type: f.featureType || 'Place',
      lat,
      lon,
      comment: f.comment || '',
      summary: stripMarkdownLinks(String(rawDict)),
      verseCount: Number(f.verseCount) || 0,
      verseIds: Array.isArray(f.verses) ? f.verses : undefined,
    });
  }
  places.sort((a, b) => b.verseCount - a.verseCount || a.name.localeCompare(b.name));
  return places;
}

function parsePeopleJson(text: string): BiblicalPerson[] {
  const raw = JSON.parse(text) as any[];
  const people: BiblicalPerson[] = [];
  for (const row of raw) {
    const f = row?.fields;
    if (!f || !f.displayTitle) continue;
    const rawDict = typeof f.dictText === 'string'
      ? f.dictText
      : Array.isArray(f.dictText)
        ? f.dictText[0] || ''
        : f.dictionaryText || '';
    people.push({
      id: row.id || f.personLookup || f.displayTitle,
      name: String(f.displayTitle || f.name).trim(),
      gender: typeof f.gender === 'string' ? f.gender : undefined,
      birthYear: f.birthYear ? formatYear(Number(f.birthYear)) : undefined,
      deathYear: f.deathYear ? formatYear(Number(f.deathYear)) : undefined,
      summary: stripMarkdownLinks(String(rawDict)),
      verseCount: Number(f.verseCount) || 0,
      verseIds: Array.isArray(f.verses) ? f.verses : undefined,
    });
  }
  people.sort((a, b) => b.verseCount - a.verseCount || a.name.localeCompare(b.name));
  return people;
}

export async function downloadStudyPack(
  id: StudyPackId,
  onProgress?: (pct: number) => void
): Promise<DownloadedStudyMeta> {
  const info = STUDY_PACKS.find((p) => p.id === id);
  if (!info) throw new Error(`Unknown study pack: ${id}`);

  const resp = await fetch(info.downloadUrl);
  if (!resp.ok) throw new Error(`Download failed (HTTP ${resp.status})`);

  const total = Number(resp.headers.get('content-length')) || info.expectedBytes;
  let text = '';

  if (resp.body && typeof resp.body.getReader === 'function') {
    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    let received = 0;
    const chunks: string[] = [];
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        received += value.byteLength;
        chunks.push(decoder.decode(value, { stream: true }));
        if (onProgress && total > 0) {
          onProgress(Math.min(98, Math.round((received / total) * 100)));
        }
      }
    }
    chunks.push(decoder.decode());
    text = chunks.join('');
  } else {
    text = await resp.text();
  }

  let itemCount = 0;
  let payloadToStore: any;

  if (id === 'places') {
    const places = parsePlacesJson(text);
    itemCount = places.length;
    payloadToStore = places;
    placesCache = places;
  } else if (id === 'people') {
    const people = parsePeopleJson(text);
    itemCount = people.length;
    payloadToStore = people;
    peopleCache = people;
  } else if (id === 'timeline') {
    const raw = JSON.parse(text) as any[];
    const events: BiblicalEvent[] = [];
    for (const row of raw) {
      const f = row?.fields;
      if (!f || !f.title) continue;
      const year = Number(f.startDate ?? f.sortKey);
      if (!Number.isFinite(year)) continue;
      const vs = parseVerseSort(f.verseSort);
      events.push({
        id: row.id || String(f.eventID || f.title),
        title: String(f.title).trim(),
        year,
        yearLabel: formatYear(year),
        duration: typeof f.duration === 'string' ? f.duration : '',
        era: classifyEra(year),
        ...vs,
        verseIds: Array.isArray(f.verses) ? f.verses : undefined,
      });
    }
    events.sort((a, b) => a.year - b.year);
    itemCount = events.length;
    payloadToStore = events;
    timelineCache = events;
  } else if (id === 'chapters') {
    const raw = JSON.parse(text) as any[];
    const index: Record<string, ChapterIndexEntry> = {};
    for (const row of raw) {
      const f = row?.fields;
      if (!f?.osisRef || !Array.isArray(f.verses)) continue;
      const writerSlug = Array.isArray(f.writerLookup) && f.writerLookup[0]
        ? String(f.writerLookup[0]).replace(/_\d+$/, '').replace(/_/g, ' ')
        : undefined;
      index[String(f.osisRef)] = {
        verses: f.verses,
        writer: writerSlug ? writerSlug.replace(/\b\w/g, (c) => c.toUpperCase()) : undefined,
      };
      itemCount++;
    }
    payloadToStore = index;
    chaptersCache = index;
  } else {
    // crossrefs TSV: "From\tTo\tVotes"
    const lines = text.split(/\r?\n/);
    const map: Record<string, string[]> = {};
    let count = 0;
    for (let i = 1; i < lines.length; i++) {
      const line = lines[i];
      if (!line) continue;
      const parts = line.split('\t');
      if (parts.length < 3) continue;
      const from = parts[0];
      const to = parts[1];
      const votes = Number(parts[2]) || 0;
      if (votes < 0) continue;
      if (!map[from]) map[from] = [];
      map[from].push(`${to}|${votes}`);
      count++;
    }
    itemCount = count;
    payloadToStore = map;
    crossRefCache = map;
    arcDatasetCache = null;
    bookVerseConnCache.clear();
  }

  await idbSet(id, payloadToStore);

  // Best-effort mirror to Android Documents/ScribePad/study/
  const fs = getCapFS();
  if (fs) {
    try {
      await fs.writeFile({
        path: `${DEVICE_DIR}/${info.filename}`,
        directory: 'DOCUMENTS',
        data: text,
        encoding: 'utf8',
        recursive: true,
      });
    } catch {
      // ignore mirror failures; IndexedDB already has the processed pack
    }
  }

  const meta: DownloadedStudyMeta = {
    id,
    downloadedAt: new Date().toISOString(),
    itemCount,
    sizeBytes: text.length,
    formatVersion: FULL_SUMMARY_FORMAT_VERSION,
  };
  const allMeta = getDownloadedStudyMeta();
  allMeta[id] = meta;
  saveMeta(allMeta);
  onProgress?.(100);
  return meta;
}

export async function removeStudyPack(id: StudyPackId): Promise<void> {
  await idbDelete(id);
  if (id === 'places') placesCache = null;
  if (id === 'people') peopleCache = null;
  if (id === 'timeline') timelineCache = null;
  if (id === 'chapters') chaptersCache = null;
  if (id === 'crossrefs') {
    crossRefCache = null;
    arcDatasetCache = null;
    bookVerseConnCache.clear();
  }
  const info = STUDY_PACKS.find((p) => p.id === id);
  const fs = getCapFS();
  if (fs && info) {
    try {
      await fs.deleteFile({ path: `${DEVICE_DIR}/${info.filename}`, directory: 'DOCUMENTS' });
    } catch {
      // ignore
    }
  }
  const allMeta = getDownloadedStudyMeta();
  delete allMeta[id];
  saveMeta(allMeta);
}

async function tryUpgradePackFromDeviceOrOnline<T>(
  id: 'places' | 'people',
  parser: (text: string) => T[]
): Promise<T[] | null> {
  const info = STUDY_PACKS.find((p) => p.id === id);
  const fs = getCapFS();
  if (fs && info) {
    try {
      const file = await fs.readFile({
        path: `${DEVICE_DIR}/${info.filename}`,
        directory: 'DOCUMENTS',
        encoding: 'utf8',
      });
      if (file?.data) {
        const parsed = parser(file.data);
        await idbSet(id, parsed);
        const allMeta = getDownloadedStudyMeta();
        if (allMeta[id]) {
          allMeta[id] = { ...allMeta[id]!, formatVersion: FULL_SUMMARY_FORMAT_VERSION };
          saveMeta(allMeta);
        }
        return parsed;
      }
    } catch {
      // fall through to online refresh if available
    }
  }
  if (typeof navigator === 'undefined' || navigator.onLine !== false) {
    try {
      await downloadStudyPack(id);
      return await idbGet<T[]>(id);
    } catch {
      // ignore network failures offline
    }
  }
  return null;
}

export async function loadPlaces(): Promise<{ places: BiblicalPlace[]; isFullPack: boolean }> {
  if (placesCache) return { places: placesCache, isFullPack: true };
  const stored = await idbGet<BiblicalPlace[]>('places');
  if (stored && stored.length > 0) {
    const meta = getDownloadedStudyMeta().places;
    if (!meta?.formatVersion || meta.formatVersion < FULL_SUMMARY_FORMAT_VERSION) {
      const upgraded = await tryUpgradePackFromDeviceOrOnline('places', parsePlacesJson);
      if (upgraded && upgraded.length > 0) {
        placesCache = upgraded;
        return { places: upgraded, isFullPack: true };
      }
    }
    placesCache = stored;
    return { places: stored, isFullPack: true };
  }
  return { places: STARTER_PLACES, isFullPack: false };
}

export async function loadPeople(): Promise<{ people: BiblicalPerson[]; isFullPack: boolean }> {
  if (peopleCache) return { people: peopleCache, isFullPack: true };
  const stored = await idbGet<BiblicalPerson[]>('people');
  if (stored && stored.length > 0) {
    const meta = getDownloadedStudyMeta().people;
    if (!meta?.formatVersion || meta.formatVersion < FULL_SUMMARY_FORMAT_VERSION) {
      const upgraded = await tryUpgradePackFromDeviceOrOnline('people', parsePeopleJson);
      if (upgraded && upgraded.length > 0) {
        peopleCache = upgraded;
        return { people: upgraded, isFullPack: true };
      }
    }
    peopleCache = stored;
    return { people: stored, isFullPack: true };
  }
  return { people: STARTER_PEOPLE, isFullPack: false };
}

export async function searchPeople(
  rawQuery: string
): Promise<{ people: BiblicalPerson[]; isFullPack: boolean }> {
  const { people, isFullPack } = await loadPeople();
  const q = rawQuery.trim().toLowerCase();
  if (!q) return { people: people.slice(0, 24), isFullPack };
  const exact: BiblicalPerson[] = [];
  const prefix: BiblicalPerson[] = [];
  const contains: BiblicalPerson[] = [];
  for (const p of people) {
    const n = p.name.toLowerCase();
    if (n === q) exact.push(p);
    else if (n.startsWith(q) && prefix.length < 16) prefix.push(p);
    else if ((n.includes(q) || p.summary.toLowerCase().includes(q)) && contains.length < 18) {
      contains.push(p);
    }
    if (exact.length >= 6 && prefix.length >= 16 && contains.length >= 18) break;
  }
  return { people: [...exact, ...prefix, ...contains].slice(0, 30), isFullPack };
}

export async function loadTimeline(): Promise<{ events: BiblicalEvent[]; isFullPack: boolean }> {
  if (timelineCache) return { events: timelineCache, isFullPack: true };
  const stored = await idbGet<BiblicalEvent[]>('timeline');
  if (stored && stored.length > 0) {
    timelineCache = stored;
    return { events: stored, isFullPack: true };
  }
  return { events: STARTER_EVENTS, isFullPack: false };
}

async function loadChapterIndex(): Promise<Record<string, ChapterIndexEntry> | null> {
  if (chaptersCache) return chaptersCache;
  const stored = await idbGet<Record<string, ChapterIndexEntry>>('chapters');
  if (stored) {
    chaptersCache = stored;
    return stored;
  }
  return null;
}

/**
 * Fetches lightweight per-book TSK JSON online (~10-95 KB) and caches it in memory & IndexedDB
 * so Related Verses work seamlessly right away without a mandatory 7.9 MB download.
 */
async function fetchOnlineBookXrefs(bookId: number): Promise<Record<string, string[]> | null> {
  if (onlineBookXrefCache.has(bookId)) {
    return onlineBookXrefCache.get(bookId)!;
  }
  const cacheKey = `online_xref_book_${bookId}`;
  const stored = await idbGet<Record<string, string[]>>(cacheKey);
  if (stored) {
    onlineBookXrefCache.set(bookId, stored);
    return stored;
  }
  const slug = ONLINE_XREF_BOOK_IDS[bookId - 1];
  if (!slug) return null;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;

  const url = `https://raw.githubusercontent.com/thiagobodruk/open-bible/main/public/xrefs/${slug}.json`;
  const resp = await fetch(url);
  if (!resp.ok) return null;
  const parsed = (await resp.json()) as Record<string, string[]>;
  if (parsed && typeof parsed === 'object') {
    onlineBookXrefCache.set(bookId, parsed);
    void idbSet(cacheKey, parsed).catch(() => {});
    return parsed;
  }
  return null;
}

export async function lookupCrossReferences(
  bookId: number,
  chapter: number,
  verse: number
): Promise<{ items: CrossRefItem[]; needsDownload: boolean; fromOnline?: boolean }> {
  if (!crossRefCache) {
    const stored = await idbGet<Record<string, string[]>>('crossrefs');
    if (stored) {
      crossRefCache = stored;
    }
  }

  // 1. Offline complete 340k index (sorted by relevance)
  if (crossRefCache) {
    const key = toOsisKey(bookId, chapter, verse);
    const raw = crossRefCache[key] || [];
    const items: CrossRefItem[] = raw
      .map((entry) => {
        const [toRef, vStr] = entry.split('|');
        const votes = Number(vStr) || 0;
        const parsed = formatOsisRef(toRef);
        return {
          toRef,
          displayRef: parsed.displayRef,
          votes,
          bookId: parsed.bookId,
          chapter: parsed.chapter,
          verse: parsed.verse,
          endVerse: parsed.endVerse,
        };
      })
      .sort((a, b) => b.votes - a.votes);
    return { items, needsDownload: false, fromOnline: false };
  }

  // 2. Online-first per-book TSK JSON (~10-95 KB)
  try {
    const bookMap = await fetchOnlineBookXrefs(bookId);
    if (bookMap) {
      const list = bookMap[`${chapter}.${verse}`] || [];
      const items: CrossRefItem[] = list.map((raw, idx) => {
        const parsed = formatOnlineTskRef(raw);
        return {
          toRef: parsed.toRef,
          displayRef: parsed.displayRef,
          votes: Math.max(1, list.length - idx),
          bookId: parsed.bookId,
          chapter: parsed.chapter,
          verse: parsed.verse,
          endVerse: parsed.endVerse,
        };
      });
      return { items, needsDownload: false, fromOnline: true };
    }
  } catch {
    // offline or transient failure
  }

  return { items: [], needsDownload: true };
}

export interface ChapterContextSummary {
  places: BiblicalPlace[];
  people: BiblicalPerson[];
  events: BiblicalEvent[];
  era: BiblicalEra;
  writer?: string;
  exactMatched: boolean;
}

const AMBIGUOUS_PLACE_NAMES = new Set(['Ai', 'On', 'Dan', 'No', 'Ur', 'Sin', 'Eden', 'Uz', 'Ham', 'Shur', 'Ash', 'Gad', 'Asher', 'Judah', 'Israel']);
const AMBIGUOUS_PERSON_NAMES = new Set(['Dan', 'On', 'Gad', 'Asher', 'Judah', 'Israel', 'Ruth', 'Grace', 'Faith', 'Mark', 'John', 'Luke', 'Paul', 'Peter', 'James', 'Mary']);

/**
 * Finds Places, People, Events & Era associated with the current passage.
 * Uses exact Chapter Context Index verse IDs when downloaded, or fast word-boundary scanning
 * against the loaded chapter verses when online/starter-only.
 */
export async function getChapterContext(params: {
  bookId: number;
  chapter: number;
  verse: number;
  chapterText: string;
}): Promise<ChapterContextSummary> {
  const { bookId, chapter, chapterText } = params;
  const [{ places }, { people }, { events }, chapterIdx] = await Promise.all([
    loadPlaces(),
    loadPeople(),
    loadTimeline(),
    loadChapterIndex(),
  ]);

  const intro = getBookIntro(bookId);
  const osisBook = BOOK_ID_TO_OSIS[bookId] || '';
  const chEntry = chapterIdx ? chapterIdx[`${osisBook}.${chapter}`] : undefined;
  const verseSet = chEntry?.verses ? new Set(chEntry.verses) : null;

  let matchedPlaces: BiblicalPlace[] = [];
  let matchedPeople: BiblicalPerson[] = [];
  let matchedEvents: BiblicalEvent[] = [];

  if (verseSet) {
    matchedPlaces = places
      .filter((p) => p.verseIds?.some((id) => verseSet.has(id)))
      .slice(0, 24);
    matchedPeople = people
      .filter((p) => p.verseIds?.some((id) => verseSet.has(id)))
      .slice(0, 24);
    matchedEvents = events.filter(
      (ev) =>
        ev.verseIds?.some((id) => verseSet.has(id)) ||
        (ev.bookId === bookId && ev.chapter === chapter)
    );
  }

  // Fallback text scan (used when Chapters index isn't downloaded yet, OR when starter sets lack verseIds)
  if (!verseSet && chapterText.trim()) {
    const cleanText = chapterText;
    const matchName = (name: string, strictSet: Set<string>): boolean => {
      const base = name.split('(')[0].split('/')[0].trim();
      if (base.length < 3) return false;
      const escaped = base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      // Always match exact word boundary with uppercase start
      const re = new RegExp(`\\b${escaped}\\b`, strictSet.has(base) ? '' : 'i');
      if (strictSet.has(base)) {
        const capRe = new RegExp(`\\b${escaped}\\b`);
        return capRe.test(cleanText);
      }
      return re.test(cleanText);
    };

    if (matchedPlaces.length === 0) {
      matchedPlaces = places
        .filter((p) => matchName(p.name, AMBIGUOUS_PLACE_NAMES))
        .slice(0, 24);
    }
    if (matchedPeople.length === 0) {
      matchedPeople = people
        .filter((p) => matchName(p.name, AMBIGUOUS_PERSON_NAMES))
        .slice(0, 24);
    }
  }

  // Add Gospel/Epistle book-author context gracefully when writer is implied or text has zero hits
  if (matchedEvents.length === 0) {
    matchedEvents = events.filter((ev) => ev.bookId === bookId && ev.chapter === chapter);
  }
  if (matchedEvents.length === 0) {
    matchedEvents = events
      .filter((ev) => ev.bookId === bookId || ev.era === intro.era)
      .slice(0, 8);
  }

  const primaryEra =
    BIBLICAL_ERAS.find((e) => e.id === (matchedEvents[0]?.era || intro.era)) || BIBLICAL_ERAS[0];

  return {
    places: matchedPlaces,
    people: matchedPeople,
    events: matchedEvents.slice(0, 12),
    era: primaryEra,
    writer: chEntry?.writer || intro.author,
    exactMatched: Boolean(verseSet),
  };
}

export interface ChapterArcEdge {
  from: number; // 0..1188 chapter index
  to: number; // 0..1188 chapter index
  count: number;
  maxVotes: number;
}

export interface BookArcRange {
  id: number;
  name: string;
  startIdx: number;
  endIdx: number; // exclusive
  chapters: number;
}

export interface ChapterArcDataset {
  totalChapters: number;
  bookRanges: BookArcRange[];
  chapterIndexByKey: Record<string, number>;
  edges: ChapterArcEdge[];
  totalVerseRefs: number;
  needsDownload: boolean;
  isBookOnlyOnline?: boolean;
}

let arcDatasetCache: {
  totalChapters: number;
  bookRanges: BookArcRange[];
  chapterIndexByKey: Record<string, number>;
  edges: ChapterArcEdge[];
  totalVerseRefs: number;
} | null = null;

function buildBookRanges() {
  const bookRanges: BookArcRange[] = [];
  const bookStartIdx: Record<number, number> = {};
  const chapterIndexByKey: Record<string, number> = {};
  let cursor = 0;
  for (const b of BIBLE_BOOKS) {
    const startIdx = cursor;
    bookStartIdx[b.id] = startIdx;
    for (let ch = 1; ch <= b.chapters; ch++) {
      chapterIndexByKey[`${b.id}:${ch}`] = cursor;
      cursor++;
    }
    bookRanges.push({
      id: b.id,
      name: b.name,
      startIdx,
      endIdx: cursor,
      chapters: b.chapters,
    });
  }
  return { totalChapters: cursor, bookRanges, bookStartIdx, chapterIndexByKey };
}

/**
 * Aggregates cross-references into chapter-to-chapter arc edges for the interactive
 * Connection Map. Uses the offline 340k index when installed, or falls back seamlessly
 * to the lightweight online book TSK file for `focusBookId`!
 */
export async function buildChapterArcData(focusBookId?: number): Promise<ChapterArcDataset> {
  if (arcDatasetCache) {
    return { ...arcDatasetCache, needsDownload: false };
  }
  if (!crossRefCache) {
    const stored = await idbGet<Record<string, string[]>>('crossrefs');
    if (stored) {
      crossRefCache = stored;
    }
  }

  const { totalChapters, bookRanges, bookStartIdx, chapterIndexByKey } = buildBookRanges();

  if (!crossRefCache) {
    if (focusBookId) {
      try {
        const bookMap = await fetchOnlineBookXrefs(focusBookId);
        if (bookMap) {
          const edgeMap = new Map<number, { count: number; maxVotes: number }>();
          let totalVerseRefs = 0;
          const start = bookStartIdx[focusBookId] ?? 0;
          for (const [chV, targets] of Object.entries(bookMap)) {
            const ch = Number(chV.split('.')[0]);
            if (!ch) continue;
            const fromIdx = start + ch - 1;
            for (let i = 0; i < targets.length; i++) {
              const p = targets[i].split('.');
              const tBookId = ONLINE_CODE_TO_BOOK_ID[p[0]?.toLowerCase() || ''];
              const tCh = Number(p[1]);
              if (!tBookId || !tCh) continue;
              const toIdx = (bookStartIdx[tBookId] ?? -1) + tCh - 1;
              if (toIdx < 0 || toIdx >= totalChapters || toIdx === fromIdx) continue;
              totalVerseRefs++;
              const a = fromIdx < toIdx ? fromIdx : toIdx;
              const b = fromIdx < toIdx ? toIdx : fromIdx;
              const packed = a * 2048 + b;
              const prev = edgeMap.get(packed);
              if (prev) prev.count += 1;
              else edgeMap.set(packed, { count: 1, maxVotes: 1 });
            }
          }
          const edges: ChapterArcEdge[] = [];
          for (const [packed, stat] of edgeMap.entries()) {
            const from = Math.floor(packed / 2048);
            const to = packed - from * 2048;
            edges.push({ from, to, count: stat.count, maxVotes: stat.maxVotes });
          }
          edges.sort((a, b) => a.count - b.count);
          return {
            totalChapters,
            bookRanges,
            chapterIndexByKey,
            edges,
            totalVerseRefs,
            needsDownload: false,
            isBookOnlyOnline: true,
          };
        }
      } catch {
        // fall through
      }
    }
    return {
      totalChapters,
      bookRanges,
      chapterIndexByKey,
      edges: [],
      totalVerseRefs: 0,
      needsDownload: true,
    };
  }

  const edgeMap = new Map<number, { count: number; maxVotes: number }>();
  let totalVerseRefs = 0;

  const parseChapIdx = (osis: string): number => {
    const dot1 = osis.indexOf('.');
    if (dot1 < 0) return -1;
    const dot2 = osis.indexOf('.', dot1 + 1);
    const bookCode = osis.slice(0, dot1);
    const chStr = dot2 >= 0 ? osis.slice(dot1 + 1, dot2) : osis.slice(dot1 + 1);
    const bookId = OSIS_TO_BOOK_ID[bookCode];
    const ch = Number(chStr);
    if (!bookId || !ch) return -1;
    const start = bookStartIdx[bookId];
    if (start === undefined) return -1;
    return start + ch - 1;
  };

  for (const [fromKey, targets] of Object.entries(crossRefCache)) {
    const fromIdx = parseChapIdx(fromKey);
    if (fromIdx < 0 || fromIdx >= totalChapters) continue;
    for (let i = 0; i < targets.length; i++) {
      const entry = targets[i];
      const pipe = entry.indexOf('|');
      const toRaw = pipe >= 0 ? entry.slice(0, pipe) : entry;
      const votes = pipe >= 0 ? Number(entry.slice(pipe + 1)) || 0 : 0;
      const dash = toRaw.indexOf('-');
      const toStart = dash >= 0 ? toRaw.slice(0, dash) : toRaw;
      const toIdx = parseChapIdx(toStart);
      if (toIdx < 0 || toIdx >= totalChapters || toIdx === fromIdx) continue;
      totalVerseRefs++;
      const a = fromIdx < toIdx ? fromIdx : toIdx;
      const b = fromIdx < toIdx ? toIdx : fromIdx;
      const packed = a * 2048 + b;
      const prev = edgeMap.get(packed);
      if (prev) {
        prev.count += 1;
        if (votes > prev.maxVotes) prev.maxVotes = votes;
      } else {
        edgeMap.set(packed, { count: 1, maxVotes: votes });
      }
    }
  }

  const edges: ChapterArcEdge[] = [];
  for (const [packed, stat] of edgeMap.entries()) {
    const from = Math.floor(packed / 2048);
    const to = packed - from * 2048;
    edges.push({ from, to, count: stat.count, maxVotes: stat.maxVotes });
  }
  edges.sort((a, b) => a.count - b.count);

  arcDatasetCache = {
    totalChapters,
    bookRanges,
    chapterIndexByKey,
    edges,
    totalVerseRefs,
  };
  return { ...arcDatasetCache, needsDownload: false };
}

export interface BookVerseConnection {
  id: string;
  fromRef: string;
  fromDisplay: string;
  fromBookId: number;
  fromChapter: number;
  fromVerse: number;
  toRef: string;
  toDisplay: string;
  toBookId?: number;
  toChapter?: number;
  toVerse?: number;
  toEndVerse?: number;
  votes: number;
}

const bookVerseConnCache = new Map<string, BookVerseConnection[]>();

/**
 * Returns exact verse-to-verse cross-references originating in `bookId`
 * (optionally filtered to a target `targetBookId`), sorted by relevance.
 * Works offline (if 340k pack downloaded) or online via per-book JSON!
 */
export async function lookupBookVerseConnections(
  bookId: number,
  targetBookId?: number | null,
  limit = 60
): Promise<BookVerseConnection[]> {
  if (!crossRefCache) {
    const stored = await idbGet<Record<string, string[]>>('crossrefs');
    if (stored) {
      crossRefCache = stored;
    }
  }

  const cacheKey = `${bookId}:${targetBookId ?? 'all'}:${limit}:${crossRefCache ? 'off' : 'on'}`;
  const cached = bookVerseConnCache.get(cacheKey);
  if (cached) return cached;

  if (!crossRefCache) {
    try {
      const bookMap = await fetchOnlineBookXrefs(bookId);
      if (!bookMap) return [];
      const bookName = BOOK_NAME_BY_ID[bookId] || 'Book';
      const results: BookVerseConnection[] = [];
      for (const [chV, targets] of Object.entries(bookMap)) {
        const [chStr, vStr] = chV.split('.');
        const ch = Number(chStr);
        const v = Number(vStr);
        if (!ch || !v) continue;
        for (let i = 0; i < targets.length; i++) {
          const parsed = formatOnlineTskRef(targets[i]);
          if (targetBookId && parsed.bookId !== targetBookId) continue;
          results.push({
            id: `${bookId}.${ch}.${v}->${targets[i]}`,
            fromRef: `${bookId}.${ch}.${v}`,
            fromDisplay: `${bookName} ${ch}:${v}`,
            fromBookId: bookId,
            fromChapter: ch,
            fromVerse: v,
            toRef: parsed.toRef,
            toDisplay: parsed.displayRef,
            toBookId: parsed.bookId,
            toChapter: parsed.chapter,
            toVerse: parsed.verse,
            toEndVerse: parsed.endVerse,
            votes: Math.max(1, targets.length - i),
          });
          if (results.length >= limit * 2) break;
        }
        if (results.length >= limit * 2) break;
      }
      const sliced = results.slice(0, limit);
      bookVerseConnCache.set(cacheKey, sliced);
      return sliced;
    } catch {
      return [];
    }
  }

  const osis = BOOK_ID_TO_OSIS[bookId];
  if (!osis) return [];
  const prefix = `${osis}.`;
  const results: BookVerseConnection[] = [];
  for (const [fromKey, targets] of Object.entries(crossRefCache)) {
    if (!fromKey.startsWith(prefix)) continue;
    const fromParsed = formatOsisRef(fromKey);
    if (!fromParsed.bookId || !fromParsed.chapter || !fromParsed.verse) continue;
    for (let i = 0; i < targets.length; i++) {
      const entry = targets[i];
      const pipe = entry.indexOf('|');
      const toRaw = pipe >= 0 ? entry.slice(0, pipe) : entry;
      const votes = pipe >= 0 ? Number(entry.slice(pipe + 1)) || 0 : 0;
      const toParsed = formatOsisRef(toRaw);
      if (targetBookId && toParsed.bookId !== targetBookId) continue;
      results.push({
        id: `${fromKey}->${toRaw}`,
        fromRef: fromKey,
        fromDisplay: fromParsed.displayRef,
        fromBookId: fromParsed.bookId,
        fromChapter: fromParsed.chapter,
        fromVerse: fromParsed.verse,
        toRef: toRaw,
        toDisplay: toParsed.displayRef,
        toBookId: toParsed.bookId,
        toChapter: toParsed.chapter,
        toVerse: toParsed.verse,
        toEndVerse: toParsed.endVerse,
        votes,
      });
    }
  }
  results.sort((a, b) => b.votes - a.votes);
  const sliced = results.slice(0, limit);
  bookVerseConnCache.set(cacheKey, sliced);
  return sliced;
}
