/**
 * Client for `/api/devices/push` — app-wide mobile push-token registration.
 * Independent of `WAKA_PEOPLE`; works for all signed-in human mobile sessions.
 */
import { ApiError, apiPath, getJson, requestVoid } from './http';

export interface PushDevicePayload {
  installation: string;
  platform: 'ios' | 'android';
  token: string;
  /** UTC minute of the day at which it is 22:00 locally (0..1439). */
  night: number;
  locale: 'en-US' | 'ko-KR';
}

export interface ApiPushAvailability {
  available: boolean;
  offer: boolean;
  peopleEnabled: boolean;
  registeredDevices: number;
}

/** "off": this server cannot reach this kind of phone, or has no such place. */
export async function fetchPushAvailability(platform: PushDevicePayload['platform']): Promise<ApiPushAvailability | 'off'> {
  try {
    const res = await getJson<Partial<ApiPushAvailability>>(
      `${apiPath('/devices/push')}?platform=${platform}`,
      'Push availability could not be checked',
    );
    if (res.available !== true) return 'off';
    return {
      available: true,
      offer: Boolean(res.offer),
      peopleEnabled: Boolean(res.peopleEnabled),
      registeredDevices: Number(res.registeredDevices ?? 0),
    };
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return 'off';
    return { available: false, offer: false, peopleEnabled: false, registeredDevices: 0 };
  }
}

export async function registerPushDevice(device: PushDevicePayload): Promise<void> {
  await requestVoid(apiPath('/devices/push'), 'PUT', device, 'This phone was not registered for notifications');
}

export async function unregisterPushDevice(installation: string): Promise<void> {
  await requestVoid(apiPath('/devices/push'), 'DELETE', { installation }, 'This phone was not removed from notifications');
}
