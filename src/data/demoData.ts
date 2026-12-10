import type {
  AdminModerationItem,
  AIAgentInfo,
  CampusZone,
  ItemReport,
  MatchCandidate,
  NotificationItem,
  PublicItemReport,
  RecoveryHandoff,
  UserProfile,
} from '../types';

function createForensicSvg(
  label: string,
  sublabel: string,
  bgStart: string,
  bgEnd: string,
  accent: string,
  shape: 'laptop' | 'headphones' | 'keys' | 'wallet' | 'backpack' | 'tablet'
): string {
  const iconSvg = {
    laptop: `<rect x="115" y="75" width="170" height="105" rx="8" fill="#0F172A" stroke="${accent}" stroke-width="3"/><rect x="125" y="85" width="150" height="82" rx="4" fill="#1E293B"/><path d="M95 186h210l12 14H83l12-14z" fill="#334155" stroke="${accent}" stroke-width="2"/><circle cx="200" cy="126" r="10" fill="${accent}" fill-opacity="0.35"/>`,
    headphones: `<path d="M135 140c0-38 29-68 65-68s65 30 65 68" fill="none" stroke="${accent}" stroke-width="9" stroke-linecap="round"/><rect x="120" y="132" width="26" height="52" rx="12" fill="#0F172A" stroke="${accent}" stroke-width="3"/><rect x="254" y="132" width="26" height="52" rx="12" fill="#0F172A" stroke="${accent}" stroke-width="3"/>`,
    keys: `<circle cx="165" cy="122" r="28" fill="none" stroke="${accent}" stroke-width="6"/><rect x="188" y="116" width="85" height="14" rx="5" fill="#1E293B" stroke="${accent}" stroke-width="3"/><path d="M235 130v22M255 130v16" stroke="${accent}" stroke-width="5" stroke-linecap="round"/><circle cx="132" cy="154" r="14" fill="#1E293B" stroke="#A78BFA" stroke-width="3"/>`,
    wallet: `<rect x="115" y="92" width="170" height="108" rx="12" fill="#1E293B" stroke="${accent}" stroke-width="3"/><path d="M230 128h55v36h-55a12 12 0 0 1-12-12v-12a12 12 0 0 1 12-12z" fill="#0F172A" stroke="${accent}" stroke-width="2.5"/><circle cx="242" cy="146" r="5" fill="${accent}"/>`,
    backpack: `<rect x="140" y="82" width="120" height="132" rx="22" fill="#1E293B" stroke="${accent}" stroke-width="3"/><path d="M170 82c0-16 60-16 60 0" fill="none" stroke="${accent}" stroke-width="5"/><rect x="158" y="142" width="84" height="52" rx="10" fill="#0F172A" stroke="${accent}" stroke-width="2.5"/>`,
    tablet: `<rect x="135" y="70" width="130" height="162" rx="12" fill="#0F172A" stroke="${accent}" stroke-width="3"/><rect x="145" y="84" width="110" height="130" rx="5" fill="#1E293B"/><circle cx="200" cy="222" r="4" fill="${accent}"/>`,
  }[shape];

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 260">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${bgStart}"/>
        <stop offset="100%" stop-color="${bgEnd}"/>
      </linearGradient>
    </defs>
    <rect width="400" height="260" fill="url(#g)"/>
    <g opacity="0.22" stroke="${accent}" stroke-width="1">
      <line x1="0" y1="52" x2="400" y2="52"/><line x1="0" y1="208" x2="400" y2="208"/>
      <line x1="60" y1="0" x2="60" y2="260"/><line x1="340" y1="0" x2="340" y2="260"/>
    </g>
    ${iconSvg}
    <text x="200" y="232" text-anchor="middle" fill="#E2E8F0" font-family="Inter, sans-serif" font-size="13" font-weight="600">${label}</text>
    <text x="200" y="248" text-anchor="middle" fill="#94A3B8" font-family="monospace" font-size="10">${sublabel}</text>
  </svg>`;

  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const DEMO_IMAGES = {
  macbookLost: createForensicSvg(
    'MacBook Pro 14" — Space Black',
    'DEMO EVIDENCE IMG-01A • LIBRARY 3F',
    '#0B132B',
    '#162447',
    '#38BDF8',
    'laptop'
  ),
  macbookFound: createForensicSvg(
    'Found Space Black Laptop + Sticker',
    'DEMO EVIDENCE IMG-01B • TURING DESK',
    '#0B132B',
    '#1E1B4B',
    '#22D3EE',
    'laptop'
  ),
  headphonesLost: createForensicSvg(
    'Sony WH-1000XM5 (Silver)',
    'DEMO EVIDENCE IMG-02A • STUDENT UNION',
    '#0F172A',
    '#172554',
    '#60A5FA',
    'headphones'
  ),
  headphonesFound: createForensicSvg(
    'Found Over-Ear ANC Headphones',
    'DEMO EVIDENCE IMG-02B • UNION CAFE',
    '#0F172A',
    '#1E1B4B',
    '#A78BFA',
    'headphones'
  ),
  keysLost: createForensicSvg(
    'Dorm Keyring + NFC Fob',
    'DEMO EVIDENCE IMG-03A • NORTH QUAD',
    '#091224',
    '#132A4A',
    '#34D399',
    'keys'
  ),
  walletFound: createForensicSvg(
    'Midnight Leather Cardholder',
    'DEMO EVIDENCE IMG-04A • STADIUM GATE B',
    '#0A1128',
    '#1B2A4A',
    '#F59E0B',
    'wallet'
  ),
  backpackLost: createForensicSvg(
    'Peak Design Everyday Backpack',
    'DEMO EVIDENCE IMG-05A • SCIENCE HALL',
    '#0B132B',
    '#1D2B53',
    '#38BDF8',
    'backpack'
  ),
  ipadFound: createForensicSvg(
    'iPad Air + Apple Pencil',
    'DEMO EVIDENCE IMG-06A • AUDITORIUM',
    '#0D152C',
    '#221E4D',
    '#818CF8',
    'tablet'
  ),
};

export const DEMO_USERS: Record<'student' | 'finder' | 'admin', UserProfile> = {
  student: {
    id: 'demo-user-student-01',
    name: 'Elena Vance',
    email: 'elena.vance@northbridge.edu',
    role: 'student',
    institution: 'Northbridge University',
    studentOrStaffId: 'NB-2026-8419',
    avatarInitials: 'EV',
    trustScore: 98,
    recoveredCount: 2,
    reportsCount: 3,
    contactPreference: 'in_app_chat',
    phoneMasked: '+1 (•••) •••-4821',
    isDemoAccount: true,
  },
  finder: {
    id: 'demo-user-finder-02',
    name: 'Marcus Chen',
    email: 'm.chen@northbridge.edu',
    role: 'finder',
    institution: 'Northbridge University',
    studentOrStaffId: 'NB-STAFF-304',
    avatarInitials: 'MC',
    trustScore: 99,
    recoveredCount: 11,
    reportsCount: 14,
    contactPreference: 'security_desk_only',
    phoneMasked: '+1 (•••) •••-9012',
    isDemoAccount: true,
  },
  admin: {
    id: 'demo-user-admin-03',
    name: 'Dr. Aria Sterling (Preview)',
    email: 'safety.ops@northbridge.edu',
    role: 'admin',
    institution: 'Northbridge Campus Safety',
    studentOrStaffId: 'ADMIN-PREVIEW-ONLY',
    avatarInitials: 'AS',
    trustScore: 100,
    recoveredCount: 47,
    reportsCount: 5,
    contactPreference: 'security_desk_only',
    isDemoAccount: true,
  },
};

export const CAMPUS_ZONES: CampusZone[] = [
  {
    id: 'zone-library',
    name: 'Turing Central Library',
    shortName: 'Central Library',
    buildingCode: 'BLDG-01',
    x: 16,
    y: 18,
    width: 24,
    height: 22,
    activeLostCount: 4,
    activeFoundCount: 3,
    recoveryLockerAvailable: true,
    securityDeskName: 'Library Atrium Desk (24/7)',
  },
  {
    id: 'zone-union',
    name: 'Horizon Student Union',
    shortName: 'Student Union',
    buildingCode: 'BLDG-04',
    x: 48,
    y: 22,
    width: 26,
    height: 24,
    activeLostCount: 6,
    activeFoundCount: 5,
    recoveryLockerAvailable: true,
    securityDeskName: 'Union Info & Locker Hub',
  },
  {
    id: 'zone-science',
    name: 'Quantum Science & Eng Hall',
    shortName: 'Science Hall',
    buildingCode: 'BLDG-07',
    x: 20,
    y: 54,
    width: 26,
    height: 24,
    activeLostCount: 3,
    activeFoundCount: 2,
    recoveryLockerAvailable: true,
    securityDeskName: 'Engineering West Security',
  },
  {
    id: 'zone-stadium',
    name: 'Student Hostel & Quad',
    shortName: 'Hostel',
    buildingCode: 'FAC-HST',
    x: 56,
    y: 56,
    width: 28,
    height: 26,
    activeLostCount: 5,
    activeFoundCount: 4,
    recoveryLockerAvailable: true,
    securityDeskName: 'Hostel Reception & Locker Bay',
  },
  {
    id: 'zone-parking',
    name: 'North Campus Parking Plaza',
    shortName: 'Parking',
    buildingCode: 'FAC-PRK',
    x: 38,
    y: 8,
    width: 22,
    height: 14,
    activeLostCount: 2,
    activeFoundCount: 1,
    recoveryLockerAvailable: false,
    securityDeskName: 'Parking Gate Security Booth',
  },
];

export const INITIAL_REPORTS: ItemReport[] = [
  {
    id: 'rep-lost-101',
    caseCode: 'FND-2026-0418',
    type: 'lost',
    itemName: 'MacBook Pro 14" M4',
    category: 'Electronics',
    brand: 'Apple',
    colour: 'Space Black',
    description:
      'Left inside a charcoal felt sleeve near the 3rd-floor quiet study pods. Has subtle wear on left corner.',
    images: [DEMO_IMAGES.macbookLost],
    eventDateTime: '2026-12-09T17:40',
    locationName: 'Turing Central Library — 3F Quiet Pods',
    zoneId: 'zone-library',
    coordinates: { x: 28, y: 27 },
    uniqueCharacteristics:
      'Matte orbital-ring vinyl decal near top-left hinge; small nick on MagSafe edge.',
    contactPreference: 'in_app_chat',
    status: 'match_found',
    reporterId: 'demo-user-student-01',
    reporterName: 'Elena Vance',
    createdAt: '2026-12-09T18:05:00Z',
    isDemoData: true,
  },
  {
    id: 'rep-found-201',
    caseCode: 'FND-2026-0422',
    type: 'found',
    itemName: 'Space Black Laptop (14-inch)',
    category: 'Electronics',
    brand: 'Apple',
    colour: 'Space Black',
    description:
      'Turned in at the Turing Central Library circulation desk inside a dark grey fabric sleeve.',
    images: [DEMO_IMAGES.macbookFound],
    eventDateTime: '2026-12-09T18:15',
    locationName: 'Turing Central Library — 3F Study Area',
    zoneId: 'zone-library',
    coordinates: { x: 31, y: 31 },
    privateClues:
      'Lockscreen wallpaper shows a golden retriever on a snowy trail; sticker under bottom case says "ASTRO-LAB 09"; last 4 of serial: X9K4.',
    contactPreference: 'security_desk_only',
    status: 'match_found',
    reporterId: 'demo-user-finder-02',
    reporterName: 'Marcus Chen',
    createdAt: '2026-12-09T18:22:00Z',
    isDemoData: true,
  },
  {
    id: 'rep-lost-102',
    caseCode: 'FND-2026-0409',
    type: 'lost',
    itemName: 'Sony WH-1000XM5 Headphones',
    category: 'Audio & Wearables',
    brand: 'Sony',
    colour: 'Platinum Silver',
    description:
      'Wireless ANC headphones in original hard fabric case, misplaced after afternoon espresso break.',
    images: [DEMO_IMAGES.headphonesLost],
    eventDateTime: '2026-12-08T15:20',
    locationName: 'Horizon Student Union — Mezzanine Cafe',
    zoneId: 'zone-union',
    coordinates: { x: 58, y: 33 },
    uniqueCharacteristics:
      'Blue braided USB-C cable tucked in inner mesh pocket; faint scuff on right earcup.',
    contactPreference: 'campus_email',
    status: 'verifying',
    reporterId: 'demo-user-student-01',
    reporterName: 'Elena Vance',
    createdAt: '2026-12-08T16:10:00Z',
    isDemoData: true,
  },
  {
    id: 'rep-found-202',
    caseCode: 'FND-2026-0411',
    type: 'found',
    itemName: 'Silver Over-Ear Noise Cancelling Headphones',
    category: 'Audio & Wearables',
    brand: 'Sony',
    colour: 'Silver / Light Grey',
    description:
      'Found on booth seat #12 near Union Espresso Bar and secured at Union Locker Hub.',
    images: [DEMO_IMAGES.headphonesFound],
    eventDateTime: '2026-12-08T15:45',
    locationName: 'Horizon Student Union — Booth 12',
    zoneId: 'zone-union',
    coordinates: { x: 62, y: 35 },
    privateClues:
      'Contains a blue braided short USB-C cable and an airline 3.5mm dual-prong adapter inside the zippered pocket.',
    contactPreference: 'security_desk_only',
    status: 'verifying',
    reporterId: 'demo-user-finder-02',
    reporterName: 'Marcus Chen',
    createdAt: '2026-12-08T16:30:00Z',
    isDemoData: true,
  },
  {
    id: 'rep-lost-103',
    caseCode: 'FND-2026-0395',
    type: 'lost',
    itemName: 'Dorm Keyring + Titanium NFC Fob',
    category: 'Keys & Access',
    brand: 'Schlage / Custom',
    colour: 'Silver & Violet',
    description:
      'Set of 3 brass/silver keys on a matte black carabiner with a violet NFC proximity tag.',
    images: [DEMO_IMAGES.keysLost],
    eventDateTime: '2026-12-07T20:10',
    locationName: 'Northbridge Arena & Quad — Bike Racks',
    zoneId: 'zone-stadium',
    coordinates: { x: 66, y: 66 },
    uniqueCharacteristics: 'Engraved "E.V." on underside of carabiner clip.',
    contactPreference: 'sms_relay',
    status: 'searching',
    reporterId: 'demo-user-student-01',
    reporterName: 'Elena Vance',
    createdAt: '2026-12-07T20:45:00Z',
    isDemoData: true,
  },
  {
    id: 'rep-found-203',
    caseCode: 'FND-2026-0415',
    type: 'found',
    itemName: 'Minimalist Leather Cardholder',
    category: 'Wallets & IDs',
    brand: 'Bellroy',
    colour: 'Midnight Navy',
    description:
      'Slim leather card wallet discovered near Gate B security turnstile after basketball game.',
    images: [DEMO_IMAGES.walletFound],
    eventDateTime: '2026-12-09T21:10',
    locationName: 'Northbridge Arena — Gate B',
    zoneId: 'zone-stadium',
    coordinates: { x: 72, y: 71 },
    privateClues:
      'Contains Northbridge Student ID ending in 4192, a transit smartcard, and a folded Polaroid photo inside the pull-tab slot.',
    contactPreference: 'security_desk_only',
    status: 'searching',
    reporterId: 'demo-user-finder-02',
    reporterName: 'Marcus Chen',
    createdAt: '2026-12-09T21:30:00Z',
    isDemoData: true,
  },
  {
    id: 'rep-lost-104',
    caseCode: 'FND-2026-0388',
    type: 'lost',
    itemName: 'Peak Design Everyday Backpack 20L',
    category: 'Bags & Backpacks',
    brand: 'Peak Design',
    colour: 'Ash Grey',
    description:
      'Camera & lecture backpack with magnetic MagLatch clasp, last seen outside Robotics Lab 204.',
    images: [DEMO_IMAGES.backpackLost],
    eventDateTime: '2026-12-06T13:30',
    locationName: 'Quantum Science & Eng Hall — Lab 204',
    zoneId: 'zone-science',
    coordinates: { x: 32, y: 64 },
    uniqueCharacteristics: 'Orange paracord zipper pull added to top pocket.',
    contactPreference: 'in_app_chat',
    status: 'recovered',
    reporterId: 'demo-user-student-01',
    reporterName: 'Elena Vance',
    createdAt: '2026-12-06T14:00:00Z',
    isDemoData: true,
  },
  {
    id: 'rep-found-204',
    caseCode: 'FND-2026-0420',
    type: 'found',
    itemName: 'iPad Air 11" with Magnetic Stylus',
    category: 'Electronics',
    brand: 'Apple',
    colour: 'Starlight',
    description:
      'Found on front-row lecture table in Auditorium B after evening AI seminar.',
    images: [DEMO_IMAGES.ipadFound],
    eventDateTime: '2026-12-09T19:50',
    locationName: 'Quantum Science & Eng Hall — Auditorium B',
    zoneId: 'zone-science',
    coordinates: { x: 38, y: 69 },
    privateClues:
      'Engraved Apple Pencil reads "THINK IN VECTORS"; cobalt blue folio case has handwritten sticky note with "CS-410".',
    contactPreference: 'security_desk_only',
    status: 'searching',
    reporterId: 'demo-user-finder-02',
    reporterName: 'Marcus Chen',
    createdAt: '2026-12-09T20:10:00Z',
    isDemoData: true,
  },
];

export function toPublicReport(report: ItemReport): PublicItemReport {
  const { privateClues, ...rest } = report;
  return {
    ...rest,
    hasPrivateCluesLocked: Boolean(privateClues && privateClues.trim().length > 0),
  };
}

export const INITIAL_MATCHES: MatchCandidate[] = [
  {
    id: 'match-901',
    caseId: 'CASE-FA-901',
    lostItemId: 'rep-lost-101',
    foundItemId: 'rep-found-201',
    confidenceScore: 96,
    verificationStatus: 'challenge_pending',
    aiSummary:
      'Simulated Demo Analysis: High visual silhouette overlap, identical Space Black chassis classification, 35-minute temporal delta, and same-building spatial proximity inside Turing Central Library.',
    evidence: [
      {
        id: 'ev-1',
        label: 'Visual Feature Alignment',
        agentName: 'Vision Forensic Agent',
        score: 97,
        summary:
          'Chassis aspect ratio, Space Black anodized tone, and dark grey felt sleeve match candidate image.',
        status: 'strong',
      },
      {
        id: 'ev-2',
        label: 'Spatial-Temporal Window',
        agentName: 'Spatial-Temporal Agent',
        score: 98,
        summary:
          'Lost at 17:40 on 3F Quiet Pods; turned in 35 minutes later at Library Atrium Desk (42m radius).',
        status: 'strong',
      },
      {
        id: 'ev-3',
        label: 'Semantic Metadata Match',
        agentName: 'Semantic Context Agent',
        score: 94,
        summary:
          'Brand (Apple), screen class (14"), and sleeve description align across both narratives.',
        status: 'strong',
      },
      {
        id: 'ev-4',
        label: 'Encrypted Clue Verification',
        agentName: 'Clue Cross-Check Agent',
        score: 92,
        summary:
          'Private finder clues hashed & staged for owner challenge-response (never revealed publicly).',
        status: 'pending',
      },
    ],
    timeline: [
      {
        id: 'tl-1',
        timestamp: '2026-12-09 18:05',
        title: 'Lost Report Filed',
        detail: 'Elena Vance submitted FND-2026-0418 with 1 image and unique hinge decal note.',
        actor: 'Owner',
        type: 'report',
      },
      {
        id: 'tl-2',
        timestamp: '2026-12-09 18:22',
        title: 'Found Report Indexed',
        detail: 'Marcus Chen logged FND-2026-0422 with 3 encrypted private clues.',
        actor: 'Finder',
        type: 'report',
      },
      {
        id: 'tl-3',
        timestamp: '2026-12-09 18:23',
        title: 'Multi-Agent Correlation (Demo)',
        detail: '6 simulated investigation agents converged on a 96% confidence match candidate.',
        actor: 'FINDORA Swarm (Demo)',
        type: 'match',
      },
      {
        id: 'tl-4',
        timestamp: '2026-12-09 18:25',
        title: 'Ownership Challenge Issued',
        detail: 'Verification questions generated from locked private clues.',
        actor: 'Verification Agent',
        type: 'verification',
      },
    ],
    verificationQuestions: [
      {
        id: 'vq-1',
        prompt: 'Describe the subject visible on your laptop lockscreen wallpaper.',
        hint: 'Mention animal/scene or color theme.',
        status: 'pending',
      },
      {
        id: 'vq-2',
        prompt: 'What text or lab label appears on the sticker beneath the bottom chassis?',
        hint: 'Alphanumeric lab code if applicable.',
        status: 'pending',
      },
      {
        id: 'vq-3',
        prompt: 'Provide the last 4 characters of your device serial number or proof of purchase.',
        hint: 'Located on original box or Apple ID device list.',
        status: 'pending',
      },
    ],
    createdAt: '2026-12-09T18:23:00Z',
    isDemoData: true,
  },
  {
    id: 'match-902',
    caseId: 'CASE-FA-902',
    lostItemId: 'rep-lost-102',
    foundItemId: 'rep-found-202',
    confidenceScore: 91,
    verificationStatus: 'verified',
    aiSummary:
      'Simulated Demo Analysis: Strong category, colour, and mezzanine booth proximity alignment. Owner correctly verified the hidden blue braided USB-C cable inside the case.',
    evidence: [
      {
        id: 'ev-21',
        label: 'Visual Feature Alignment',
        agentName: 'Vision Forensic Agent',
        score: 90,
        summary: 'Platinum Silver silhouette and molded fabric carrying case match.',
        status: 'strong',
      },
      {
        id: 'ev-22',
        label: 'Spatial-Temporal Window',
        agentName: 'Spatial-Temporal Agent',
        score: 95,
        summary: '25-minute gap inside Horizon Student Union Mezzanine Cafe.',
        status: 'strong',
      },
      {
        id: 'ev-23',
        label: 'Encrypted Clue Verification',
        agentName: 'Clue Cross-Check Agent',
        score: 93,
        summary: 'Claimant accurately identified the blue braided cable inside the inner pouch.',
        status: 'strong',
      },
    ],
    timeline: [
      {
        id: 'tl-21',
        timestamp: '2026-12-08 16:10',
        title: 'Lost Report Filed',
        detail: 'Sony WH-1000XM5 reported missing at Student Union.',
        actor: 'Owner',
        type: 'report',
      },
      {
        id: 'tl-22',
        timestamp: '2026-12-08 16:30',
        title: 'Found Report Indexed',
        detail: 'Headphones logged at Union Info & Locker Hub.',
        actor: 'Finder',
        type: 'report',
      },
      {
        id: 'tl-23',
        timestamp: '2026-12-08 17:05',
        title: 'Ownership Verified',
        detail: 'Challenge answers matched hidden accessory details.',
        actor: 'Verification Agent',
        type: 'verification',
      },
    ],
    verificationQuestions: [
      {
        id: 'vq-21',
        prompt: 'What non-standard item is tucked inside the inner zippered mesh pocket?',
        hint: 'Accessory or cable color/type.',
        answered: true,
        submittedAnswer: 'Blue braided USB-C cable',
        status: 'matched',
      },
    ],
    createdAt: '2026-12-08T16:32:00Z',
    isDemoData: true,
  },
];

export const SIX_AI_AGENTS: AIAgentInfo[] = [
  {
    id: 'agent-vision',
    name: 'Vision Forensic Agent',
    codename: 'IRIS-V4',
    role: 'Visual Similarity & Micro-Trait Scan',
    description:
      'Compares uploaded photos for silhouette, material finish, wear marks, stickers, and accessory contours.',
    status: 'analyzing',
    currentTask: 'Comparing Space Black chassis edge vectors (Demo)',
    confidenceContribution: 97,
    lastHeartbeat: '2s ago',
    accentColor: 'cyan',
  },
  {
    id: 'agent-semantic',
    name: 'Semantic Context Agent',
    codename: 'LEXIS-N2',
    role: 'Natural Language & Brand Disambiguation',
    description:
      'Normalizes colloquial item descriptions ("silver over-ear ANC" vs "Sony WH-1000XM5") into structured attributes.',
    status: 'matched',
    currentTask: 'Aligned 14 semantic attribute pairs across reports',
    confidenceContribution: 94,
    lastHeartbeat: '4s ago',
    accentColor: 'blue',
  },
  {
    id: 'agent-spatial',
    name: 'Spatial-Temporal Agent',
    codename: 'CHRONO-G7',
    role: 'Campus Trajectory & Time-Decay Modeling',
    description:
      'Calculates physical walking radius, building floor overlap, and realistic lost-to-found time intervals.',
    status: 'scanning',
    currentTask: 'Mapping 42m Library 3F -> Atrium trajectory',
    confidenceContribution: 98,
    lastHeartbeat: '1s ago',
    accentColor: 'violet',
  },
  {
    id: 'agent-clue',
    name: 'Clue Cross-Check Agent',
    codename: 'CIPHER-K9',
    role: 'Zero-Leakage Private Clue Matching',
    description:
      'Evaluates private finder clues against owner claims inside an isolated envelope without exposing clues publicly.',
    status: 'verifying',
    currentTask: 'Holding 3 encrypted clues for challenge prompt',
    confidenceContribution: 92,
    lastHeartbeat: '3s ago',
    accentColor: 'emerald',
  },
  {
    id: 'agent-verify',
    name: 'Ownership Verification Agent',
    codename: 'AEGIS-V1',
    role: 'Challenge Generation & Fraud Scoring',
    description:
      'Generates non-leading verification questions and validates receipts, serial fragments, or hidden traits.',
    status: 'verifying',
    currentTask: 'Awaiting claimant response on CASE-FA-901',
    confidenceContribution: 95,
    lastHeartbeat: '5s ago',
    accentColor: 'amber',
  },
  {
    id: 'agent-recovery',
    name: 'Recovery Orchestrator Agent',
    codename: 'RELAY-R5',
    role: 'Smart Locker & Chain-of-Custody Routing',
    description:
      'Coordinates safe campus desk or smart-locker handoffs with time-limited pickup passes and custody logs.',
    status: 'idle',
    currentTask: 'Standing by for verified handoff dispatch',
    confidenceContribution: 99,
    lastHeartbeat: '7s ago',
    accentColor: 'indigo',
  },
];

export const INITIAL_NOTIFICATIONS: NotificationItem[] = [
  {
    id: 'notif-1',
    title: '96% Match Candidate Detected (Demo)',
    message:
      'Case FND-2026-0418 (MacBook Pro 14") matched a found report at Turing Central Library.',
    type: 'match',
    timestamp: '12 mins ago',
    read: false,
    actionUrl: '/matches/match-901',
    isDemoData: true,
  },
  {
    id: 'notif-2',
    title: 'Ownership Challenge Ready',
    message:
      'Answer 3 encrypted verification questions to unlock safe handoff for CASE-FA-901.',
    type: 'verification',
    timestamp: '18 mins ago',
    read: false,
    actionUrl: '/verification/match-901',
    isDemoData: true,
  },
  {
    id: 'notif-3',
    title: 'Smart Locker Pickup Scheduled',
    message:
      'Sony WH-1000XM5 (CASE-FA-902) is staged at Union Locker Hub • Bay B-14.',
    type: 'recovery',
    timestamp: '2 hours ago',
    read: true,
    actionUrl: '/recovery',
    isDemoData: true,
  },
  {
    id: 'notif-4',
    title: 'Privacy Shield Active',
    message:
      'Private clues on all Found reports remain encrypted and excluded from public search.',
    type: 'security',
    timestamp: '1 day ago',
    read: true,
    actionUrl: '/settings',
    isDemoData: true,
  },
];

export const INITIAL_HANDOFFS: RecoveryHandoff[] = [
  {
    id: 'hand-1',
    matchId: 'match-902',
    itemName: 'Sony WH-1000XM5 Headphones',
    pickupLocation: 'Horizon Student Union — Smart Locker Bay B-14',
    lockerCode: 'FD-829-441',
    scheduledWindow: 'Today, 14:00 – 18:00',
    status: 'ready_for_pickup',
    qrTokenPreview: 'FINDORA-DEMO-PASS-902-B14',
    chainOfCustody: [
      { step: 'Found & Secured at Union Desk', timestamp: 'Dec 08, 16:30', completed: true },
      { step: 'AI Match & Clue Verification Passed', timestamp: 'Dec 08, 17:05', completed: true },
      { step: 'Transferred to Smart Locker B-14', timestamp: 'Dec 09, 09:15', completed: true },
      { step: 'Owner Pickup & Biometric/ID Release', timestamp: 'Pending', completed: false },
    ],
    isDemoData: true,
  },
];

export const PLATFORM_DEMO_STATS = [
  {
    label: 'Simulated Recovery Rate',
    value: '94.2%',
    detail: 'Demo benchmark across campus pilot scenarios',
  },
  {
    label: 'Median Match Latency',
    value: '< 4.8s',
    detail: 'Simulated multi-agent correlation window',
  },
  {
    label: 'Active Campus Zones',
    value: '18',
    detail: 'Demo buildings, quads & event gates',
  },
  {
    label: 'Private Clue Exposure',
    value: '0%',
    detail: 'Strictly hidden from public search projections',
  },
];

export const ADMIN_MODERATION_QUEUE: AdminModerationItem[] = [
  {
    id: 'mod-1',
    reportId: 'rep-found-203',
    itemName: 'Minimalist Leather Cardholder',
    reason: 'Contains government/student ID card — requires Campus Security desk custody.',
    severity: 'high',
    submittedBy: 'Automated Policy Guard (Demo)',
    timestamp: '22 mins ago',
    status: 'open',
  },
  {
    id: 'mod-2',
    reportId: 'rep-lost-101',
    itemName: 'MacBook Pro 14" M4',
    reason: 'High-value electronics claim flagged for 3-factor ownership challenge.',
    severity: 'medium',
    submittedBy: 'Verification Agent (Demo)',
    timestamp: '1 hour ago',
    status: 'open',
  },
  {
    id: 'mod-3',
    reportId: 'rep-found-204',
    itemName: 'iPad Air 11" with Magnetic Stylus',
    reason: 'Engraving matches sensitive metadata check — verified hidden from public feed.',
    severity: 'low',
    submittedBy: 'Privacy Filter (Demo)',
    timestamp: '3 hours ago',
    status: 'resolved',
  },
];
