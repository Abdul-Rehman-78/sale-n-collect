import { describe, it, expect, vi } from 'vitest';
import type { MailboxAccount } from './types';
import { isDemoMailbox } from './types';
const calls=vi.hoisted(()=>({gmail:vi.fn(()=>{throw new Error('Provider access forbidden for fixtures');}),imap:vi.fn(()=>{throw new Error('IMAP access forbidden for fixtures');}),db:vi.fn(()=>{throw new Error('Unexpected database access');})}));
vi.mock('@/lib/email-center/oauth/access',()=>({getGmailAccess:calls.gmail}));
vi.mock('imapflow',()=>({ImapFlow:calls.imap}));
vi.mock('./server',()=>({mailboxDb:calls.db,check:vi.fn()}));
import { syncAccount, markProviderRead } from './providers';
const demo={connectionKey:'demo:mailbox-ui:owner',provider:'imap',id:'demo'} as MailboxAccount;
describe('demo mailbox isolation',()=>{
 it('only recognizes the fixture namespace',()=>{expect(isDemoMailbox(demo)).toBe(true);expect(isDemoMailbox({connectionKey:null})).toBe(false);expect(isDemoMailbox({connectionKey:'imap_mailbox:real-account'})).toBe(false);});
 it('refreshes fixture mail without loading credentials, taking sync leases, or contacting a provider',async()=>{await expect(syncAccount(demo)).resolves.toBeUndefined();expect(calls.gmail).not.toHaveBeenCalled();expect(calls.imap).not.toHaveBeenCalled();expect(calls.db).not.toHaveBeenCalled();});
 it('marks fixture messages read locally without contacting IMAP or Gmail',async()=>{await expect(markProviderRead(demo,'demo:0:0')).resolves.toBeUndefined();expect(calls.gmail).not.toHaveBeenCalled();expect(calls.imap).not.toHaveBeenCalled();expect(calls.db).not.toHaveBeenCalled();});
});
