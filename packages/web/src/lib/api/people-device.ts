/** This phone, as `/api/people` knows it. The server ties it to the session, so
 * signing out takes it away. The other people's calls belong to their own file. */
import { ApiError, apiPath, getJson, requestVoid } from './http';

export interface PhoneToTell { installation: string; platform: 'ios' | 'android'; token: string; /** The UTC minute of the day at which it is 22:00 here. */ night: number }
export const tellThisPhone = (phone: PhoneToTell) => requestVoid(apiPath('/people/device'), 'PUT', phone, 'This phone was not registered');
export const forgetThisPhone = (installation: string) => requestVoid(apiPath('/people/device'), 'DELETE', { installation }, 'This phone was not forgotten');

/** Whether there is anybody they could hear from: somebody else, here, in a
 * talk of theirs. "off": this server has no people yet, so nobody asks again. */
export async function anybodyToHearFrom(): Promise<boolean | 'off'> {
  try {
    const { chats } = await getJson<{ chats?: Array<{ over?: boolean; people?: Array<{ here?: boolean }> }> }>(apiPath('/people'), 'People were not read');
    return (chats ?? []).some(chat => !chat.over && (chat.people ?? []).some(one => one.here !== false));
  } catch (error) { return error instanceof ApiError && error.status === 404 ? 'off' : false; }
}
