import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  CAMPUS_ZONES,
  INITIAL_HANDOFFS,
  INITIAL_MATCHES,
  INITIAL_NOTIFICATIONS,
  INITIAL_REPORTS,
  SIX_AI_AGENTS,
  toPublicReport,
} from '../data/demoData';
import {
  backendApi,
  uploadEvidenceImage,
  type BackendInvestigation,
  type UploadedImageRef,
} from '../lib/api';
import {
  mapBackendItemToPublic,
  mapBackendMatch,
  mapBackendNotification,
  mapBackendRecovery,
} from '../lib/mappers';
import { useAuth } from './AuthContext';
import type {
  AIAgentInfo,
  CampusZone,
  ContactPreference,
  ItemCategory,
  ItemReport,
  MatchCandidate,
  NotificationItem,
  PublicItemReport,
  RecoveryHandoff,
} from '../types';

export interface CreateLostReportInput {
  itemName: string;
  category: ItemCategory;
  brand: string;
  colour: string;
  description: string;
  images: string[];
  imageFiles?: File[];
  eventDateTime: string;
  locationName: string;
  zoneId: string;
  latitude?: number;
  longitude?: number;
  uniqueCharacteristics: string;
  contactPreference: ContactPreference;
  reporterId: string;
  reporterName: string;
}

export interface CreateFoundReportInput {
  itemName: string;
  category: ItemCategory;
  brand: string;
  colour: string;
  description: string;
  images: string[];
  imageFiles?: File[];
  eventDateTime: string;
  locationName: string;
  zoneId: string;
  latitude?: number;
  longitude?: number;
  privateClues: string;
  contactPreference: ContactPreference;
  reporterId: string;
  reporterName: string;
}

interface AppDataContextValue {
  publicReports: PublicItemReport[];
  getOwnReportById: (id: string, userId?: string) => ItemReport | undefined;
  getPublicReportById: (id: string) => PublicItemReport | undefined;
  matches: MatchCandidate[];
  notifications: NotificationItem[];
  handoffs: RecoveryHandoff[];
  agents: AIAgentInfo[];
  investigations: BackendInvestigation[];
  zones: CampusZone[];
  unreadCount: number;
  isLiveBackend: boolean;
  isLoadingData: boolean;
  isSubmitting: boolean;
  dataError: string | null;
  refreshFromBackend: () => Promise<void>;
  createLostReport: (input: CreateLostReportInput) => Promise<PublicItemReport>;
  createFoundReport: (input: CreateFoundReportInput) => Promise<PublicItemReport>;
  runBackendMatching: (lostItemId?: string) => Promise<void>;
  runLangGraphInvestigation: (reportId: string, force?: boolean) => Promise<BackendInvestigation | null>;
  startBackendVerification: (matchId: string) => Promise<void>;
  submitVerificationAnswers: (
    matchId: string,
    answers: Record<string, string>,
    proofFileName?: string
  ) => Promise<{
    passed: boolean;
    message: string;
    recoveryCode?: string;
    requiresAdminApproval?: boolean;
  }>;
  completeHandoff: (handoffId: string, recoveryCode?: string) => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
}

const AppDataContext = createContext<AppDataContextValue | null>(null);

export const AppDataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, supabaseReady } = useAuth();
  const isLiveBackend = Boolean(user && !user.isDemoAccount && supabaseReady);

  const [reports, setReports] = useState<ItemReport[]>(INITIAL_REPORTS);
  const [livePublicReports, setLivePublicReports] = useState<PublicItemReport[]>([]);
  const [matches, setMatches] = useState<MatchCandidate[]>(INITIAL_MATCHES);
  const [notifications, setNotifications] = useState<NotificationItem[]>(INITIAL_NOTIFICATIONS);
  const [handoffs, setHandoffs] = useState<RecoveryHandoff[]>(INITIAL_HANDOFFS);
  const [investigations, setInvestigations] = useState<BackendInvestigation[]>([]);

  const [isLoadingData, setIsLoadingData] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  const refreshFromBackend = useCallback(async () => {
    if (!isLiveBackend) return;
    setIsLoadingData(true);
    setDataError(null);
    try {
      const [itemsRes, matchesRes, notifsRes, recoveriesRes, invRes] = await Promise.all([
        backendApi.listItems(),
        backendApi.listMatches(),
        backendApi.listNotifications(),
        backendApi.listRecoveries(),
        backendApi.listInvestigations().catch(() => [] as BackendInvestigation[]),
      ]);

      const mappedItems = itemsRes.map(mapBackendItemToPublic);
      const mappedMatches = matchesRes.map(mapBackendMatch);
      setLivePublicReports(mappedItems);
      setMatches(mappedMatches);
      setNotifications(notifsRes.map(mapBackendNotification));
      setHandoffs(recoveriesRes.map((r) => mapBackendRecovery(r, mappedMatches, mappedItems)));
      setInvestigations(invRes);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach FastAPI backend.';
      setDataError(msg);
    } finally {
      setIsLoadingData(false);
    }
  }, [isLiveBackend]);

  useEffect(() => {
    if (isLiveBackend) {
      void refreshFromBackend();
    } else {
      setMatches(INITIAL_MATCHES);
      setNotifications(INITIAL_NOTIFICATIONS);
      setHandoffs(INITIAL_HANDOFFS);
      setDataError(null);
    }
  }, [isLiveBackend, refreshFromBackend]);

  const publicReports = useMemo(
    () => (isLiveBackend ? livePublicReports : reports.map(toPublicReport)),
    [isLiveBackend, livePublicReports, reports]
  );

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const getPublicReportById = (id: string) => publicReports.find((r) => r.id === id);

  const getOwnReportById = (id: string, userId?: string) => {
    if (isLiveBackend) {
      return undefined;
    }
    const found = reports.find((r) => r.id === id);
    if (!found) return undefined;
    if (userId && found.reporterId === userId) return found;
    const { privateClues: _hidden, ...safe } = found;
    return safe;
  };

  const resolveZoneCoords = (zoneId: string) => {
    const z = CAMPUS_ZONES.find((item) => item.id === zoneId) || CAMPUS_ZONES[0];
    return {
      x: Math.round(z.x + z.width * (0.3 + Math.random() * 0.4)),
      y: Math.round(z.y + z.height * (0.3 + Math.random() * 0.4)),
    };
  };

  const uploadFilesIfLive = async (files: File[] | undefined, userId: string): Promise<UploadedImageRef[]> => {
    if (!files || files.length === 0) return [];
    const uploaded: UploadedImageRef[] = [];
    for (const f of files) {
      const ref = await uploadEvidenceImage(f, userId);
      uploaded.push(ref);
    }
    return uploaded;
  };

  const createLostReport = async (input: CreateLostReportInput): Promise<PublicItemReport> => {
    if (isLiveBackend) {
      setIsSubmitting(true);
      setDataError(null);
      try {
        const uploadedImgs = await uploadFilesIfLive(input.imageFiles, input.reporterId);
        const created = await backendApi.createLostItem({
          item_name: input.itemName,
          category: input.category,
          brand: input.brand,
          colour: input.colour,
          description: input.description,
          location: input.locationName,
          zone_id: input.zoneId,
          latitude: input.latitude,
          longitude: input.longitude,
          event_time: new Date(input.eventDateTime).toISOString(),
          unique_characteristics: input.uniqueCharacteristics,
          contact_preference: input.contactPreference,
          images: uploadedImgs,
        });
        const mapped = mapBackendItemToPublic(created);
        setLivePublicReports((prev) => [mapped, ...prev]);
        // Trigger central LangGraph Multi-Agent Orchestrator
        await backendApi.runInvestigation(created.id).catch(() => {});
        await refreshFromBackend();
        return mapped;
      } finally {
        setIsSubmitting(false);
      }
    }

    const newReport: ItemReport = {
      id: `rep-lost-${Date.now()}`,
      caseCode: `FND-2026-${Math.floor(1000 + Math.random() * 8999)}`,
      type: 'lost',
      itemName: input.itemName,
      category: input.category,
      brand: input.brand,
      colour: input.colour,
      description: input.description,
      images: input.images,
      eventDateTime: input.eventDateTime,
      locationName: input.locationName,
      zoneId: input.zoneId,
      coordinates: resolveZoneCoords(input.zoneId),
      uniqueCharacteristics: input.uniqueCharacteristics,
      contactPreference: input.contactPreference,
      status: 'searching',
      reporterId: input.reporterId,
      reporterName: input.reporterName,
      createdAt: new Date().toISOString(),
      isDemoData: true,
    };

    setReports((prev) => [newReport, ...prev]);
    setNotifications((prev) => [
      {
        id: `notif-${Date.now()}`,
        title: 'Lost Report Queued for Investigation',
        message: `${newReport.itemName} (${newReport.caseCode}) logged in local demo state.`,
        type: 'system',
        timestamp: 'Just now',
        read: false,
        actionUrl: `/items/${newReport.id}`,
        isDemoData: true,
      },
      ...prev,
    ]);

    return toPublicReport(newReport);
  };

  const createFoundReport = async (input: CreateFoundReportInput): Promise<PublicItemReport> => {
    if (isLiveBackend) {
      setIsSubmitting(true);
      setDataError(null);
      try {
        const uploadedImgs = await uploadFilesIfLive(input.imageFiles, input.reporterId);
        const created = await backendApi.createFoundItem({
          item_name: input.itemName,
          category: input.category,
          brand: input.brand,
          colour: input.colour,
          description: input.description,
          location: input.locationName,
          zone_id: input.zoneId,
          latitude: input.latitude,
          longitude: input.longitude,
          event_time: new Date(input.eventDateTime).toISOString(),
          private_clues: input.privateClues,
          contact_preference: input.contactPreference,
          images: uploadedImgs,
        });
        const mapped = mapBackendItemToPublic(created);
        setLivePublicReports((prev) => [mapped, ...prev]);
        await backendApi.runInvestigation(created.id).catch(() => {});
        await refreshFromBackend();
        return mapped;
      } finally {
        setIsSubmitting(false);
      }
    }

    const newReport: ItemReport = {
      id: `rep-found-${Date.now()}`,
      caseCode: `FND-2026-${Math.floor(1000 + Math.random() * 8999)}`,
      type: 'found',
      itemName: input.itemName,
      category: input.category,
      brand: input.brand,
      colour: input.colour,
      description: input.description,
      images: input.images,
      eventDateTime: input.eventDateTime,
      locationName: input.locationName,
      zoneId: input.zoneId,
      coordinates: resolveZoneCoords(input.zoneId),
      privateClues: input.privateClues,
      contactPreference: input.contactPreference,
      status: 'searching',
      reporterId: input.reporterId,
      reporterName: input.reporterName,
      createdAt: new Date().toISOString(),
      isDemoData: true,
    };

    setReports((prev) => [newReport, ...prev]);
    setNotifications((prev) => [
      {
        id: `notif-${Date.now()}`,
        title: 'Found Report & Encrypted Clues Logged',
        message: `${newReport.itemName} (${newReport.caseCode}) saved. Private clues remain hidden from public search.`,
        type: 'security',
        timestamp: 'Just now',
        read: false,
        actionUrl: `/items/${newReport.id}`,
        isDemoData: true,
      },
      ...prev,
    ]);

    return toPublicReport(newReport);
  };

  const runBackendMatching = async (lostItemId?: string) => {
    if (!isLiveBackend) return;
    setIsSubmitting(true);
    try {
      await backendApi.runMatches(lostItemId ? { lost_item_id: lostItemId } : {});
      await refreshFromBackend();
    } finally {
      setIsSubmitting(false);
    }
  };

  const runLangGraphInvestigation = async (
    reportId: string,
    force = false
  ): Promise<BackendInvestigation | null> => {
    if (!isLiveBackend) return null;
    setIsSubmitting(true);
    try {
      const inv = await backendApi.runInvestigation(reportId, force);
      await refreshFromBackend();
      return inv;
    } finally {
      setIsSubmitting(false);
    }
  };

  const startBackendVerification = async (matchId: string) => {
    if (!isLiveBackend) return;
    setIsSubmitting(true);
    try {
      const res = await backendApi.startVerification(matchId);
      setMatches((prev) =>
        prev.map((m) =>
          m.id === matchId
            ? {
                ...m,
                verificationStatus: res.match_status,
                verificationQuestions: res.questions.map((q) => ({
                  id: q.id,
                  prompt: q.question,
                  hint: 'Derived from protected finder clues on server',
                  status: 'pending',
                })),
              }
            : m
        )
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const submitVerificationAnswers = async (
    matchId: string,
    answers: Record<string, string>,
    proofFileName?: string
  ): Promise<{
    passed: boolean;
    message: string;
    recoveryCode?: string;
    requiresAdminApproval?: boolean;
  }> => {
    const allFilled = Object.values(answers).every((val) => val.trim().length >= 2);
    if (!allFilled) {
      return {
        passed: false,
        message: 'Please provide responses to every verification prompt.',
      };
    }

    if (isLiveBackend) {
      setIsSubmitting(true);
      try {
        const formatted = Object.entries(answers).map(([question_id, answer]) => ({
          question_id,
          answer,
        }));
        const res = await backendApi.answerVerification(matchId, formatted);
        await refreshFromBackend();
        return {
          passed: res.result === 'passed',
          message: res.message,
          recoveryCode: res.recovery_code || undefined,
          requiresAdminApproval: Boolean(res.requires_admin_approval),
        };
      } finally {
        setIsSubmitting(false);
      }
    }

    const match = matches.find((m) => m.id === matchId);
    const lostItem = match ? reports.find((r) => r.id === match.lostItemId) : undefined;
    const zone = lostItem
      ? CAMPUS_ZONES.find((z) => z.id === lostItem.zoneId)
      : CAMPUS_ZONES[0];

    setMatches((prev) =>
      prev.map((m) => {
        if (m.id !== matchId) return m;
        return {
          ...m,
          verificationStatus: 'verified',
          verificationQuestions: m.verificationQuestions.map((q) => ({
            ...q,
            answered: true,
            submittedAnswer: answers[q.id],
            status: 'matched',
          })),
          timeline: [
            ...m.timeline,
            {
              id: `tl-ver-${Date.now()}`,
              timestamp: 'Just now',
              title: 'Ownership Challenge Submitted (Demo)',
              detail: proofFileName
                ? `Responses & proof "${proofFileName}" verified in demo simulation.`
                : 'Challenge responses matched simulated encrypted clues.',
              actor: 'Ownership Verification Agent (Demo)',
              type: 'verification',
            },
          ],
        };
      })
    );

    if (lostItem) {
      setReports((prev) =>
        prev.map((r) =>
          r.id === lostItem.id || r.id === match?.foundItemId
            ? { ...r, status: 'verifying' }
            : r
        )
      );

      setHandoffs((prev) => {
        if (prev.some((h) => h.matchId === matchId)) return prev;
        return [
          {
            id: `hand-${Date.now()}`,
            matchId,
            itemName: lostItem.itemName,
            pickupLocation: `${zone?.securityDeskName || 'Campus Security Desk'} — Locker A-07`,
            lockerCode: `FD-${Math.floor(100 + Math.random() * 899)}-${Math.floor(100 + Math.random() * 899)}`,
            scheduledWindow: 'Today, 15:00 – 19:00',
            status: 'ready_for_pickup',
            qrTokenPreview: `FINDORA-DEMO-PASS-${match?.caseId || 'VERIFIED'}`,
            chainOfCustody: [
              { step: 'Found Item Secured at Desk', timestamp: 'Logged', completed: true },
              { step: 'Owner Challenge Verified (Demo)', timestamp: 'Just now', completed: true },
              { step: 'Staged in Smart Locker A-07', timestamp: 'Just now', completed: true },
              { step: 'Final Pickup & Release', timestamp: 'Pending', completed: false },
            ],
            isDemoData: true,
          },
          ...prev,
        ];
      });
    }

    setNotifications((prev) => [
      {
        id: `notif-ver-${Date.now()}`,
        title: 'Ownership Verified — Handoff Staged (Demo)',
        message: `Your claim for ${lostItem?.itemName || matchId} passed simulated clue verification.`,
        type: 'recovery',
        timestamp: 'Just now',
        read: false,
        actionUrl: '/recovery',
        isDemoData: true,
      },
      ...prev,
    ]);

    return {
      passed: true,
      message: 'Verification passed in Demo Mode. Recovery handoff pass has been staged.',
    };
  };

  const completeHandoff = async (handoffId: string, recoveryCode?: string) => {
    const target = handoffs.find((h) => h.id === handoffId);
    if (isLiveBackend && target && recoveryCode) {
      setIsSubmitting(true);
      try {
        await backendApi.confirmRecovery(target.matchId, recoveryCode);
        await refreshFromBackend();
        return;
      } finally {
        setIsSubmitting(false);
      }
    }

    setHandoffs((prev) =>
      prev.map((h) =>
        h.id === handoffId
          ? {
              ...h,
              status: 'completed',
              chainOfCustody: h.chainOfCustody.map((c) => ({
                ...c,
                completed: true,
                timestamp: c.timestamp === 'Pending' ? 'Completed just now' : c.timestamp,
              })),
            }
          : h
      )
    );

    if (target) {
      const match = matches.find((m) => m.id === target.matchId);
      if (match) {
        setReports((prev) =>
          prev.map((r) =>
            r.id === match.lostItemId || r.id === match.foundItemId
              ? { ...r, status: 'recovered' }
              : r
          )
        );
      }
    }
  };

  const markNotificationRead = async (id: string) => {
    if (isLiveBackend) {
      await backendApi.markNotificationRead(id).catch(() => {});
    }
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
  };

  const markAllNotificationsRead = async () => {
    if (isLiveBackend) {
      await Promise.all(
        notifications.filter((n) => !n.read).map((n) => backendApi.markNotificationRead(n.id))
      ).catch(() => {});
    }
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  return (
    <AppDataContext.Provider
      value={{
        publicReports,
        getOwnReportById,
        getPublicReportById,
        matches,
        notifications,
        handoffs,
        agents: SIX_AI_AGENTS,
        investigations,
        zones: CAMPUS_ZONES,
        unreadCount,
        isLiveBackend,
        isLoadingData,
        isSubmitting,
        dataError,
        refreshFromBackend,
        createLostReport,
        createFoundReport,
        runBackendMatching,
        runLangGraphInvestigation,
        startBackendVerification,
        submitVerificationAnswers,
        completeHandoff,
        markNotificationRead,
        markAllNotificationsRead,
      }}
    >
      {children}
    </AppDataContext.Provider>
  );
};

export function useAppData() {
  const ctx = useContext(AppDataContext);
  if (!ctx) throw new Error('useAppData must be used within AppDataProvider');
  return ctx;
}
