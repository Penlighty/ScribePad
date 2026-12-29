/**
 * Offline Biblical Speech Lexicon, N-Best Reranker & Phonetic Repair Engine
 *
 * Designed for ScribePad with zero APK bloat:
 * - Curated Bible book, person, place, and theological proper-noun vocabulary
 * - ASR confusion / homophone repair for accented & Christian sermon dictation
 * - Context-guarded fuzzy phonetic matching against active note & chapter hints
 * - N-best hypothesis reranker for Android SpeechRecognizer & Web Speech API
 * - Compact Whisper Base & Android EXTRA_BIASING_STRINGS vocabulary builders
 */

import { BIBLE_BOOKS } from '@/services/bible';

export interface BibleLexiconEntry {
  canonical: string;
  /** Words that can appear in normal English lowercase prose ('mark', 'job', 'acts', 'grace', 'ruth', etc.) */
  proseAmbiguous?: boolean;
  /** Weight for Android biasing & Whisper domain prompts */
  priority?: number;
}

// High-value Bible books that speech recognizers most frequently mishear
export const PRIORITY_BIAS_BOOKS: string[] = [
  'Genesis', 'Exodus', 'Leviticus', 'Numbers', 'Deuteronomy', 'Joshua', 'Judges',
  'Samuel', 'Chronicles', 'Nehemiah', 'Esther', 'Psalms', 'Proverbs', 'Ecclesiastes',
  'Song of Solomon', 'Isaiah', 'Jeremiah', 'Lamentations', 'Ezekiel', 'Daniel',
  'Hosea', 'Joel', 'Amos', 'Obadiah', 'Jonah', 'Micah', 'Nahum', 'Habakkuk',
  'Zephaniah', 'Haggai', 'Zechariah', 'Malachi', 'Matthew', 'Romans',
  'Corinthians', 'Galatians', 'Ephesians', 'Philippians', 'Colossians',
  'Thessalonians', 'Timothy', 'Titus', 'Philemon', 'Hebrews', 'Revelation',
];

// Unambiguous Biblical People, Places, Tribes & Terms (safe to capitalize everywhere)
export const UNAMBIGUOUS_BIBLE_PROPER_NOUNS: string[] = [
  // Old Testament People
  'Abraham', 'Abram', 'Absalom', 'Ahab', 'Ahaz', 'Ahasuerus', 'Abimelech',
  'Balaam', 'Balak', 'Barak', 'Bathsheba', 'Belshazzar', 'Benjamin', 'Boaz',
  'Caleb', 'Cyrus', 'Darius', 'David', 'Deborah', 'Delilah',
  'Eli', 'Elijah', 'Eliphaz', 'Elisha', 'Enoch', 'Ephraim', 'Esau', 'Esther', 'Ezekiel', 'Ezra',
  'Gabriel', 'Gehazi', 'Gideon', 'Goliath', 'Gomer',
  'Habakkuk', 'Hagar', 'Haggai', 'Haman', 'Hannah', 'Hezekiah', 'Hosea',
  'Isaac', 'Isaiah', 'Ishmael', 'Israel', 'Issachar',
  'Jacob', 'Jael', 'Japheth', 'Jehoshaphat', 'Jephthah', 'Jeremiah', 'Jeroboam', 'Jethro',
  'Jezebel', 'Joab', 'Jonah', 'Jonathan', 'Joseph', 'Joshua', 'Josiah', 'Judah',
  'Leah', 'Lot', 'Malachi', 'Manasseh', 'Melchizedek', 'Mephibosheth', 'Meshach', 'Methuselah',
  'Micah', 'Michal', 'Miriam', 'Mordecai', 'Moses',
  'Naaman', 'Nahum', 'Naomi', 'Naphtali', 'Nathan', 'Nebuchadnezzar', 'Nehemiah', 'Nimrod', 'Noah',
  'Obadiah', 'Pharaoh', 'Potiphar',
  'Rachel', 'Rahab', 'Rebekah', 'Rehoboam', 'Reuben',
  'Samson', 'Samuel', 'Sarah', 'Sarai', 'Saul', 'Sennacherib', 'Shadrach', 'Solomon',
  'Uzziah', 'Zechariah', 'Zephaniah', 'Zerubbabel', 'Zipporah', 'Zophar', 'Abednego',
  // New Testament People & Groups
  'Agrippa', 'Ananias', 'Apollos', 'Apostles', 'Aquila',
  'Barabbas', 'Barnabas', 'Bartholomew', 'Bartimaeus', 'Bereans',
  'Caiaphas', 'Christ', 'Colossians', 'Corinthians', 'Cornelius',
  'Elizabeth', 'Emmanuel', 'Epaphras', 'Epaphroditus', 'Ephesians',
  'Felix', 'Festus', 'Galatians', 'Gamaliel', 'Gentiles',
  'Hebrews', 'Herod', 'Immanuel', 'Iscariot', 'Israelites',
  'Jairus', 'Jesus', 'John the Baptist', 'Joseph of Arimathea', 'Judas',
  'Lazarus', 'Levites', 'Luke', 'Lydia',
  'Magdalene', 'Martha', 'Matthew', 'Matthias', 'Messiah',
  'Nathanael', 'Nazarites', 'Nicodemus',
  'Onesimus', 'Paul', 'Peter', 'Pharisees', 'Philemon', 'Philippians', 'Pilate', 'Pontius Pilate', 'Priscilla',
  'Romans', 'Sadducees', 'Samaritan', 'Samaritans', 'Sanhedrin', 'Sapphira', 'Scribes', 'Silas',
  'Simon Peter', 'Stephen', 'Thaddaeus', 'Theophilus', 'Thessalonians', 'Timothy', 'Titus', 'Tychicus',
  'Zacchaeus', 'Zebedee', 'Zealots',
  // Biblical Places, Mountains, Waters & Empires
  'Antioch', 'Ararat', 'Armageddon', 'Assyria', 'Athens',
  'Babylon', 'Beersheba', 'Berea', 'Bethany', 'Bethel', 'Bethesda', 'Bethlehem', 'Bethsaida',
  'Caesarea', 'Calvary', 'Cana', 'Canaan', 'Capernaum', 'Chaldea', 'Colossae', 'Corinth', 'Crete', 'Cyprus',
  'Damascus', 'Dead Sea', 'Decapolis', 'Edom', 'Egypt', 'Emmaus', 'Ephesus',
  'Galilee', 'Garden of Eden', 'Garden of Gethsemane', 'Gath', 'Gaza', 'Gehenna', 'Gethsemane',
  'Golgotha', 'Gomorrah', 'Goshen',
  'Haran', 'Hebron', 'Hermon', 'Horeb',
  'Iconium', 'Jericho', 'Jerusalem', 'Jordan River', 'Judea',
  'Kadesh', 'Laodicea', 'Lystra',
  'Macedonia', 'Malta', 'Megiddo', 'Mesopotamia', 'Midian', 'Moab',
  'Mount Carmel', 'Mount Hermon', 'Mount Moriah', 'Mount of Olives', 'Mount Sinai', 'Mount Tabor', 'Mount Zion',
  'Nazareth', 'Nile', 'Nineveh',
  'Olivet', 'Patmos', 'Pergamum', 'Persia', 'Philippi', 'Philistia', 'Philadelphia',
  'Red Sea', 'Rome', 'Samaria', 'Sardis', 'Sea of Galilee', 'Shechem', 'Shiloh', 'Sidon', 'Sinai',
  'Sodom', 'Syria', 'Tarsus', 'Thessalonica', 'Thyatira', 'Troas', 'Tyre',
  'Zion',
  // Titles, Feasts, Objects & Theological Terms
  'Adonai', 'Alpha and Omega', 'Amen', 'Ark of the Covenant', 'Beatitudes',
  'Calvary', 'El Shaddai', 'Elohim', 'Decalogue', 'Epiphany',
  'God', 'Gospel', 'Great Commission', 'Hallelujah', 'Holy Ghost', 'Holy Spirit', 'Hosanna',
  'Jehovah', 'King of Kings', 'Lamb of God', 'Lion of Judah', 'Lord of Hosts',
  'Maranatha', 'Mercy Seat', 'New Covenant', 'New Testament', 'Old Testament', 'Olivet Discourse',
  'Passover', 'Pentateuch', 'Pentecost', 'Prince of Peace', 'Promised Land',
  'Sabbath', 'Scripture', 'Scriptures', 'Selah', 'Septuagint', 'Sermon on the Mount',
  'Sheol', 'Tabernacle', 'Ten Commandments', 'Torah', 'Trinity', 'Yahweh', 'Bible',
];

// Proper nouns that are ALSO common English lowercase words — do NOT blindly capitalize in arbitrary prose
export const PROSE_AMBIGUOUS_BIBLE_NAMES = new Set<string>([
  'acts', 'alpha', 'amen', 'andrew', 'anna', 'asher', 'bible', 'dan', 'eden',
  'eve', 'faith', 'gideon', 'grace', 'ham', 'hope', 'james', 'job', 'john',
  'joshua', 'joy', 'judge', 'judges', 'king', 'kings', 'levi', 'lord', 'luke',
  'mark', 'mary', 'mercy', 'numbers', 'omega', 'peter', 'philip', 'proverbs',
  'psalm', 'psalms', 'revelation', 'ruth', 'seth', 'shem', 'song', 'thomas',
  'victor', 'zion',
]);

// High-frequency English words excluded from fuzzy phonetic rewriting so ordinary prose is never corrupted
const COMMON_ENGLISH_GUARD = new Set<string>([
  'about', 'above', 'according', 'account', 'across', 'action', 'actually', 'after', 'again',
  'against', 'already', 'although', 'always', 'amazing', 'among', 'another', 'answer',
  'anyone', 'anything', 'anyway', 'around', 'asked', 'asking', 'authority', 'away',
  'because', 'become', 'becomes', 'becoming', 'before', 'began', 'begin', 'beginning',
  'behind', 'believe', 'believed', 'believers', 'believing', 'belongs', 'below', 'beside',
  'better', 'between', 'beyond', 'blessed', 'blessing', 'blessings', 'broken', 'brother',
  'brothers', 'brought', 'building', 'calling', 'called', 'cannot', 'careful', 'carried',
  'carry', 'casting', 'causes', 'certain', 'chance', 'change', 'changed', 'chapter',
  'chapters', 'character', 'children', 'choice', 'choose', 'chosen', 'church', 'churches',
  'clearly', 'closing', 'clouds', 'coming', 'command', 'commanded', 'commandment',
  'commandments', 'comfort', 'common', 'community', 'compare', 'complete', 'completely',
  'concern', 'concerning', 'condition', 'confess', 'confidence', 'confirm', 'consider',
  'constant', 'continue', 'continued', 'control', 'courage', 'course', 'covenant',
  'create', 'created', 'creation', 'cross', 'crown', 'crying', 'current',
  'daily', 'danger', 'darkness', 'daughter', 'daughters', 'deadly', 'dealing', 'death',
  'decide', 'decided', 'declare', 'declared', 'deeply', 'deliver', 'delivered', 'deliverance',
  'depend', 'described', 'desire', 'desired', 'destroy', 'destroyed', 'detail', 'details',
  'determine', 'develop', 'devotion', 'different', 'difficult', 'direction', 'directly',
  'disciple', 'disciples', 'discipline', 'discover', 'discuss', 'distance', 'divide',
  'divided', 'doing', 'doubt', 'downward', 'dream', 'dreams', 'driven', 'during',
  'earth', 'earthly', 'easily', 'eating', 'effect', 'effort', 'either', 'elder', 'elders',
  'embrace', 'empty', 'enable', 'encourage', 'encouraged', 'encouragement', 'ending',
  'endure', 'enemies', 'enemy', 'engage', 'enjoy', 'enough', 'enter', 'entered', 'entire',
  'equal', 'escape', 'especially', 'establish', 'established', 'eternal', 'eternity',
  'evening', 'every', 'everybody', 'everyday', 'everyone', 'everything', 'everywhere',
  'evidence', 'evil', 'exact', 'exactly', 'examine', 'example', 'examples', 'exceeding',
  'except', 'exchange', 'excuse', 'expect', 'expected', 'experience', 'explain', 'explained',
  'express', 'extend', 'extreme',
  'facing', 'failing', 'failure', 'faithful', 'faithfully', 'faithfulness', 'falling',
  'family', 'father', 'fathers', 'fearful', 'feeling', 'feelings', 'fellow', 'fellowship',
  'fifteen', 'fifty', 'fight', 'fighting', 'filled', 'final', 'finally', 'finding',
  'finish', 'finished', 'first', 'firstly', 'flames', 'flesh', 'follow', 'followed',
  'following', 'foolish', 'forgive', 'forgiven', 'forgiveness', 'forgot', 'forgotten',
  'former', 'forsake', 'forty', 'forward', 'found', 'foundation', 'fourth', 'freedom',
  'friend', 'friends', 'fruit', 'fruitful', 'fulfill', 'fulfilled', 'fully', 'further',
  'future',
  'garment', 'gather', 'gathered', 'general', 'generation', 'generations', 'gentle',
  'giving', 'glorious', 'glory', 'going', 'goodness', 'gospel', 'govern', 'government',
  'grace', 'gracious', 'grant', 'granted', 'great', 'greater', 'greatest', 'greatly',
  'ground', 'group', 'growing', 'growth', 'guard', 'guidance', 'guide', 'guilty',
  'habits', 'hands', 'happen', 'happened', 'happening', 'happens', 'happy', 'harvest',
  'having', 'healing', 'health', 'hearing', 'heart', 'hearts', 'heaven', 'heavenly',
  'heavens', 'heavy', 'helpful', 'helping', 'herself', 'hidden', 'higher', 'highest',
  'himself', 'history', 'holding', 'holiness', 'hollow', 'honest', 'honestly', 'honor',
  'honored', 'hoping', 'house', 'household', 'however', 'human', 'humble', 'humility',
  'hundred', 'hunger', 'hungry', 'husband',
  'identity', 'ignore', 'image', 'imagine', 'immediate', 'immediately', 'important',
  'impossible', 'improve', 'include', 'including', 'increase', 'indeed', 'indicate',
  'individual', 'influence', 'inherit', 'inheritance', 'inside', 'insight', 'inspire',
  'inspired', 'instead', 'instruct', 'instruction', 'integrity', 'intend', 'interest',
  'internal', 'interpret', 'inside', 'into', 'invite', 'invited', 'involve', 'itself',
  'journey', 'joyful', 'judge', 'judgment', 'justice', 'justify', 'justified', 'keeping',
  'kingdom', 'kingdoms', 'knowing', 'knowledge', 'known',
  'labor', 'language', 'larger', 'lasting', 'later', 'laugh', 'leader', 'leaders',
  'leading', 'learn', 'learned', 'learning', 'least', 'leave', 'leaving', 'lesson',
  'lessons', 'letter', 'letters', 'level', 'liberty', 'light', 'likeness', 'likely',
  'limit', 'listen', 'listening', 'little', 'living', 'longer', 'looking', 'lovely',
  'loving', 'loyal',
  'mainly', 'maker', 'making', 'manner', 'many', 'marriage', 'master', 'matter', 'matters',
  'mature', 'maturity', 'meaning', 'means', 'measure', 'meeting', 'member', 'members',
  'memory', 'mention', 'mentioned', 'merciful', 'mercy', 'message', 'messenger', 'middle',
  'might', 'mighty', 'ministry', 'minister', 'miracle', 'miracles', 'mission', 'mistake',
  'moment', 'moments', 'money', 'month', 'months', 'morning', 'mortal', 'mother',
  'mountain', 'mountains', 'mouth', 'moved', 'moving', 'much', 'multitude', 'music',
  'mystery',
  'nation', 'nations', 'natural', 'nature', 'nearly', 'necessary', 'needed', 'needle',
  'neighbor', 'neighbors', 'neither', 'never', 'nevertheless', 'night', 'nineteen',
  'ninety', 'nobody', 'normal', 'nothing', 'notice', 'noticed', 'number', 'numbers',
  'obedience', 'obedient', 'obey', 'object', 'observe', 'obtain', 'obvious', 'obviously',
  'occur', 'offend', 'offer', 'offered', 'offering', 'office', 'often', 'ointment',
  'older', 'olive', 'once', 'opening', 'openly', 'opinion', 'opportunity', 'oppose',
  'opposite', 'order', 'ordinary', 'organize', 'origin', 'other', 'others', 'otherwise',
  'ourselves', 'outcome', 'outside', 'overcome', 'overflow', 'oversight',
  'painful', 'parable', 'parables', 'pardon', 'parent', 'parents', 'particular', 'partner',
  'parts', 'passage', 'passages', 'passion', 'pastor', 'pastors', 'patience', 'patient',
  'pattern', 'peace', 'peaceful', 'people', 'peoples', 'perfect', 'perfection', 'perform',
  'perhaps', 'period', 'perish', 'permit', 'person', 'personal', 'personally', 'persuade',
  'physical', 'picture', 'piece', 'pillars', 'place', 'places', 'plain', 'plan', 'plans',
  'plant', 'planted', 'please', 'pleased', 'pleasure', 'plenty', 'point', 'points',
  'poor', 'position', 'possess', 'possible', 'possibly', 'power', 'powerful', 'practice',
  'praise', 'praising', 'pray', 'prayed', 'prayer', 'prayers', 'praying', 'preach',
  'preached', 'preacher', 'preaching', 'precious', 'prepare', 'prepared', 'presence',
  'present', 'preserve', 'press', 'pretty', 'prevail', 'prevent', 'previous', 'price',
  'pride', 'priest', 'priests', 'primary', 'prince', 'principle', 'principles', 'prison',
  'private', 'probably', 'problem', 'problems', 'proceed', 'process', 'produce', 'profess',
  'profit', 'program', 'progress', 'promise', 'promised', 'promises', 'proper', 'properly',
  'prophecy', 'prophesy', 'prophet', 'prophetic', 'prophets', 'protect', 'protection',
  'proud', 'prove', 'proved', 'provide', 'provided', 'providence', 'provides', 'public',
  'publicly', 'punish', 'pure', 'purity', 'purpose', 'purposes', 'pursue', 'putting',
  'qualities', 'quality', 'question', 'questions', 'quick', 'quickly', 'quiet', 'quietly',
  'quote', 'quoted',
  'raising', 'rather', 'reach', 'reached', 'reaching', 'reading', 'ready', 'really',
  'reason', 'reasons', 'rebuild', 'rebuke', 'receive', 'received', 'receiving', 'recent',
  'recently', 'reckon', 'recognize', 'record', 'recover', 'redeem', 'redeemed',
  'redemption', 'reflect', 'refuge', 'refuse', 'regard', 'region', 'regular', 'reign',
  'reject', 'rejected', 'rejoice', 'relate', 'related', 'relation', 'relationship',
  'release', 'released', 'relief', 'religion', 'religious', 'remain', 'remained', 'remains',
  'remember', 'remnant', 'remove', 'removed', 'renew', 'renewed', 'repair', 'repeat',
  'repent', 'repentance', 'replace', 'replied', 'reply', 'report', 'represent', 'request',
  'require', 'rescue', 'rescued', 'respect', 'respond', 'response', 'rest', 'restore',
  'restored', 'restrain', 'result', 'results', 'return', 'returned', 'reveal', 'revealed',
  'revenge', 'reverence', 'review', 'revival', 'reward', 'rewards', 'riches', 'right',
  'righteous', 'righteousness', 'river', 'rivers', 'royal', 'ruler', 'rulers', 'ruling',
  'running',
  'sacred', 'sacrifice', 'sacrifices', 'sadness', 'safety', 'saints', 'salvation',
  'same', 'sanctified', 'sanctify', 'sanctuary', 'satisfied', 'satisfy', 'saving',
  'savior', 'saying', 'scattered', 'school', 'science', 'scriptural', 'scripture',
  'scriptures', 'search', 'searched', 'searching', 'season', 'seasons', 'second',
  'secondly', 'secret', 'secrets', 'section', 'secure', 'seeing', 'seeking', 'seemed',
  'seems', 'select', 'selfish', 'selling', 'sending', 'sense', 'separate', 'sermon',
  'sermons', 'servant', 'servants', 'serve', 'served', 'service', 'serving', 'setting',
  'settle', 'settled', 'seven', 'seventeen', 'seventh', 'seventy', 'several', 'shadow',
  'shake', 'shaken', 'shall', 'shame', 'shape', 'share', 'shared', 'sharing', 'sheep',
  'shelter', 'shepherd', 'shield', 'shine', 'shining', 'short', 'shortly', 'should',
  'shoulder', 'shout', 'showed', 'showing', 'shown', 'sickness', 'sight', 'signal',
  'signs', 'silence', 'silent', 'silver', 'similar', 'simple', 'simply', 'since',
  'sincere', 'single', 'sinful', 'sinner', 'sinners', 'sister', 'sisters', 'sitting',
  'situation', 'sixteen', 'sixth', 'sixty', 'slavery', 'sleep', 'small', 'smoke',
  'social', 'soldier', 'soldiers', 'solid', 'someone', 'something', 'sometimes', 'songs',
  'sorrow', 'sorry', 'sound', 'sounds', 'source', 'south', 'southern', 'sovereign',
  'speak', 'speaker', 'speaking', 'special', 'specific', 'specifically', 'speech',
  'spend', 'spent', 'spirit', 'spirits', 'spiritual', 'spoken', 'spread', 'spring',
  'staff', 'stand', 'standard', 'standing', 'start', 'started', 'starting', 'state',
  'stated', 'statement', 'station', 'status', 'staying', 'steadfast', 'steady', 'steps',
  'steward', 'stewardship', 'still', 'stone', 'stones', 'stood', 'stories', 'storm',
  'story', 'straight', 'strange', 'stranger', 'strangers', 'stream', 'street', 'strength',
  'strengthen', 'stretch', 'strict', 'strike', 'strive', 'strong', 'stronger', 'stronghold',
  'struggle', 'student', 'studied', 'studies', 'study', 'studying', 'stumble', 'subject',
  'submit', 'success', 'suffer', 'suffered', 'suffering', 'sufficient', 'suggest',
  'summary', 'summer', 'sunday', 'supply', 'support', 'suppose', 'supreme', 'surely',
  'surface', 'surprise', 'surround', 'surrender', 'survive', 'sustain', 'sweet', 'sword',
  'symbol', 'system',
  'table', 'tables', 'taking', 'talent', 'talents', 'talked', 'talking', 'target',
  'taught', 'teach', 'teacher', 'teachers', 'teaching', 'teachings', 'tears', 'telling',
  'temple', 'temples', 'tempt', 'temptation', 'tender', 'terms', 'terrible', 'testament',
  'testify', 'testimony', 'testing', 'thank', 'thankful', 'thanks', 'their', 'theirs',
  'themselves', 'thence', 'theology', 'there', 'therefore', 'these', 'thing', 'things',
  'think', 'thinking', 'third', 'thirdly', 'thirst', 'thirsty', 'thirteen', 'thirty',
  'those', 'though', 'thought', 'thoughts', 'thousand', 'thousands', 'three', 'throne',
  'through', 'throughout', 'thrown', 'times', 'today', 'together', 'tomorrow', 'tongue',
  'tongues', 'tonight', 'topic', 'total', 'totally', 'touch', 'touched', 'toward',
  'towards', 'tower', 'track', 'trade', 'tradition', 'train', 'training', 'transfer',
  'transform', 'transformed', 'translate', 'translation', 'travel', 'treasure', 'treat',
  'trial', 'trials', 'tribe', 'tribes', 'tribute', 'trouble', 'troubles', 'truly',
  'trumpet', 'trust', 'trusted', 'trusting', 'truth', 'truths', 'trying', 'turned',
  'turning', 'twelve', 'twenty', 'twice',
  'unable', 'unbelief', 'uncertain', 'under', 'understand', 'understanding', 'understood',
  'unfair', 'union', 'unique', 'united', 'unity', 'universal', 'unless', 'unlike',
  'until', 'unworthy', 'upper', 'upright', 'upward', 'urgent', 'useful', 'usually',
  'valley', 'value', 'values', 'vanity', 'various', 'verse', 'verses', 'vessel',
  'vessels', 'victory', 'view', 'views', 'village', 'vineyard', 'violence', 'virgin',
  'virtue', 'visible', 'vision', 'visions', 'visit', 'visited', 'voice', 'voices',
  'volume',
  'waiting', 'walked', 'walking', 'walls', 'wanted', 'wants', 'warning', 'watch',
  'watched', 'watching', 'water', 'waters', 'weakness', 'wealth', 'weapon', 'weapons',
  'wearing', 'weary', 'weather', 'wedding', 'weeks', 'weeping', 'weight', 'welcome',
  'welfare', 'western', 'whatever', 'whence', 'whenever', 'where', 'whereas', 'whereby',
  'wherein', 'whether', 'which', 'while', 'whisper', 'white', 'whoever', 'whole',
  'wholly', 'whom', 'whose', 'wicked', 'wickedness', 'widow', 'widows', 'wilderness',
  'willing', 'wisdom', 'wishes', 'within', 'without', 'witness', 'witnesses', 'woman',
  'women', 'wonder', 'wonderful', 'wonders', 'words', 'worked', 'worker', 'workers',
  'working', 'works', 'world', 'worldly', 'worship', 'worshiped', 'worth', 'worthy',
  'would', 'wound', 'wounded', 'wrath', 'write', 'writer', 'writing', 'written',
  'wrong',
  'years', 'yesterday', 'yield', 'young', 'younger', 'yourself', 'yourselves', 'youth',
]);

/**
 * Deterministic multi-word and single-word phonetic ASR confusion replacements.
 * Carefully ordered longest-first with strict boundary checks to prevent false positives.
 */
type ConfusionRule = [RegExp, string | ((match: string, ...args: any[]) => string)];

const PHONETIC_CONFUSION_RULES: ConfusionRule[] = [
  // Multi-word split errors commonly produced by Whisper, Moonshine, Google & Web Speech
  [/\b(?:have\s+a\s+cook|habba\s+cook|haba\s+cook|habakk?uk)\b/gi, 'Habakkuk'],
  [/\bmel\s+kiss\s+(?:a|the)?\s*deck\b/gi, 'Melchizedek'],
  [/\bme\s+fee\s+bow\s+she(?:th|t)\b/gi, 'Mephibosheth'],
  [/\b(?:never\s+can\s+desert|nebuchad\s+nezz?ar)\b/gi, 'Nebuchadnezzar'],
  [/\b(?:guess\s+so\s+many|get\s+some\s+money|geth?\s+semane)\b/gi, 'Gethsemane'],
  [/\b(?:nick\s+o\s+demus|nico\s+demus|nick\s+odemas)\b/gi, 'Nicodemus'],
  [/\b(?:fair\s+is\s+ease|far\s+is\s+ease)\b/gi, 'Pharisees'],
  [/\b(?:sad\s+you\s+see(?:s)?|sad\s+juices)\b/gi, 'Sadducees'],
  [/\bsan\s+hedri[nm]\b/gi, 'Sanhedrin'],
  [/\ba\s+bed\s+(?:we\s+go|nego)\b/gi, 'Abednego'],
  [/\bjohn\s+the\s+baptist\b/gi, 'John the Baptist'],
  [/\bpontius\s+pilate\b/gi, 'Pontius Pilate'],
  [/\bjoseph\s+of\s+arimathea\b/gi, 'Joseph of Arimathea'],
  [/\bmary\s+magdalen(?:e)?\b/gi, 'Mary Magdalene'],
  [/\bsimon\s+peter\b/gi, 'Simon Peter'],
  [/\bmount\s+of\s+olives\b/gi, 'Mount of Olives'],
  [/\bmount\s+olivet\b/gi, 'Mount Olivet'],
  [/\bmount\s+(?:sinai|zion|carmel|hermon|moriah|tabor|horeb|nebo|seir)\b/gi, (m: string) => {
    const p = m.split(/\s+/);
    return `Mount ${p[1].charAt(0).toUpperCase()}${p[1].slice(1).toLowerCase()}`;
  }],
  [/\bgarden\s+of\s+(?:eden|gethsemane)\b/gi, (m: string) => {
    const parts = m.split(/\s+/);
    const place = parts[2].toLowerCase() === 'eden' ? 'Eden' : 'Gethsemane';
    return `Garden of ${place}`;
  }],
  [/\bsea\s+of\s+galile(?:e|y)\b/gi, 'Sea of Galilee'],
  [/\bjordan\s+river\b/gi, 'Jordan River'],
  [/\briver\s+jordan\b/gi, 'River Jordan'],
  [/\bdead\s+sea\b/gi, 'Dead Sea'],
  [/\bred\s+sea\b/gi, 'Red Sea'],
  [/\bpromised\s+land\b/gi, 'Promised Land'],
  [/\bsongs?\s+of\s+solomon\b/gi, 'Song of Solomon'],
  [/\bsong\s+of\s+songs\b/gi, 'Song of Songs'],
  [/\bark\s+of\s+the\s+covenant\b/gi, 'Ark of the Covenant'],
  [/\bsermon\s+on\s+the\s+mount\b/gi, 'Sermon on the Mount'],
  [/\bgreat\s+commission\b/gi, 'Great Commission'],
  [/\bten\s+commandments\b/gi, 'Ten Commandments'],
  [/\bold\s+testament\b/gi, 'Old Testament'],
  [/\bnew\s+testament\b/gi, 'New Testament'],
  [/\blamb\s+of\s+god\b/gi, 'Lamb of God'],
  [/\blion\s+of\s+judah\b/gi, 'Lion of Judah'],
  [/\bking\s+of\s+kings\b/gi, 'King of Kings'],
  [/\blord\s+of\s+hosts\b/gi, 'Lord of Hosts'],
  [/\bprince\s+of\s+peace\b/gi, 'Prince of Peace'],
  [/\balpha\s+and\s+omega\b/gi, 'Alpha and Omega'],
  [/\bel\s+shaddai\b/gi, 'El Shaddai'],
  [/\bholy\s+ghost\b/gi, 'Holy Ghost'],
  [/\bholy\s+spirit\b/gi, 'Holy Spirit'],
  [/\bjesus\s+christ\b/gi, 'Jesus Christ'],
  [/\b(?:the\s+)?salonians\b/gi, () => 'Thessalonians'],

  // Contextual book repairs (when "abacus" / "palms" / "effusions" / "revelations" appears near Scripture or preaching context)
  [/\babacus\b(?=\s+(?:chapter|chap\.?|verse|verses|vs\.?|says?|said|wrote|teaches|taught|shows?|prophes(?:y|ied)|cried|asked|waited|reminds|\d))/gi, 'Habakkuk'],
  [/\b(?:book\s+of\s+|prophet\s+)abacus\b/gi, (m: string) => m.replace(/abacus/i, 'Habakkuk')],
  [/\b(?:do\s+it\s+on\s+me)\b(?=\s+(?:chapter|chap\.?|verse|verses|vs\.?|\d))/gi, 'Deuteronomy'],
  [/\beffusions\b(?=\s+(?:chapter|chap\.?|verse|verses|vs\.?|\d)|(?<=\b(?:book\s+of|letter\s+to(?:\s+the)?|to\s+the|in)\s+effusions))/gi, 'Ephesians'],
  [/\b(?:to\s+the|book\s+of|in)\s+effusions\b/gi, (m: string) => m.replace(/effusions/i, 'Ephesians')],
  [/\bcallusians\b/gi, 'Colossians'],
  [/\bpalms\b(?=\s+(?:chapter|chap\.?|verse|verses|vs\.?|\d))/gi, 'Psalms'],
  [/\brevelations\b(?=\s+(?:chapter|chap\.?|verse|verses|vs\.?|\d))/gi, 'Revelation'],
  [/\b(?:book\s+of\s+)revelations\b/gi, 'book of Revelation'],

  // Unambiguous single-token phonetic misspellings from ASR
  [/\b(?:habakuk|habbacuk|habbakuk|havacook|habacook|habakook|habukuk)\b/gi, 'Habakkuk'],
  [/\b(?:phillipians|philipians|filippians|fillipians|philipian|phillippians)\b/gi, 'Philippians'],
  [/\b(?:thessalonian|thesalonian|dessalonians|thesallonians|thessalonicans)\b(?=\s+(?:chapter|\d)|\b(?<=to\s+the\s+\w+))/gi, 'Thessalonians'],
  [/\b(?:thesalonians|dessalonians|thesallonians)\b/gi, 'Thessalonians'],
  [/\b(?:galations|gallatians)\b/gi, 'Galatians'],
  [/\b(?:efesians|ephesiens)\b/gi, 'Ephesians'],
  [/\b(?:colosians|colossian|colosian)\b(?=\s+(?:chapter|\d)|s\b)/gi, 'Colossians'],
  [/\bcolosians\b/gi, 'Colossians'],
  [/\b(?:ecclesiastes|eclesiastes|ecclesiastics|ecclesiaster|ecclesiasticus)\b(?=\s+(?:chapter|\d)|es\b|ics\b)/gi, 'Ecclesiastes'],
  [/\beclesiastes\b/gi, 'Ecclesiastes'],
  [/\b(?:deutronomy|deteronomy|deuteronmy|deuteronamy)\b/gi, 'Deuteronomy'],
  [/\b(?:levitacus|levitcus|leveticus|liviticus)\b/gi, 'Leviticus'],
  [/\b(?:corintians|corinthian)(?=s|\s+(?:chapter|\d))\b/gi, 'Corinthians'],
  [/\b(?:cronicles|chronicels)\b/gi, 'Chronicles'],
  [/\b(?:filemon|phyllomon|phileamon)\b/gi, 'Philemon'],
  [/\b(?:zefaniah|stephaniah|sephaniah|zephania)\b/gi, 'Zephaniah'],
  [/\b(?:zachariah|zekariah|zecharia|zacharias)\b/gi, 'Zechariah'],
  [/\b(?:malakai|malaki|malacky)\b/gi, 'Malachi'],
  [/\b(?:obadia|obedeah|obadaya|obadeya)\b/gi, 'Obadiah'],
  [/\b(?:osia|osir|osea|hosia|hozea|josea|hosaiah|hoseah)\b/gi, 'Hosea'],
  [/\b(?:hagai|aggai|haggay)\b/gi, 'Haggai'],
  [/\b(?:nehimiah|nehemia|nehemya)\b/gi, 'Nehemiah'],
  [/\b(?:ezekel|ezikiel|ezekial|ezekyel|isikiel)\b/gi, 'Ezekiel'],
  [/\b(?:jeremia|jeremya)\b/gi, 'Jeremiah'],
  [/\b(?:isiah|isaya|isayah|izaya|aizaya)\b/gi, 'Isaiah'],
  [/\b(?:elija|eliyah)\b/gi, 'Elijah'],
  [/\b(?:joshuah)\b/gi, 'Joshua'],
  [/\b(?:hezekia|hesikiah)\b/gi, 'Hezekiah'],
  [/\b(?:jehosafat|jehosaphat|jehoshafat|yehoshaphat|jehosophat)\b/gi, 'Jehoshaphat'],
  [/\b(?:nebuchadnezer|nebuchanezer|nebuchadnezar|nebukadnezar)\b/gi, 'Nebuchadnezzar'],
  [/\b(?:melchisedek|melchisedec|melchizadek|melkisadek|melchizedec)\b/gi, 'Melchizedek'],
  [/\b(?:mephiboseth|mefibosheth|mephiboshet)\b/gi, 'Mephibosheth'],
  [/\b(?:nikodemus|nicodemas|nicodeemus)\b/gi, 'Nicodemus'],
  [/\b(?:zacheus|zaccheus|zakayus|zacheaus)\b/gi, 'Zacchaeus'],
  [/\b(?:gethsemani|getsemane|gethsemany|gethsemanee)\b/gi, 'Gethsemane'],
  [/\b(?:golgatha|golgothah)\b/gi, 'Golgotha'],
  [/\b(?:caperneum|capernum|kapernaum)\b/gi, 'Capernaum'],
  [/\b(?:betsaida|bethsaidia|bethseda)\b/gi, 'Bethsaida'],
  [/\b(?:bethleham|betlehem|bethleem)\b/gi, 'Bethlehem'],
  [/\b(?:nazereth|nazaret|nazarath)\b/gi, 'Nazareth'],
  [/\b(?:jerosalem|jerusalen|yerusalem)\b/gi, 'Jerusalem'],
  [/\b(?:galillee|galily|gallilee)\b/gi, 'Galilee'],
  [/\b(?:farisees|pharisee?s)\b/gi, (m: string) => (/s$/i.test(m) ? 'Pharisees' : 'Pharisee')],
  [/\b(?:saducees|saducee?s)\b/gi, (m: string) => (/s$/i.test(m) ? 'Sadducees' : 'Sadducee')],
  [/\b(?:caiafas|caiafas)\b/gi, 'Caiaphas'],
  [/\b(?:onesimus|onessimus)\b/gi, 'Onesimus'],
  [/\b(?:barabbas|barabas)\b/gi, (m: string) => (m.length <= 7 ? 'Barabbas' : 'Barabbas')],
  [/\b(?:sanhedrim)\b/gi, 'Sanhedrin'],
  [/\b(?:penticost)\b/gi, 'Pentecost'],
  [/\b(?:bartimeus|bartemaeus)\b/gi, 'Bartimaeus'],
  [/\b(?:magdelene|magdalen)\b/gi, 'Magdalene'],
  [/\b(?:methusela|methusalah)\b/gi, 'Methuselah'],
  [/\b(?:zerubabel|zorobabel)\b/gi, 'Zerubbabel'],
  [/\b(?:belshazar|belteshazar)\b/gi, (m: string) => (/tesh/i.test(m) ? 'Belteshazzar' : 'Belshazzar')],
  [/\b(?:shadrack|shadrak)\b/gi, 'Shadrach'],
  [/\b(?:meshek|meeshak|meshec)\b/gi, 'Meshach'],
  [/\b(?:abednegoh|abednego)\b/gi, 'Abednego'],
  [/\b(?:thesalonica|thessalonika)\b/gi, 'Thessalonica'],
  [/\b(?:laodocia|loadicea|laodecia)\b/gi, 'Laodicea'],
  [/\b(?:alleluia|halleluya|halelujah|halleluyah|halleluiah)\b/gi, 'Hallelujah'],
];

const EXACT_PROPER_NOUN_MAP = (() => {
  const map = new Map<string, string>();
  for (const name of UNAMBIGUOUS_BIBLE_PROPER_NOUNS) {
    if (!name.includes(' ')) {
      map.set(name.toLowerCase(), name);
    }
  }
  for (const book of BIBLE_BOOKS) {
    const clean = book.name.replace(/^[123]\s+/, '').trim();
    if (!PROSE_AMBIGUOUS_BIBLE_NAMES.has(clean.toLowerCase()) && !clean.includes(' ')) {
      map.set(clean.toLowerCase(), clean);
    }
  }
  return map;
})();

function spellPhoneticNorm(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/ph/g, 'f')
    .replace(/ae|oe/g, 'e')
    .replace(/(.)\1+/g, '$1');
}

const FUZZY_BIBLE_TARGETS = (() => {
  const out: Array<{ canonical: string; lower: string; norm: string; phon: string }> = [];
  const seen = new Set<string>();
  const add = (w: string) => {
    const clean = w.trim();
    const lower = clean.toLowerCase();
    if (clean.includes(' ') || clean.length < 6 || seen.has(lower)) return;
    if (PROSE_AMBIGUOUS_BIBLE_NAMES.has(lower)) return;
    seen.add(lower);
    out.push({
      canonical: clean,
      lower,
      norm: spellPhoneticNorm(lower),
      phon: biblePhoneticKey(lower),
    });
  };
  for (const b of PRIORITY_BIAS_BOOKS) add(b);
  for (const w of UNAMBIGUOUS_BIBLE_PROPER_NOUNS) add(w);
  return out;
})();

/**
 * Phonetic key tuned for English/African-English consonant confusions on Biblical names:
 * - merges p/b/f/v splits softly (ph->f, sh/ch merged softly, z/s merged, k/c/q merged)
 * - collapses double letters & strips interior vowels while keeping initial letter class
 */
export function biblePhoneticKey(raw: string): string {
  let w = raw.toLowerCase().replace(/[^a-z]/g, '');
  if (!w) return '';
  w = w
    .replace(/ph/g, 'f')
    .replace(/(?:sh|ch|tion|sion|sch)/g, 's')
    .replace(/th/g, 'd')
    .replace(/^kn/, 'n')
    .replace(/^wr/, 'r')
    .replace(/^ps/, 's')
    .replace(/[cqk]+/g, 'k')
    .replace(/[zs]+/g, 's')
    .replace(/[td]+/g, 't')
    .replace(/[fv]+/g, 'f')
    .replace(/(.)\1+/g, '$1');
  const first = w[0];
  const rest = w.slice(1).replace(/[aeiouyh]/g, '');
  return (first + rest).replace(/(.)\1+/g, '$1');
}

function damerauLevenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, dp[i - 2][j - 2] + 1);
      }
      dp[i][j] = val;
    }
  }
  return dp[m][n];
}

/**
 * Normalizes dynamic context terms (from active note title, anchors, open Bible chapter)
 * into clean fuzzy-match targets prioritized ahead of generic Bible nouns.
 */
function buildDynamicHintTargets(extraHints?: string[]) {
  const out: Array<{ canonical: string; lower: string; norm: string; phon: string }> = [];
  if (!extraHints?.length) return out;
  const seen = new Set<string>();
  for (const hint of extraHints) {
    for (const token of hint.split(/[^A-Za-z0-9'-]+/)) {
      const clean = token.replace(/^['-]+|['-]+$/g, '');
      const lower = clean.toLowerCase();
      if (
        clean.length < 5 ||
        seen.has(lower) ||
        COMMON_ENGLISH_GUARD.has(lower) ||
        PROSE_AMBIGUOUS_BIBLE_NAMES.has(lower)
      ) {
        continue;
      }
      // Only treat capitalized proper-looking terms OR known Bible vocabulary as dynamic fuzzy hints
      const looksProperOrBiblical = /^[A-Z][a-z]{3,}$/.test(clean) || EXACT_PROPER_NOUN_MAP.has(lower);
      if (!looksProperOrBiblical) continue;
      seen.add(lower);
      out.push({
        canonical: clean,
        lower,
        norm: spellPhoneticNorm(lower),
        phon: biblePhoneticKey(lower),
      });
    }
  }
  return out;
}

/**
 * Repairs Biblical proper nouns, misheard books, multi-word phonetic splits,
 * and restores canonical capitalization across voice transcriptions.
 */
export function repairBiblicalVocabulary(input: string, extraHints?: string[]): string {
  if (!input || !input.trim()) return input;
  let out = input;

  // 1. Explicit phonetic & multi-word Biblical rules
  for (const [pattern, replacement] of PHONETIC_CONFUSION_RULES) {
    out = out.replace(pattern, replacement as any);
  }

  // Contextual repair for misheard Biblical wife/prophet pairs (e.g. Hosea + "coma"/"goma" -> Gomer)
  const hintBlob = (extraHints || []).join(' ');
  const hasHoseaContext = /\b(?:Hosea|Gomer|harlot|adulteress|Jezreel|Loruhamah|Loammi)\b/i.test(
    `${out} ${hintBlob}`
  );
  if (hasHoseaContext) {
    out = out.replace(/\b(?:coma|goma|gommer)\b(?!\s+(?:toast|patient|unit|ward|hospital)\b)/gi, 'Gomer');
  }

  // 2. Two-word merged proper noun repair (when ASR splits a rare 8+ char name across space, e.g. "habba cook")
  const dynamicTargets = buildDynamicHintTargets(extraHints);
  const allFuzzyTargets = [...dynamicTargets, ...FUZZY_BIBLE_TARGETS];

  out = out.replace(/\b([A-Za-z]{2,8})\s+([A-Za-z]{2,8})\b/g, (full, w1: string, w2: string) => {
    const l1 = w1.toLowerCase();
    const l2 = w2.toLowerCase();
    // Never fuse two everyday non-trivial English words together
    if (COMMON_ENGLISH_GUARD.has(l1) && COMMON_ENGLISH_GUARD.has(l2)) return full;
    const merged = l1 + l2;
    const mergedNorm = spellPhoneticNorm(merged);
    if (merged.length < 8) return full;
    const mergedPhon = biblePhoneticKey(merged);
    for (const target of allFuzzyTargets) {
      if (target.lower.length < 8) continue;
      if (Math.abs(target.norm.length - mergedNorm.length) > 2) continue;
      const dist = damerauLevenshtein(mergedNorm, target.norm);
      const samePhon = target.phon.length >= 4 && mergedPhon === target.phon;
      if ((samePhon && dist <= 2) || dist <= 1) {
        return target.canonical;
      }
    }
    return full;
  });

  // 3. Single-token canonical restoration + guarded phonetic correction
  out = out.replace(/\b([A-Za-z][A-Za-z'-]{2,})\b/g, (full, word: string, offset: number, whole: string) => {
    const possMatch = word.match(/^([A-Za-z]+)(['’]s?)$/i);
    const base = possMatch ? possMatch[1] : word;
    const suffix = possMatch ? possMatch[2] : '';
    const lower = base.toLowerCase();

    // Direct unambiguous Biblical proper noun casing
    const exactCanon = EXACT_PROPER_NOUN_MAP.get(lower);
    if (exactCanon) {
      return `${exactCanon}${suffix}`;
    }

    // Dynamic context exact match
    const dynExact = dynamicTargets.find((t) => t.lower === lower);
    if (dynExact) {
      return `${dynExact.canonical}${suffix}`;
    }

    // Never fuzzy-rewrite common English words or short words
    if (base.length < 6 || COMMON_ENGLISH_GUARD.has(lower)) {
      return full;
    }

    const beforeSlice = whole.slice(Math.max(0, offset - 32), offset).toLowerCase();
    const afterSlice = whole.slice(offset + full.length, offset + full.length + 24).toLowerCase();
    const hasBiblicalContext =
      /\b(?:book of|prophet|apostle|gospel of|letter to|epistle to|king|mount|river|sea of|city of|tribe of|chapter|verse)\s*$/i.test(
        beforeSlice
      ) || /^\s*(?:chapter|chap\.?|verse|verses|\d{1,3}:\d{1,3}|\d{1,3}\b)/i.test(afterSlice);

    const wNorm = spellPhoneticNorm(lower);
    const wPhon = biblePhoneticKey(lower);
    let bestTarget: string | null = null;
    let bestScore = 0;

    for (const t of allFuzzyTargets) {
      if (Math.abs(t.norm.length - wNorm.length) > 2) continue;
      const sameFirst =
        wNorm[0] === t.norm[0] ||
        (t.lower[0] === 'h' && /[ae]/.test(lower[0])) ||
        (t.lower.startsWith('ze') && lower.startsWith('se'));
      if (!sameFirst) continue;

      const dist = damerauLevenshtein(wNorm, t.norm);
      const maxAllowedDist = hasBiblicalContext || dynamicTargets.includes(t) ? 2 : t.norm.length >= 7 ? 2 : 1;
      if (dist > maxAllowedDist) continue;

      const phonDist = damerauLevenshtein(wPhon, t.phon);
      const phonExact = wPhon === t.phon && wPhon.length >= 4;
      if (!phonExact && !(phonDist <= 1 && dist <= 2)) continue;

      const similarity = 1 - dist / Math.max(wNorm.length, t.norm.length);
      const minSim = hasBiblicalContext ? 0.68 : 0.74;
      if (similarity < minSim) continue;

      const score =
        similarity +
        (phonExact ? 0.25 : 0) +
        (dynamicTargets.includes(t) ? 0.2 : 0) +
        (hasBiblicalContext ? 0.1 : 0);
      if (score > bestScore) {
        bestScore = score;
        bestTarget = t.canonical;
      }
    }

    return bestTarget ? `${bestTarget}${suffix}` : full;
  });

  // 4. Restore ambiguous book names ONLY when followed by Scripture chapter/verse or preceded by "book of" / "gospel of"
  out = out.replace(
    /\b(mark|luke|john|ruth|job|acts|song|judges|kings|numbers|proverbs|psalms?|revelation)\b(?=\s+(?:chapter|chap\.?|verse|verses|\d{1,3}(?::\d{1,3}|\s+verse|\b)))/gi,
    (m) => {
      const low = m.toLowerCase();
      if (low === 'psalm' || low === 'psalms') return m.charAt(0).toUpperCase() + m.slice(1).toLowerCase();
      return low.charAt(0).toUpperCase() + low.slice(1);
    }
  );
  out = out.replace(
    /\b(book\s+of|gospel\s+of|gospel\s+according\s+to)\s+(mark|luke|john|ruth|job|acts|judges|kings|numbers|proverbs|psalms|revelation)\b/gi,
    (_m, lead: string, bk: string) => `${lead} ${bk.charAt(0).toUpperCase()}${bk.slice(1).toLowerCase()}`
  );

  return out;
}

/**
 * Checks whether a word is a known Biblical proper noun (used by normalizer to preserve Capitalization).
 */
export function isKnownBiblicalProperNoun(word: string, extraHints?: string[]): boolean {
  const clean = word.replace(/^['’"]+|['’".,!?;:]+$/g, '').toLowerCase();
  if (!clean) return false;
  if (EXACT_PROPER_NOUN_MAP.has(clean)) return true;
  if (extraHints?.some((h) => h.split(/[^A-Za-z0-9]+/).some((tok) => tok.toLowerCase() === clean))) {
    return true;
  }
  return false;
}

/**
 * Reranks N-best ASR hypotheses from Android `RESULTS_RECOGNITION` or Web Speech API
 * so alternatives containing real Bible book names, Scripture refs, proper nouns, or
 * active note context win over misheard acoustic-rank #0 text.
 */
export function pickBestAsrCandidate(
  candidates: string[],
  extraHints?: string[]
): string {
  const cleaned = candidates
    .map((c) => c?.trim() || '')
    .filter(Boolean);
  if (cleaned.length === 0) return '';
  if (cleaned.length === 1) return cleaned[0];

  const bookSet = new Set(BIBLE_BOOKS.map((b) => b.name.replace(/^[123]\s+/, '').toLowerCase()));
  const hintWords = new Set<string>();
  for (const h of extraHints || []) {
    for (const tok of h.toLowerCase().split(/[^a-z0-9]+/)) {
      if (tok.length >= 4 && !COMMON_ENGLISH_GUARD.has(tok)) hintWords.add(tok);
    }
  }

  let bestText = cleaned[0];
  let bestScore = -Infinity;

  cleaned.forEach((cand, idx) => {
    // Acoustic rank #0 starts with a gentle prior so non-biblical ties keep native #1
    let score = idx === 0 ? 1.5 : Math.max(0, 0.8 - idx * 0.2);

    // Check repaired form as well for fair matching
    const tokens = cand.toLowerCase().split(/\s+/);
    for (let i = 0; i < tokens.length; i++) {
      const w = tokens[i].replace(/[^a-z0-9]/g, '');
      if (!w) continue;
      if (bookSet.has(w) && !PROSE_AMBIGUOUS_BIBLE_NAMES.has(w)) {
        score += 4.2;
      } else if (EXACT_PROPER_NOUN_MAP.has(w)) {
        score += 3.0;
      } else if (hintWords.has(w)) {
        score += 3.5;
      }
      // Spoken reference bonus (<word> chapter/verse <num> or <word> <num>:<num>)
      if (
        (bookSet.has(w) || EXACT_PROPER_NOUN_MAP.has(w)) &&
        /^(?:chapter|verse|\d+)/i.test(tokens[i + 1] || '')
      ) {
        score += 3.5;
      }
    }

    // Bonus for explicit citation pattern e.g. "3:16"
    const citationMatches = cand.match(/\b\d{1,3}:\d{1,3}\b/g);
    if (citationMatches) {
      score += citationMatches.length * 4.0;
    }

    if (score > bestScore) {
      bestScore = score;
      bestText = cand;
    }
  });

  return bestText;
}

/**
 * Extracts compact context terms from a note's title, anchors, body, and open chapter
 * for ASR biasing (Android 13+ EXTRA_BIASING_STRINGS, Whisper prompt conditioning, N-best reranking).
 */
export function buildAsrContextTerms(opts?: {
  noteTitle?: string;
  noteSeries?: string;
  noteSpeaker?: string;
  anchors?: Array<{ reference?: string; textSnapshot?: string }>;
  activeBookName?: string;
  contextTexts?: string[];
}): string[] {
  const result: string[] = [];
  const seen = new Set<string>();
  const addTerm = (raw: string) => {
    const clean = raw.trim();
    if (clean.length < 3) return;
    const key = clean.toLowerCase();
    if (seen.has(key) || COMMON_ENGLISH_GUARD.has(key)) return;
    seen.add(key);
    result.push(clean);
  };

  if (opts?.activeBookName) {
    addTerm(opts.activeBookName);
  }
  for (const a of opts?.anchors || []) {
    if (a.reference) {
      const bookPart = a.reference.replace(/\s+\d+[:\d-]*.*$/, '').trim();
      if (bookPart) addTerm(bookPart);
    }
  }
  const sources = [
    opts?.noteTitle || '',
    opts?.noteSeries || '',
    opts?.noteSpeaker || '',
    ...(opts?.anchors || []).map((a) => a.textSnapshot || ''),
    ...(opts?.contextTexts || []),
  ];
  for (const src of sources) {
    for (const m of src.match(/\b[A-Z][a-zA-Z'-]{3,}\b/g) || []) {
      addTerm(m);
    }
  }
  return result.slice(0, 60);
}

/**
 * Builds an ordered list (max ~100 strings) of Bible domain vocabulary for Android 13+
 * `RecognizerIntent.EXTRA_BIASING_STRINGS`, putting note-specific terms first.
 */
export function getAndroidBiasingStrings(extraTerms?: string[], limit = 95): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const add = (s: string) => {
    const clean = s.trim();
    if (!clean || clean.length > 40) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(clean);
  };

  for (const t of extraTerms || []) add(t);
  for (const b of PRIORITY_BIAS_BOOKS) add(b);
  for (const p of [
    'Hosea', 'Gomer', 'Abraham', 'Moses', 'David', 'Solomon', 'Elijah', 'Elisha', 'Nebuchadnezzar',
    'Melchizedek', 'Mephibosheth', 'Nicodemus', 'Zacchaeus', 'Gethsemane', 'Golgotha',
    'Jerusalem', 'Bethlehem', 'Nazareth', 'Galilee', 'Capernaum', 'Pharisees',
    'Sadducees', 'Sanhedrin', 'Pentecost', 'Hallelujah', 'Holy Spirit', 'Jesus Christ',
    'Barnabas', 'Apostle Paul', 'Hezekiah', 'Jehoshaphat', 'Zerubbabel', 'Bartimaeus',
    'Magdalene', 'Thessalonica', 'Laodicea', 'Colossae', 'Ephesus', 'Philippi',
  ]) {
    add(p);
  }
  return out.slice(0, limit);
}

/**
 * Returns the recommended ~50-90 targeted Biblical & active-note terms
 * for Gemini Transcribe Live 1 `customVocabulary`.
 */
export function getGeminiCustomVocabulary(extraTerms?: string[], limit = 85): string[] {
  return getAndroidBiasingStrings(extraTerms, Math.min(100, Math.max(20, limit)));
}

/**
 * Builds a concise conditioning prompt (~180-240 chars) for Whisper Base (`whisper-base.en`)
 * using previous transcribed tail + note Scripture hints + tricky Biblical proper nouns.
 */
export function buildWhisperDomainPrompt(previousTail?: string, extraTerms?: string[]): string {
  const topTerms = getAndroidBiasingStrings(extraTerms, 28)
    .filter((w) => w.length >= 4)
    .slice(0, 22);
  const tail = (previousTail || '').trim().slice(-110).trim();
  const baseVocab = `Bible study sermon notes: ${topTerms.join(', ')}.`;
  return tail ? `${baseVocab} ${tail}` : baseVocab;
}
