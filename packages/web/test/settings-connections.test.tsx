// @vitest-environment jsdom
/** WHAT THIS MOCKS, AND WHY (gate G6): `fetch` supplies the session HTTP boundary, so the real sessions client, confirmation and exact revocation request run without ending any real credential. */
/** Real session HTTP boundary: revoke exact credentials while retaining every memory owner. */
import {act} from 'react';import {createRoot,type Root} from 'react-dom/client';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {SettingsPanel} from '../src/components/SettingsPanel';
let host:HTMLDivElement,root:Root,failRead=false,failDelete=false;
let rows:any[],requests:Array<{path:string;method:string}>;
const button=(name:string)=>[...host.querySelectorAll<HTMLButtonElement>('button')].find(b=>(b.getAttribute('aria-label')??b.textContent)?.trim().startsWith(name))!;
const props={locale:'en-US' as const,email:'owner@example.test',name:'Owner',onName:()=>{},onLocale:()=>{},nameBusy:false,localeBusy:false,failed:false,onSignOut:()=>{},onDeleteAccount:async()=>{},onClose:()=>{}};
beforeEach(()=>{globalThis.IS_REACT_ACT_ENVIRONMENT=true;host=document.createElement('div');document.body.append(host);root=createRoot(host);requests=[];failRead=false;failDelete=false;
 rows=[['browser','human','Current browser',true],['legacy-one','agent','Work laptop',false],['legacy-two','agent','Other laptop',false]].map(([id,type,deviceLabel,current])=>({id,current,deviceLabel,profile:{id:`profile-${id}`,name:`Secret ${id}`,type},createdAt:'2026-01-01T00:00:00Z',lastSeenAt:'2026-10-01T00:00:00Z',expiresAt:'2099-01-01T00:00:00Z'}));
 vi.stubGlobal('fetch',vi.fn(async(input,init)=>{const path=String(input),method=init?.method??'GET';requests.push({path,method});if(method==='GET'&&failRead||method==='DELETE'&&failDelete)return Response.json({error:'Offline'},{status:500});return Response.json(method==='GET'?{sessions:rows}:{id:path.split('/').at(-1),endedCurrent:false});}));
});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();vi.unstubAllGlobals();});
/* 2026-12-28 (founder: "it's not consistent"): the row itself asks, and the word is Sign out, as the question says; it was a "Disconnect" at the row's end. */
/* Signed-in devices sits on the Account page (founder, 2026-11-27: "use more progressive disclosure"). */
async function open(){await act(async()=>root.render(<SettingsPanel {...props}/>));await act(async()=>host.querySelector<HTMLButtonElement>('button[data-settings-target="account"]')!.click());await act(async()=>button('Signed-in devices').click());}
it('lists devices from retained credentials without selecting or managing profiles',async()=>{
 await open();expect(host.textContent).toContain('Work laptop');expect(host.textContent).toContain('Other laptop');expect(host.textContent).not.toMatch(/Secret|Agent profiles|Set up MCP/);expect(host.querySelectorAll('[data-session]')).toHaveLength(2);
});
it('requires confirmation and disconnects only one device without profile writes',async()=>{
 await open();await act(async()=>button('Work laptop').click());expect(requests.filter(r=>r.method==='DELETE')).toEqual([]);
 await act(async()=>button('Sign out Work laptop').click());expect(requests.filter(r=>r.method==='DELETE')).toEqual([{path:'/api/sessions/legacy-one',method:'DELETE'}]);expect(host.textContent).toContain('Other laptop');expect(requests.some(r=>r.path.includes('/profiles'))).toBe(false);
});
it('keeps failed revocation recoverable and its credential on screen',async()=>{
 await open();failDelete=true;await act(async()=>button('Work laptop').click());await act(async()=>button('Sign out Work laptop').click());expect(host.textContent).toContain('Work laptop');expect(host.querySelector('[role="alert"]')).not.toBeNull();
 failDelete=false;await act(async()=>button('Sign out Work laptop').click());expect(host.querySelectorAll('[data-session]')).toHaveLength(1);
});
/* 2026-12-27 (desktop audit, SET-02): the standing "Refresh" word is gone; the page reads on open, and a failed read carries Try again in its own line. */
it('distinguishes failure from empty and reads again from the trouble line',async()=>{
 failRead=true;await open();expect(host.querySelector('[role="alert"]')).not.toBeNull();expect(button('Refresh')).toBeUndefined();failRead=false;rows=[];await act(async()=>host.querySelector<HTMLButtonElement>('[role="alert"] button')!.click());expect(host.querySelector('[role="alert"]')).toBeNull();expect(host.querySelectorAll('[data-session]')).toHaveLength(0);
});
/* Craft audit, 2026-11-26: thirty identical cards, no marker for the device in hand and no way out of them but one press each. */
it('puts this device first and signs every other one out after one confirmation',async()=>{
 await open();const first=host.querySelector('.waka-settings-list > .waka-settings-row');expect(first?.textContent).toContain('Current browser');expect(first?.textContent).toContain('This device');
 expect(first!.compareDocumentPosition(host.querySelector('[data-session]')!)&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
 await act(async()=>button('Sign out everywhere else').click());expect(requests.filter(r=>r.method==='DELETE')).toEqual([]);
 await act(async()=>button('Sign them out').click());
 expect(requests.filter(r=>r.method==='DELETE').map(r=>r.path)).toEqual(['/api/sessions/legacy-one','/api/sessions/legacy-two']);
 expect(host.querySelectorAll('[data-session]')).toHaveLength(0);expect(host.textContent).toContain('Signed out of every other device.');expect(requests.some(r=>r.path.endsWith('/browser')&&r.method==='DELETE')).toBe(false);
});
