import { CAMPUS_ZONES, INITIAL_REPORTS } from '../data/demoData';
import type {
  BackendMatch,
  BackendNotification,
  BackendPublicItem,
  BackendRecovery,
} from './api';
import type {
  ContactPreference,
  ItemCategory,
  MatchCandidate,
  NotificationItem,
  PublicItemReport,
  RecoveryHandoff,
} from '../types';

export function mapBackendItemToPublic(item: BackendPublicItem): PublicItemReport {
  const zone = CAMPUS_ZONES.find((z) => z.id === item.zone_id) || CAMPUS_ZONES[0];
  return {
    id: item.id,
    caseCode: item.case_code,
    type: item.item_type,
    itemName: item.item_name,
    category: item.category as ItemCategory,
    brand: item.brand,
    colour: item.colour,
    description: item.description,
    images:
      item.images && item.images.length > 0
        ? item.images.map((i) => i.image_url)
        : INITIAL_REPORTS[0].images,
    eventDateTime: item.event_time,
    locationName: item.location,
    zoneId: item.zone_id || zone.id,
    coordinates: {
      x: Math.round(zone.x + zone.width * 0.45),
      y: Math.round(zone.y + zone.height * 0.45),
    },
    uniqueCharacteristics: item.unique_characteristics || undefined,
    contactPreference: item.contact_preference as ContactPreference,
    status: item.status,
    reporterId: item.reporter_id,
    reporterName: item.reporter_name || 'Authenticated User',
    createdAt: item.created_at,
    isDemoData: false,
    hasPrivateCluesLocked: item.has_private_clues_locked,
  };
}

export function mapBackendMatch(m: BackendMatch): MatchCandidate {
  const evidence = [];
  if (m.image_score !== null && m.image_score !== undefined) {
    evidence.push({
      id: `${m.id}-img`,
      label: 'Image Similarity Score (35% base)',
      agentName: 'Vision Forensic Agent',
      score: Math.round(m.image_score),
      summary: 'CLIP / visual descriptor embedding & Gemini visual attribute alignment.',
      status: (m.image_score >= 75 ? 'strong' : 'moderate') as 'strong' | 'moderate',
    });
  }
  if (m.description_score !== null && m.description_score !== undefined) {
    evidence.push({
      id: `${m.id}-desc`,
      label: 'Description Similarity Score (25% base)',
      agentName: 'Semantic Context Agent',
      score: Math.round(m.description_score),
      summary: 'Sentence-level semantic embedding, synonym & typo normalization.',
      status: (m.description_score >= 75 ? 'strong' : 'moderate') as 'strong' | 'moderate',
    });
  }
  if (m.location_score !== null && m.location_score !== undefined) {
    evidence.push({
      id: `${m.id}-loc`,
      label: 'Location Proximity Score (20% base)',
      agentName: 'Spatial-Temporal Agent',
      score: Math.round(m.location_score),
      summary: 'Campus zone and Haversine coordinate proximity.',
      status: (m.location_score >= 75 ? 'strong' : 'moderate') as 'strong' | 'moderate',
    });
  }
  if (m.time_score !== null && m.time_score !== undefined) {
    evidence.push({
      id: `${m.id}-time`,
      label: 'Time Proximity Score (20% base)',
      agentName: 'Spatial-Temporal Agent',
      score: Math.round(m.time_score),
      summary: 'Lost-to-found event timestamp plausibility.',
      status: (m.time_score >= 75 ? 'strong' : 'moderate') as 'strong' | 'moderate',
    });
  }

  return {
    id: m.id,
    caseId: `CASE-${m.id.slice(0, 8).toUpperCase()}`,
    lostItemId: m.lost_item_id,
    foundItemId: m.found_item_id,
    confidenceScore: Math.round(m.overall_score),
    verificationStatus: m.match_status,
    aiSummary: m.evidence_summary,
    evidence,
    evidenceDetails: m.evidence_details
      ? {
          matchingCharacteristics: m.evidence_details.matching_characteristics || [],
          differingCharacteristics: m.evidence_details.differing_characteristics || [],
          uncertainties: m.evidence_details.uncertainties || [],
          rankingRationale: m.evidence_details.ranking_rationale || m.evidence_summary,
          weightsApplied: m.evidence_details.weights_applied || {},
          isOwnershipProof: Boolean(m.evidence_details.is_ownership_proof),
        }
      : undefined,
    timeline: [
      {
        id: `${m.id}-tl-1`,
        timestamp: m.created_at.slice(0, 16).replace('T', ' '),
        title: 'Backend AI Match Scored',
        detail: m.evidence_summary,
        actor: 'FastAPI Matching Engine',
        type: 'match',
      },
    ],
    verificationQuestions: [],
    createdAt: m.created_at,
    isDemoData: false,
  };
}

export function mapBackendNotification(n: BackendNotification): NotificationItem {
  return {
    id: n.id,
    title: n.title,
    message: n.message,
    type: n.type,
    timestamp: n.created_at.slice(0, 16).replace('T', ' '),
    read: n.read_status,
    actionUrl: n.action_url || undefined,
    isDemoData: false,
  };
}

export function mapBackendRecovery(
  r: BackendRecovery,
  matches: MatchCandidate[],
  items: PublicItemReport[]
): RecoveryHandoff {
  const m = matches.find((item) => item.id === r.match_id);
  const lost = m ? items.find((it) => it.id === m.lostItemId) : undefined;
  return {
    id: r.id,
    matchId: r.match_id,
    itemName: r.item_name || lost?.itemName || `Match ${r.match_id.slice(0, 8)}`,
    pickupLocation: r.pickup_location || 'Campus Security Desk',
    lockerCode: r.recovery_status === 'completed' ? 'REDEEMED' : 'HASHED-SERVER',
    scheduledWindow: r.scheduled_window || 'Today, 14:00 – 19:00',
    status:
      r.recovery_status === 'completed'
        ? 'completed'
        : r.recovery_status === 'expired'
          ? 'expired'
          : 'ready_for_pickup',
    recoveryCodeStatus: r.recovery_code_status || 'active',
    verificationStatus: r.verification_status || 'verified',
    verifiedOwnerName: r.verified_owner_name || 'Verified Owner',
    finderContactDisplay: r.finder_contact_display || 'Campus Security Desk Custody',
    instructions:
      r.instructions ||
      'Present institutional photo ID and your one-time recovery code at the pickup desk.',
    expiresAt: r.expires_at || undefined,
    confirmedAt: r.confirmed_at || undefined,
    qrTokenPreview: `FINDORA-LIVE-${r.id.slice(0, 8).toUpperCase()}`,
    chainOfCustody: [
      { step: 'Found Item Secured', timestamp: 'Logged', completed: true },
      { step: 'Server-Side Verification Passed', timestamp: 'Verified', completed: true },
      {
        step: 'Staged for Pickup',
        timestamp: r.created_at.slice(0, 16).replace('T', ' '),
        completed: true,
      },
      {
        step: 'Owner Recovery Confirmed',
        timestamp: r.confirmed_at ? r.confirmed_at.slice(0, 16).replace('T', ' ') : 'Pending',
        completed: r.recovery_status === 'completed',
      },
    ],
    isDemoData: false,
  };
}
