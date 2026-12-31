/**
 * Client for `/api/admin/push` — Admin Push Notification Studio and history.
 */
import { apiPath, getJson, postJson } from './http';

export type ApiAdminPushAudience = 'cohorts' | 'all';

export interface ApiAdminPushDeliveryStatus {
  ios: {
    configured: boolean;
    sandbox: boolean;
    bundleId: string;
  };
  android: {
    configured: boolean;
  };
}

export interface ApiAdminPushCohort {
  id: string;
  name: string;
  timezone: string;
  /** Null, here and below: fewer than five, or it would give away fewer than five. */
  people: number | null;
  reachablePeople: number | null;
  totalDevices: number | null;
  iosDevices: number | null;
  androidDevices: number | null;
  talks: Array<{
    id: string;
    title: string;
    speaker: string | null;
    startsAt: string;
    endsAt: string;
  }>;
}

export interface ApiAdminPushSendRecord {
  id: string;
  requestId: string;
  audience: ApiAdminPushAudience;
  groupIds: string[];
  cohortNames: string[];
  groupMomentId: string | null;
  momentTitle: string | null;
  title: string;
  body: string;
  deepLinkPath: string;
  /** "unfinished": begun, and nobody knows how far it went. It is not sent again. */
  state: 'sent' | 'none' | 'unfinished';
  targetedProfiles: number | null;
  targetedDevices: number | null;
  deliveredDevices: number | null;
  failedDevices: number | null;
  prunedDevices: number | null;
  /** People for whom it was night, or who are let alone for now. Never which. */
  notSentNow: number | null;
  createdAt: string;
}

export interface ApiAdminPushOverview {
  delivery: ApiAdminPushDeliveryStatus;
  cohortsOn: boolean;
  totals: {
    totalDevices: number | null;
    iosDevices: number | null;
    androidDevices: number | null;
    reachablePeople: number | null;
  };
  myDevices: {
    total: number;
    ios: number;
    android: number;
  };
  cohorts: ApiAdminPushCohort[];
  recent: ApiAdminPushSendRecord[];
}

export interface ApiAdminPushPreview {
  /** Fewer than five people: nothing can be sent. */
  tooFew: boolean;
  targetedProfiles: number | null;
  targetedDevices: number | null;
  iosDevices: number | null;
  androidDevices: number | null;
  notSentNow: number | null;
  deliverableDevices: number | null;
}

export interface SendAdminPushPayload {
  requestId: string;
  audience: ApiAdminPushAudience;
  groupIds?: string[];
  groupMomentId?: string | null;
  title: string;
  body: string;
  deepLinkPath?: string;
}

export interface ApiAdminPushSendResult {
  duplicate: boolean;
  send: ApiAdminPushSendRecord;
}

export interface ApiAdminPushSelfTestResult {
  targetedDevices: number;
  deliveredDevices: number;
  failedDevices: number;
  prunedDevices: number;
}

export async function fetchAdminPushOverview(signal?: AbortSignal): Promise<ApiAdminPushOverview> {
  return getJson<ApiAdminPushOverview>(apiPath('/admin/push'), 'Push status was not loaded', signal);
}

export async function previewAdminPushAudience(
  payload: { audience: ApiAdminPushAudience; groupIds?: string[] },
  signal?: AbortSignal,
): Promise<ApiAdminPushPreview> {
  return postJson<ApiAdminPushPreview>(apiPath('/admin/push/preview'), payload, 'Reach preview was not loaded', signal);
}

export async function sendAdminPush(payload: SendAdminPushPayload): Promise<ApiAdminPushSendResult> {
  return postJson<ApiAdminPushSendResult>(apiPath('/admin/push/send'), payload, 'Push notification was not sent');
}

export async function sendAdminSelfTestPush(payload: {
  title?: string;
  body?: string;
  deepLinkPath?: string;
}): Promise<ApiAdminPushSelfTestResult> {
  return postJson<ApiAdminPushSelfTestResult>(
    apiPath('/admin/push/test-self'),
    payload,
    'Test notification was not sent',
  );
}
