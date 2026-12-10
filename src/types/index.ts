export type UserRole = 'student' | 'finder' | 'admin';

export type ItemReportType = 'lost' | 'found';

export type ItemCategory =
  | 'Electronics'
  | 'Keys & Access'
  | 'Wallets & IDs'
  | 'Bags & Backpacks'
  | 'Audio & Wearables'
  | 'Academic & Books'
  | 'Personal Accessories'
  | 'Other';

export type ItemStatus =
  | 'searching'
  | 'match_found'
  | 'verifying'
  | 'recovered'
  | 'archived';

export type ContactPreference =
  | 'in_app_chat'
  | 'campus_email'
  | 'sms_relay'
  | 'security_desk_only';

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  institution: string;
  studentOrStaffId?: string;
  avatarInitials: string;
  trustScore: number;
  recoveredCount: number;
  reportsCount: number;
  contactPreference: ContactPreference;
  phoneMasked?: string;
  isDemoAccount: boolean;
}

export interface ItemReport {
  id: string;
  caseCode: string;
  type: ItemReportType;
  itemName: string;
  category: ItemCategory;
  brand: string;
  colour: string;
  description: string;
  images: string[];
  eventDateTime: string; // Last seen or Found date & time
  locationName: string;
  zoneId: string;
  coordinates: { x: number; y: number }; // Percentage coordinates on campus map
  // Publicly visible distinguishing traits (Lost reports)
  uniqueCharacteristics?: string;
  // Strictly private clues (Found reports) - NEVER serialized to public search views
  privateClues?: string;
  contactPreference: ContactPreference;
  status: ItemStatus;
  reporterId: string;
  reporterName: string;
  createdAt: string;
  isDemoData: boolean;
}

/**
 * Public-safe projection of ItemReport that strips privateClues
 * so hidden verification details never appear in public search or browse results.
 */
export type PublicItemReport = Omit<ItemReport, 'privateClues'> & {
  hasPrivateCluesLocked: boolean;
  aiAnalysis?: Record<string, unknown> | null;
};

export type AgentStatus = 'idle' | 'scanning' | 'analyzing' | 'matched' | 'verifying';

export interface AIAgentInfo {
  id: string;
  name: string;
  codename: string;
  role: string;
  description: string;
  status: AgentStatus;
  currentTask: string;
  confidenceContribution: number;
  lastHeartbeat: string;
  accentColor: 'cyan' | 'blue' | 'violet' | 'emerald' | 'amber' | 'indigo';
}

export interface EvidenceFactor {
  id: string;
  label: string;
  agentName: string;
  score: number; // 0-100
  summary: string;
  status: 'strong' | 'moderate' | 'pending';
}

export interface TimelineEvent {
  id: string;
  timestamp: string;
  title: string;
  detail: string;
  actor: string;
  type: 'report' | 'agent' | 'match' | 'verification' | 'recovery';
}

export interface EvidenceDetails {
  matchingCharacteristics: string[];
  differingCharacteristics: string[];
  uncertainties: string[];
  rankingRationale: string;
  weightsApplied: Record<string, number>;
  isOwnershipProof: boolean;
}

export interface MatchCandidate {
  id: string;
  caseId: string;
  lostItemId: string;
  foundItemId: string;
  confidenceScore: number; // 0-100
  verificationStatus:
    | 'awaiting_claim'
    | 'challenge_pending'
    | 'pending_admin_approval'
    | 'verified'
    | 'rejected'
    | 'handoff_scheduled';
  aiSummary: string;
  evidence: EvidenceFactor[];
  evidenceDetails?: EvidenceDetails;
  timeline: TimelineEvent[];
  verificationQuestions: {
    id: string;
    prompt: string;
    hint: string;
    answered?: boolean;
    submittedAnswer?: string;
    status?: 'pending' | 'matched' | 'review';
  }[];
  createdAt: string;
  isDemoData: boolean;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  type: 'match' | 'verification' | 'recovery' | 'reminder' | 'security' | 'system';
  timestamp: string;
  read: boolean;
  actionUrl?: string;
  isDemoData: boolean;
}

export interface CampusZone {
  id: string;
  name: string;
  shortName: string;
  buildingCode: string;
  x: number;
  y: number;
  width: number;
  height: number;
  activeLostCount: number;
  activeFoundCount: number;
  recoveryLockerAvailable: boolean;
  securityDeskName: string;
}

export interface RecoveryHandoff {
  id: string;
  matchId: string;
  itemName: string;
  pickupLocation: string;
  lockerCode: string;
  scheduledWindow: string;
  status: 'scheduled' | 'ready_for_pickup' | 'completed' | 'expired';
  recoveryCodeStatus?: string;
  verificationStatus?: string;
  verifiedOwnerName?: string;
  finderContactDisplay?: string;
  instructions?: string;
  expiresAt?: string;
  confirmedAt?: string;
  qrTokenPreview: string;
  chainOfCustody: {
    step: string;
    timestamp: string;
    completed: boolean;
  }[];
  isDemoData: boolean;
}

export interface AdminModerationItem {
  id: string;
  reportId: string;
  itemName: string;
  reason: string;
  severity: 'low' | 'medium' | 'high';
  submittedBy: string;
  timestamp: string;
  status: 'open' | 'resolved' | 'escalated';
}
