/**
 * Orbit Snap Alpha 1.8 — Optional Config-Gated Google Auth & Private Firebase Cloud Backup/Restore.
 *
 * Design guarantees:
 * 1. Instant offline guest play by default (never blocks launch or gameplay).
 * 2. Strictly gated by Firebase/Google configuration: when unconfigured, surfaces an honest
 *    `local_only` state, keeps native Credential Manager inactive, and NEVER fabricates login or sync.
 * 3. Native Android Credential Manager Google ID bridge (`OrbitSnapGoogleAuthPlugin` via Capacitor
 *    `registerPlugin('OrbitSnapGoogleAuth')`) wired directly into `FirebaseConfigGatedAdapter`.
 * 4. Owner-only isolation (`ownerUid === signedInUser.uid`) + strict NO cross-account restore/overwrite.
 * 5. Firestore stale-write protection: optimistic concurrency preconditions (`currentDocument.exists=false`
 *    or `currentDocument.updateTime=...`) plus server-side monotonic revision (`revision > resource.data.revision`).
 * 6. Explicit conflict resolution with atomic rollback (NEVER merges or stacks shards/currencies).
 */
import { Capacitor, registerPlugin } from '@capacitor/core';
import { resolveCloudConfig, type CloudConfigStatus, type FirebaseCloudConfig } from './cloudConfig';
import {
  buildCloudEnvelope,
  detectSaveConflict,
  validateCloudEnvelope,
  type CloudSaveEnvelopeV1,
  type SaveConflictReport,
} from './cloudSnapshot';
import { clearRollbackSnapshot, sanitizeStats, writeRollbackSnapshot } from './storage';
import type { PersistentStats } from './types';

export interface OrbitSnapGoogleAuthNativePlugin {
  isAvailable(): Promise<{ available: boolean; provider: string }>;
  signIn(options: {
    webClientId: string;
    filterByAuthorizedAccounts?: boolean;
    nonce?: string;
  }): Promise<{
    idToken: string;
    displayName?: string | null;
    googleId?: string | null;
  }>;
  storeSession?(options:{data:string}):Promise<void>;
  loadSession?():Promise<{data?:string}>;
  clearSession?():Promise<void>;
  signOut(): Promise<{ ok: boolean }>;
}

/** Native Capacitor plugin registered in Android MainActivity.java (`OrbitSnapGoogleAuthPlugin`) */
const NativeOrbitSnapGoogleAuth = registerPlugin<OrbitSnapGoogleAuthNativePlugin>(
  'OrbitSnapGoogleAuth'
);

export interface CloudAuthUser {
  readonly uid: string;
  readonly provider: 'google';
  readonly displayName: string | null;
  readonly idToken: string;
}

export interface CloudAuthProvider {
  isConfigured(): boolean;
  getCurrentUser(): CloudAuthUser | null;
  signInWithGoogle(): Promise<{ ok: true; user: CloudAuthUser } | { ok: false; reason: string }>;
  signOut(): Promise<void>;
}

export interface CloudReadResultOk {
  readonly ok: true;
  readonly raw: unknown | null;
  readonly updateTime?: string | null;
  readonly remoteRevision?: number | null;
}

export type CloudReadResult = CloudReadResultOk | { readonly ok: false; readonly reason: string };

export interface CloudWriteOptions {
  readonly targetUid?: string;
  /** True on initial backup creation — fails with STALE_WRITE if a cloud doc was created concurrently */
  readonly createOnly?: boolean;
  /** Firestore document updateTime precondition for optimistic concurrency */
  readonly expectedUpdateTime?: string | null;
  /** Expected remote revision prior to this write (stale-write protection) */
  readonly expectedRemoteRevision?: number | null;
}

export type CloudWriteResult =
  | { readonly ok: true; readonly updateTime?: string | null }
  | {
      readonly ok: false;
      readonly code?: 'STALE_WRITE' | 'PERMISSION_DENIED' | 'ERROR';
      readonly reason: string;
    };

export interface CloudSaveStore {
  /** Reads the private save document strictly owned by `user.uid` */
  readPrivateSave(user: CloudAuthUser, targetUid?: string): Promise<CloudReadResult>;
  /** Writes a validated versioned snapshot strictly to `/playerSaves/{user.uid}` with stale-write preconditions */
  writePrivateSave(
    user: CloudAuthUser,
    envelope: CloudSaveEnvelopeV1,
    options?: CloudWriteOptions
  ): Promise<CloudWriteResult>;
}

export type CloudStatusMode = 'local_only' | 'signed_out' | 'signed_in' | 'syncing';

export interface CloudSyncState {
  mode: CloudStatusMode;
  configured: boolean;
  missingKeys: readonly string[];
  user: { uid: string; displayName: string | null } | null;
  lastSyncedAt: string | null;
  lastMessage: string;
  pendingConflict: {
    ownerUid: string;
    report: SaveConflictReport;
    cloudEnvelope: CloudSaveEnvelopeV1;
    remoteUpdateTime: string | null;
    remoteRevision: number;
  } | null;
}

export type ConflictResolutionChoice = 'use_cloud' | 'keep_local' | 'cancel';

export interface FirebaseAdapterDeps {
  isNativePlatform?: () => boolean;
  nativePlugin?: OrbitSnapGoogleAuthNativePlugin;
  fetchImpl?: typeof fetch;
}

/**
 * Config-gated Google Auth + Firestore REST adapter.
 * - On native Android (when configured): calls compiled `OrbitSnapGoogleAuthPlugin` (AndroidX Credential Manager + Google ID)
 *   and exchanges the Google ID token with Firebase Identity Toolkit (`accounts:signInWithIdp`).
 * - On Web (when configured): uses host Google Identity Services bridge if installed.
 * - When unconfigured: stays strictly inactive (`isConfigured() === false`) and never invokes native auth or network.
 */
interface NativeSession {
  project:string; uid:string; name:string|null; refresh:string; token:string; expires:number;
}
export class FirebaseConfigGatedAdapter implements CloudAuthProvider, CloudSaveStore {
  private readonly status: CloudConfigStatus;
  private readonly isNativePlatformFn: () => boolean;
  private readonly nativePlugin: OrbitSnapGoogleAuthNativePlugin;
  private readonly fetchImpl: typeof fetch;
  private currentUser: CloudAuthUser | null = null;
  private generation=0;
  private session: NativeSession|null=null;
  private renewal:Promise<void>|null=null;
  public sessionNotice='';
  private async persistSession(value:NativeSession){
    this.session=value;
    try{
      if(!this.nativePlugin.storeSession)throw Error();
      await this.nativePlugin.storeSession({data:JSON.stringify(value)});
      this.sessionNotice='';
    }catch{this.sessionNotice='Signed in for this session only. Device storage unavailable.'}
  }

  public restoreSession():Promise<void>{
    if(!this.isConfigured()||!this.isNativePlatformFn()||!this.nativePlugin.loadSession)return Promise.resolve();
    if(this.renewal)return this.renewal;
    const generation=this.generation;
    const work=this.resumeNative(generation).finally(()=>{if(this.renewal===work)this.renewal=null});
    this.renewal=work;
    return work;
  }
  private async resumeNative(generation:number){
    const cfg=this.status.config!;
    try{
      let saved=this.session;
      if(!saved){
        const {data}=await this.nativePlugin.loadSession!();
        if(!data||this.generation!==generation)return;
        const item=JSON.parse(data) as NativeSession;
        if(item.project!==cfg.projectId || !item.uid || !item.token || !item.refresh ||
          !Number.isFinite(item.expires))throw Error();
        saved=item;
        this.session=saved;
      }
      if(saved.expires<=Date.now()+300000){
        const controller=new AbortController();
        const timer=setTimeout(()=>controller.abort(),6000);
        try{
          const resp=await this.fetchImpl('https://securetoken.googleapis.com/v1/token?key='+encodeURIComponent(cfg.apiKey),{
            method:'POST',redirect:'error',credentials:'omit',signal:controller.signal,
            headers:{'Content-Type':'application/x-www-form-urlencoded'},
            body:new URLSearchParams({grant_type:'refresh_token',refresh_token:saved.refresh}).toString()
          });
          const data=await resp.json();
          if(this.generation!==generation)return;
          if(!resp.ok && ['TOKEN_EXPIRED','USER_DISABLED','USER_NOT_FOUND','INVALID_REFRESH_TOKEN','INVALID_GRANT'].includes(data.error?.message)){
            this.currentUser=null;
            this.session=null;
            this.sessionNotice='Google session expired. Sign in again before playing for rankings.';
            await this.nativePlugin.clearSession?.();
            return;
          }
          if(!resp.ok || data.user_id!==saved.uid || !data.id_token || !(Number(data.expires_in)>0))throw Error();
          saved={...saved,token:data.id_token,refresh:data.refresh_token||saved.refresh,expires:Date.now()+Number(data.expires_in)*1000};
          await this.persistSession(saved);
        }finally{clearTimeout(timer)}
      }
      if(generation!==this.generation)return;
      // Preserve object identity for an in-progress ranked run during token rotation.
      if(this.currentUser?.uid===saved.uid)Object.assign(this.currentUser,{idToken:saved.token});
      else this.currentUser={uid:saved.uid,provider:'google',displayName:saved.name,idToken:saved.token};
    }catch{
      if(generation!==this.generation)return;
      if(this.session && this.session.expires>Date.now()){
        const v=this.session;
        if(!this.currentUser)this.currentUser={uid:v.uid,provider:'google',displayName:v.name,idToken:v.token};
        return;
      }
      this.currentUser=null;
      this.sessionNotice='Could not reconnect. Scores stay local until Google reconnects.';
    }
  }

  constructor(status?: CloudConfigStatus, deps: FirebaseAdapterDeps = {}) {
    this.status = status ?? resolveCloudConfig();
    this.isNativePlatformFn = deps.isNativePlatform ?? (() => Capacitor.isNativePlatform());
    this.nativePlugin = deps.nativePlugin ?? NativeOrbitSnapGoogleAuth;
    this.fetchImpl = deps.fetchImpl ?? ((...args) => fetch(...args));
  }

  public isConfigured(): boolean {
    return this.status.configured && this.status.config !== null;
  }

  public getConfigStatus(): CloudConfigStatus {
    return this.status;
  }

  public getCurrentUser(): CloudAuthUser | null {
    return this.currentUser;
  }

  public async signInWithGoogle(): Promise<
    { ok: true; user: CloudAuthUser } | { ok: false; reason: string }
  > {
    if (!this.status.configured || !this.status.config) {
      return {
        ok: false,
        reason: 'Cloud backup is not configured in this local build (local-only saves active).',
      };
    }

    const cfg: FirebaseCloudConfig = this.status.config;

    try {
      // 1. Native Android Credential Manager Google ID bridge (`OrbitSnapGoogleAuthPlugin`)
      if (this.isNativePlatformFn()) {
        const res = await this.nativePlugin.signIn({
          webClientId: cfg.googleWebClientId,
          filterByAuthorizedAccounts: false,
        });
        const googleIdToken = res?.idToken?.trim();
        if (!googleIdToken) {
          return { ok: false, reason: 'Google sign-in returned no ID token' };
        }
        return await this.exchangeGoogleTokenWithFirebase(
          cfg,
          googleIdToken,
          res.displayName ?? null
        );
      }

      // 2. Web Google Identity Services bridge (if loaded by configured web host)
      const gsi =
        typeof window !== 'undefined'
          ? (
              window as unknown as {
                orbitSnapGoogleIdTokenProvider?: (clientId: string) => Promise<string | null>;
              }
            ).orbitSnapGoogleIdTokenProvider
          : undefined;
      if (typeof gsi === 'function') {
        const googleIdToken = await gsi(cfg.googleWebClientId);
        if (!googleIdToken) return { ok: false, reason: 'Google sign-in cancelled' };
        return await this.exchangeGoogleTokenWithFirebase(cfg, googleIdToken, null);
      }

      return {
        ok: false,
        reason:
          'Google Sign-In web bridge not initialized on this browser host (native Android Credential Manager is active on Android builds when configured).',
      };
    } catch (err) {
      return {
        ok: false,
        reason: err instanceof Error ? err.message : 'Google sign-in failed',
      };
    }
  }

  private async exchangeGoogleTokenWithFirebase(
    cfg: FirebaseCloudConfig,
    googleIdToken: string,
    fallbackName: string | null
  ): Promise<{ ok: true; user: CloudAuthUser } | { ok: false; reason: string }> {
    const resp = await this.fetchImpl(
      `https://identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=${encodeURIComponent(cfg.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          postBody: `id_token=${encodeURIComponent(googleIdToken)}&providerId=google.com`,
          requestUri:
            typeof window !== 'undefined' && window.location?.origin
              ? window.location.origin
              : 'https://localhost',
          returnIdpCredential: true,
          returnSecureToken: true,
        }),
      }
    );
    if (!resp.ok) {
      return { ok: false, reason: `Firebase auth rejected sign-in (HTTP ${resp.status})` };
    }
    const data = (await resp.json()) as {
      refreshToken?: string; expiresIn?: string;
      localId?: string;
      idToken?: string;
      displayName?: string;
    };
    if (!data.localId || !data.idToken) {
      return { ok: false, reason: 'Firebase auth response missing uid or idToken' };
    }
    this.generation++;
    this.sessionNotice='';
    this.session=null;
    if(this.isNativePlatformFn() && this.nativePlugin.storeSession){
      await this.nativePlugin.clearSession?.();
      if(data.refreshToken){
        await this.persistSession({project:cfg.projectId,uid:data.localId,name:data.displayName??fallbackName,
          token:data.idToken,refresh:data.refreshToken,expires:Date.now()+(Number(data.expiresIn)||3600)*1000});
      }else this.sessionNotice='Sign-in will last for this session only.';
    }
    this.currentUser = {
      uid: data.localId,
      provider: 'google',
      displayName: data.displayName ?? fallbackName,
      idToken: data.idToken,
    };
    return { ok: true, user: this.currentUser };
  }

  public async signOut(): Promise<void> {
    this.generation++;
    this.session=null;
    this.sessionNotice='';
    this.currentUser = null;
    if(this.isNativePlatformFn())await this.nativePlugin.clearSession?.();
    if (this.status.configured && this.isNativePlatformFn()) {
      try {
        await this.nativePlugin.signOut();
      } catch {
        // Non-fatal: app session already cleared
      }
    }
  }

  public async readPrivateSave(
    user: CloudAuthUser,
    targetUid = user.uid
  ): Promise<CloudReadResult> {
    if (!this.status.configured || !this.status.config) {
      return { ok: false, reason: 'Cloud backup not configured' };
    }
    if (targetUid !== user.uid) {
      return { ok: false, reason: 'PERMISSION_DENIED: cross-user read blocked' };
    }
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(this.status.config.projectId)}/databases/(default)/documents/playerSaves/${encodeURIComponent(user.uid)}`;
    try {
      const resp = await this.fetchImpl(url, {
        method: 'GET',
        headers: { Authorization: `Bearer ${user.idToken}` },
      });
      if (resp.status === 404) {
        return { ok: true, raw: null, updateTime: null, remoteRevision: null };
      }
      if (!resp.ok) return { ok: false, reason: `Cloud read failed (HTTP ${resp.status})` };
      const doc = (await resp.json()) as {
        updateTime?: string;
        fields?: {
          envelopeJson?: { stringValue?: string };
          revision?: { integerValue?: string };
        };
      };
      const jsonStr = doc.fields?.envelopeJson?.stringValue;
      if (!jsonStr) {
        return { ok: true, raw: null, updateTime: doc.updateTime ?? null, remoteRevision: null };
      }
      const revNum = doc.fields?.revision?.integerValue
        ? Number.parseInt(doc.fields.revision.integerValue, 10)
        : null;
      return {
        ok: true,
        raw: JSON.parse(jsonStr),
        updateTime: doc.updateTime ?? null,
        remoteRevision: Number.isFinite(revNum) ? revNum : null,
      };
    } catch (err) {
      return {
        ok: false,
        reason:
          err instanceof Error
            ? `Cloud read network/parse error: ${err.message}`
            : 'Cloud read failed due to network error',
      };
    }
  }

  public async writePrivateSave(
    user: CloudAuthUser,
    envelope: CloudSaveEnvelopeV1,
    options: CloudWriteOptions = {}
  ): Promise<CloudWriteResult> {
    const targetUid = options.targetUid ?? user.uid;
    if (!this.status.configured || !this.status.config) {
      return { ok: false, code: 'ERROR', reason: 'Cloud backup not configured' };
    }
    if (targetUid !== user.uid || envelope.ownerUid !== user.uid) {
      return { ok: false, code: 'PERMISSION_DENIED', reason: 'PERMISSION_DENIED: cross-user write blocked' };
    }

    // Firestore REST optimistic concurrency preconditions (stale-write protection)
    const params = new URLSearchParams();
    if (options.createOnly) {
      params.set('currentDocument.exists', 'false');
    } else if (options.expectedUpdateTime) {
      params.set('currentDocument.updateTime', options.expectedUpdateTime);
    }

    const baseUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(this.status.config.projectId)}/databases/(default)/documents/playerSaves/${encodeURIComponent(user.uid)}`;
    const url = params.toString() ? `${baseUrl}?${params.toString()}` : baseUrl;

    try {
      const resp = await this.fetchImpl(url, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${user.idToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          fields: {
            schemaVersion: { integerValue: String(envelope.schemaVersion) },
            ownerUid: { stringValue: envelope.ownerUid },
            profileId: { stringValue: envelope.profileId },
            revision: { integerValue: String(envelope.revision) },
            updatedAt: { stringValue: envelope.updatedAt },
            checksum: { stringValue: envelope.checksum },
            envelopeJson: { stringValue: JSON.stringify(envelope) },
          },
        }),
      });
      if (resp.status === 409 || resp.status === 412) {
        return {
          ok: false,
          code: 'STALE_WRITE',
          reason:
            'Cloud backup changed on another device (stale write blocked). Check cloud sync again to choose a save.',
        };
      }
      if (resp.status === 403) {
        return {
          ok: false,
          code: 'PERMISSION_DENIED',
          reason: 'Firestore rules rejected write (owner or monotonic revision check failed).',
        };
      }
      if (!resp.ok) {
        return { ok: false, code: 'ERROR', reason: `Cloud write failed (HTTP ${resp.status})` };
      }
      let nextUpdateTime: string | null = null;
      try {
        const body = (await resp.json()) as { updateTime?: string };
        nextUpdateTime = body.updateTime ?? null;
      } catch {
        nextUpdateTime = null;
      }
      return { ok: true, updateTime: nextUpdateTime };
    } catch (err) {
      return {
        ok: false,
        code: 'ERROR',
        reason:
          err instanceof Error
            ? `Cloud write network error: ${err.message}`
            : 'Cloud write failed due to network error',
      };
    }
  }
}

interface StoredCloudDoc {
  rawJson: string;
  ownerUid: string;
  revision: number;
  updateTime: string;
}

/**
 * In-memory owner-enforced cloud backend test double for isolated two-client local QA tests.
 * Enforces the EXACT same rules as `firebase/firestore.rules` + Firestore REST preconditions:
 * - Strict owner-only reads & writes (`request.auth.uid == uid && ownerUid == uid`)
 * - Strictly monotonic revision (`request.resource.data.revision > resource.data.revision`)
 * - Optimistic concurrency (`createOnly`, `expectedUpdateTime`, `expectedRemoteRevision`)
 */
export class InMemoryCloudBackend {
  private readonly docs = new Map<string, StoredCloudDoc>();
  private writeCounter = 0;
  public failNextRead = false;
  public failNextWrite = false;

  public readAs(user: CloudAuthUser, targetUid = user.uid): CloudReadResult {
    if (this.failNextRead) {
      this.failNextRead = false;
      return { ok: false, reason: 'Simulated cloud read network error' };
    }
    if (!user.uid || targetUid !== user.uid) {
      return { ok: false, reason: 'PERMISSION_DENIED: owner-only rule rejected read' };
    }
    const existing = this.docs.get(targetUid);
    if (!existing) {
      return { ok: true, raw: null, updateTime: null, remoteRevision: null };
    }
    if (existing.ownerUid !== user.uid) {
      return { ok: false, reason: 'PERMISSION_DENIED: document owner mismatch' };
    }
    return {
      ok: true,
      raw: JSON.parse(existing.rawJson),
      updateTime: existing.updateTime,
      remoteRevision: existing.revision,
    };
  }

  public writeAs(
    user: CloudAuthUser,
    envelope: CloudSaveEnvelopeV1,
    options: CloudWriteOptions = {}
  ): CloudWriteResult {
    const targetUid = options.targetUid ?? user.uid;
    if (this.failNextWrite) {
      this.failNextWrite = false;
      return { ok: false, code: 'ERROR', reason: 'Simulated cloud write network error' };
    }
    if (!user.uid || targetUid !== user.uid || envelope.ownerUid !== user.uid) {
      return {
        ok: false,
        code: 'PERMISSION_DENIED',
        reason: 'PERMISSION_DENIED: owner-only rule rejected write',
      };
    }

    const existing = this.docs.get(targetUid);
    if (options.createOnly && existing) {
      return {
        ok: false,
        code: 'STALE_WRITE',
        reason: 'STALE_WRITE: initial cloud backup already exists (created concurrently).',
      };
    }
    if (existing) {
      if (existing.ownerUid !== user.uid) {
        return {
          ok: false,
          code: 'PERMISSION_DENIED',
          reason: 'PERMISSION_DENIED: cross-account overwrite rejected',
        };
      }
      // Mirror Firestore rule: `request.resource.data.revision > resource.data.revision`
      if (envelope.revision <= existing.revision) {
        return {
          ok: false,
          code: 'STALE_WRITE',
          reason: `STALE_WRITE: revision ${envelope.revision} must be strictly greater than cloud revision ${existing.revision}.`,
        };
      }
      if (
        options.expectedRemoteRevision !== undefined &&
        options.expectedRemoteRevision !== null &&
        options.expectedRemoteRevision !== existing.revision
      ) {
        return {
          ok: false,
          code: 'STALE_WRITE',
          reason: `STALE_WRITE: expected cloud revision ${options.expectedRemoteRevision}, found ${existing.revision}.`,
        };
      }
      if (
        options.expectedUpdateTime !== undefined &&
        options.expectedUpdateTime !== null &&
        options.expectedUpdateTime !== existing.updateTime
      ) {
        return {
          ok: false,
          code: 'STALE_WRITE',
          reason: 'STALE_WRITE: cloud document updateTime changed concurrently.',
        };
      }
    }

    this.writeCounter += 1;
    const updateTime = `2026-12-21T00:00:${String(this.writeCounter).padStart(2, '0')}.000Z`;
    this.docs.set(targetUid, {
      rawJson: JSON.stringify(envelope),
      ownerUid: envelope.ownerUid,
      revision: envelope.revision,
      updateTime,
    });
    return { ok: true, updateTime };
  }

  /** Test helper to inject a malformed/tampered/wrong-owner document directly into storage */
  public injectRawDoc(uid: string, raw: unknown, ownerUid = uid, revision = 1): void {
    this.writeCounter += 1;
    this.docs.set(uid, {
      rawJson: JSON.stringify(raw),
      ownerUid,
      revision,
      updateTime: `2026-12-21T00:00:${String(this.writeCounter).padStart(2, '0')}.000Z`,
    });
  }

  /** Create an isolated client adapter (simulates a separate device) talking to this shared cloud */
  public createClientAdapter(
    userForSignIn: CloudAuthUser,
    configured = true
  ): CloudAuthProvider & CloudSaveStore {
    let signedInUser: CloudAuthUser | null = null;
    return {
      isConfigured: () => configured,
      getCurrentUser: () => signedInUser,
      signInWithGoogle: async () => {
        if (!configured) {
          return { ok: false, reason: 'Cloud backup not configured (local-only)' };
        }
        signedInUser = userForSignIn;
        return { ok: true, user: userForSignIn };
      },
      signOut: async () => {
        signedInUser = null;
      },
      readPrivateSave: async (u, targetUid) => this.readAs(u, targetUid),
      writePrivateSave: async (u, env, opts) => this.writeAs(u, env, opts),
    };
  }
}

export interface CloudBackupCallbacks {
  getLocalStats: () => PersistentStats;
  /** Atomically replaces local stats (never merges/stacks currencies); may throw to test rollback */
  replaceLocalStats: (next: PersistentStats) => void;
  onStateChange?: (state: CloudSyncState) => void;
}

/**
 * High-level orchestrator for optional Google Sign-In, private cloud backup,
 * explicit restore, conflict inspection, stale-write safety, cross-account protection,
 * and atomic rollback.
 */
export class CloudBackupManager {
  private readonly auth: CloudAuthProvider;
  private readonly store: CloudSaveStore;
  private readonly missingKeys: readonly string[];
  private readonly callbacks: CloudBackupCallbacks;
  private state: CloudSyncState;

  constructor(params: {
    auth: CloudAuthProvider;
    store: CloudSaveStore;
    missingKeys?: readonly string[];
    callbacks: CloudBackupCallbacks;
  }) {
    this.auth = params.auth;
    this.store = params.store;
    this.missingKeys = params.missingKeys ?? [];
    this.callbacks = params.callbacks;
    const configured = this.auth.isConfigured();
    this.state = {
      mode: configured ? 'signed_out' : 'local_only',
      configured,
      missingKeys: this.missingKeys,
      user: null,
      lastSyncedAt: null,
      lastMessage: configured
        ? 'Optional Google Sign-In available for private cloud backup.'
        : 'Local-only saves active. Cloud backup is not configured in this build.',
      pendingConflict: null,
    };
  }

  public getState(): CloudSyncState {
    return { ...this.state };
  }

  private emit(): void {
    this.callbacks.onStateChange?.(this.getState());
  }

  public reflectSession(message:string):void{
    const user=this.auth.getCurrentUser();
    if(user && this.state.user?.uid===user.uid)return;
    if(!user && !this.state.user && !message)return;
    this.state.mode=user?'signed_in':this.auth.isConfigured()?'signed_out':'local_only';
    this.state.user=user?{uid:user.uid,displayName:user.displayName}:null;
    this.state.pendingConflict=null;
    this.state.lastMessage=message || 'Google account reconnected.';
    this.emit();
  }

  public async signIn(): Promise<{ ok: boolean; message: string }> {
    if (!this.auth.isConfigured()) {
      const msg = 'Cloud backup is not configured in this build (local-only mode).';
      this.state.lastMessage = msg;
      this.emit();
      return { ok: false, message: msg };
    }
    const res = await this.auth.signInWithGoogle();
    if (!res.ok) {
      this.state.lastMessage = res.reason;
      this.emit();
      return { ok: false, message: res.reason };
    }
    // Always clear any prior pending conflict on sign-in / account change (prevents cross-account restore)
    this.state.mode = 'signed_in';
    this.state.user = { uid: res.user.uid, displayName: res.user.displayName };
    this.state.pendingConflict = null;
    this.state.lastMessage = `Signed in as ${res.user.displayName ?? 'Google Pilot'}.`;
    this.emit();
    return { ok: true, message: this.state.lastMessage };
  }

  public async signOut(): Promise<void> {
    await this.auth.signOut();
    this.state.mode = this.auth.isConfigured() ? 'signed_out' : 'local_only';
    this.state.user = null;
    this.state.pendingConflict = null;
    this.state.lastMessage = 'Signed out. Local offline saves remain safely on this device.';
    this.emit();
  }

  /**
   * Checks private cloud backup against local save (Backup & Sync flow):
   * - Strictly blocks cross-account backup/restore when local save is already bound to a different UID.
   * - If no cloud backup exists -> uploads initial backup with `createOnly: true` precondition.
   * - If identical checksum -> reports already in sync.
   * - If different -> pauses and exposes `pendingConflict` for EXPLICIT user choice (never overwrites silently!).
   */
  public async syncOrCheckConflict(): Promise<{
    ok: boolean;
    status: 'uploaded_initial' | 'in_sync' | 'conflict' | 'error';
    message: string;
  }> {
    const res = await this.runCloudCheck('backup_or_sync');
    if (res.status === 'no_backup') {
      return { ok: false, status: 'error', message: res.message };
    }
    return { ok: res.ok, status: res.status, message: res.message };
  }

  /**
   * Explicit Restore check flow for Pilot UI:
   * - Never creates/uploads an initial backup automatically; reads private cloud backup strictly for `user.uid`.
   * - Blocks cross-account restore if local save is bound to a different UID or doc owner mismatches.
   * - If cloud backup differs -> opens explicit Conflict Resolution choice with atomic rollback.
   */
  public async restoreFromCloud(): Promise<{
    ok: boolean;
    status: 'no_backup' | 'in_sync' | 'conflict' | 'error';
    message: string;
  }> {
    const res = await this.runCloudCheck('restore_only');
    if (res.status === 'uploaded_initial') {
      return { ok: true, status: 'no_backup', message: 'No private cloud backup found yet.' };
    }
    return res as {
      ok: boolean;
      status: 'no_backup' | 'in_sync' | 'conflict' | 'error';
      message: string;
    };
  }

  private async runCloudCheck(intent: 'backup_or_sync' | 'restore_only'): Promise<{
    ok: boolean;
    status: 'uploaded_initial' | 'no_backup' | 'in_sync' | 'conflict' | 'error';
    message: string;
  }> {
    const user = this.auth.getCurrentUser();
    if (!this.auth.isConfigured() || !user) {
      const msg = !this.auth.isConfigured()
        ? 'Cloud backup is not configured (local-only mode).'
        : 'Sign in with Google first to access your private cloud backup.';
      this.state.lastMessage = msg;
      this.emit();
      return { ok: false, status: 'error', message: msg };
    }

    const localStats = sanitizeStats(this.callbacks.getLocalStats(), true);

    // Cross-account guard: a local save already linked to Account A cannot be synced/restored under Account B
    if (localStats.lastSyncedUid !== null && localStats.lastSyncedUid !== user.uid) {
      const msg =
        'Cross-account sync/restore blocked: this device save belongs to a different signed-in account.';
      this.state.pendingConflict = null;
      this.state.lastMessage = msg;
      this.emit();
      return { ok: false, status: 'error', message: msg };
    }

    this.state.mode = 'syncing';
    this.emit();

    const readRes = await this.store.readPrivateSave(user, user.uid);
    if (!readRes.ok) {
      this.state.mode = 'signed_in';
      this.state.lastMessage = readRes.reason;
      this.emit();
      return { ok: false, status: 'error', message: readRes.reason };
    }

    if (readRes.raw === null) {
      if (intent === 'restore_only') {
        this.state.mode = 'signed_in';
        this.state.pendingConflict = null;
        this.state.lastMessage = 'No private cloud backup found for this account yet.';
        this.emit();
        return { ok: true, status: 'no_backup', message: this.state.lastMessage };
      }

      const boundLocal: PersistentStats = { ...localStats, lastSyncedUid: user.uid };
      const env = buildCloudEnvelope(user.uid, boundLocal);
      const writeRes = await this.store.writePrivateSave(user, env, {
        targetUid: user.uid,
        createOnly: true,
      });
      this.state.mode = 'signed_in';
      if (!writeRes.ok) {
        this.state.lastMessage = writeRes.reason;
        this.emit();
        return { ok: false, status: 'error', message: writeRes.reason };
      }
      this.callbacks.replaceLocalStats(env.payload);
      this.state.lastSyncedAt = env.updatedAt;
      this.state.pendingConflict = null;
      this.state.lastMessage = 'Initial private cloud backup saved.';
      this.emit();
      return { ok: true, status: 'uploaded_initial', message: this.state.lastMessage };
    }

    const validated = validateCloudEnvelope(readRes.raw, user.uid);
    if (!validated.ok) {
      this.state.mode = 'signed_in';
      this.state.pendingConflict = null;
      this.state.lastMessage = `Cloud backup rejected: ${validated.reason}`;
      this.emit();
      return { ok: false, status: 'error', message: this.state.lastMessage };
    }

    const report = detectSaveConflict(localStats, validated.envelope);
    if (report.kind === 'in_sync') {
      if (localStats.lastSyncedUid !== user.uid) {
        this.callbacks.replaceLocalStats({ ...localStats, lastSyncedUid: user.uid });
      }
      this.state.mode = 'signed_in';
      this.state.lastSyncedAt = validated.envelope.updatedAt;
      this.state.pendingConflict = null;
      this.state.lastMessage = 'Already in sync with private cloud backup.';
      this.emit();
      return { ok: true, status: 'in_sync', message: this.state.lastMessage };
    }

    this.state.mode = 'signed_in';
    this.state.pendingConflict = {
      ownerUid: user.uid,
      report,
      cloudEnvelope: validated.envelope,
      remoteUpdateTime: readRes.updateTime ?? null,
      remoteRevision: readRes.remoteRevision ?? validated.envelope.revision,
    };
    this.state.lastMessage = report.reason;
    this.emit();
    return { ok: true, status: 'conflict', message: report.reason };
  }

  /**
   * Resolves a pending save conflict via EXPLICIT user decision with atomic rollback & stale-write checks:
   * - `use_cloud`: checkpoints local save for rollback, verifies ownerUid === user.uid, replaces local stats
   *   with validated cloud payload (ZERO currency stacking!).
   * - `keep_local`: overwrites private cloud backup using strictly greater revision + optimistic concurrency
   *   precondition (`expectedUpdateTime` / `expectedRemoteRevision`), rejecting stale writes cleanly.
   * - `cancel`: leaves BOTH local and cloud completely untouched.
   */
  public async resolveConflict(
    choice: ConflictResolutionChoice
  ): Promise<{ ok: boolean; rolledBack?: boolean; staleWrite?: boolean; message: string }> {
    const pending = this.state.pendingConflict;
    const user = this.auth.getCurrentUser();
    if (!pending || !user) {
      return { ok: false, message: 'No active sync conflict to resolve.' };
    }

    if (choice === 'cancel') {
      this.state.pendingConflict = null;
      this.state.lastMessage = 'Sync cancelled — neither local nor cloud save was modified.';
      this.emit();
      return { ok: true, message: this.state.lastMessage };
    }

    // Strict cross-account verification right at resolution time
    if (pending.ownerUid !== user.uid || pending.cloudEnvelope.ownerUid !== user.uid) {
      this.state.pendingConflict = null;
      this.state.lastMessage = 'Cross-account resolution blocked: signed-in account mismatch.';
      this.emit();
      return { ok: false, message: this.state.lastMessage };
    }

    const currentLocal = sanitizeStats(this.callbacks.getLocalStats(), true);
    if (currentLocal.lastSyncedUid !== null && currentLocal.lastSyncedUid !== user.uid) {
      this.state.pendingConflict = null;
      this.state.lastMessage = 'Cross-account resolution blocked: device save belongs to another account.';
      this.emit();
      return { ok: false, message: this.state.lastMessage };
    }

    if (choice === 'use_cloud') {
      const recheck = validateCloudEnvelope(pending.cloudEnvelope, user.uid);
      if (!recheck.ok) {
        this.state.pendingConflict = null;
        this.state.lastMessage = `Restore aborted: ${recheck.reason}`;
        this.emit();
        return { ok: false, message: this.state.lastMessage };
      }

      // Atomic rollback checkpoint BEFORE touching local state
      const priorLocal = sanitizeStats(this.callbacks.getLocalStats(), true);
      writeRollbackSnapshot(priorLocal);

      try {
        // Strict replacement (NEVER merges or adds shards/XP/currencies!),
        // rolled cleanly to today's calendar date while preserving this device's local UX choices.
        const restoredPayload = sanitizeStats(recheck.envelope.payload, true);
        restoredPayload.saveRevision = Math.max(1, recheck.envelope.revision);
        restoredPayload.lastSavedAt = recheck.envelope.updatedAt;
        restoredPayload.lastSyncedUid = user.uid;
        restoredPayload.welcomeChoiceCompleted = priorLocal.welcomeChoiceCompleted;
        restoredPayload.welcomeChoice = priorLocal.welcomeChoice;
        restoredPayload.hapticsEnabled = priorLocal.hapticsEnabled;
        this.callbacks.replaceLocalStats(restoredPayload);
        clearRollbackSnapshot();

        this.state.pendingConflict = null;
        this.state.lastSyncedAt = recheck.envelope.updatedAt;
        this.state.lastMessage = 'Restored private cloud backup onto this device.';
        this.emit();
        return { ok: true, message: this.state.lastMessage };
      } catch (err) {
        try {
          this.callbacks.replaceLocalStats(priorLocal);
        } catch {
          // Best-effort rollback already persisted in ROLLBACK_STORAGE_KEY
        }
        const reason = err instanceof Error ? err.message : 'Restore write failed';
        this.state.lastMessage = `Restore failed (${reason}) — rolled back safely to local save.`;
        this.emit();
        return { ok: false, rolledBack: true, message: this.state.lastMessage };
      }
    }

    // choice === 'keep_local'
    this.state.mode = 'syncing';
    this.emit();
    const localStats = sanitizeStats(this.callbacks.getLocalStats(), true);
    const nextRev = Math.max(localStats.saveRevision, pending.remoteRevision) + 1;
    localStats.saveRevision = nextRev;
    localStats.lastSyncedUid = user.uid;
    const env = buildCloudEnvelope(user.uid, localStats);
    const writeRes = await this.store.writePrivateSave(user, env, {
      targetUid: user.uid,
      expectedUpdateTime: pending.remoteUpdateTime,
      expectedRemoteRevision: pending.remoteRevision,
    });
    this.state.mode = 'signed_in';
    if (!writeRes.ok) {
      const isStale = writeRes.code === 'STALE_WRITE';
      if (isStale) {
        this.state.pendingConflict = null;
      }
      this.state.lastMessage = isStale
        ? `${writeRes.reason} Local save was NOT modified.`
        : `Backup failed: ${writeRes.reason} — local save unchanged.`;
      this.emit();
      return { ok: false, staleWrite: isStale, message: this.state.lastMessage };
    }
    this.callbacks.replaceLocalStats(env.payload);
    this.state.pendingConflict = null;
    this.state.lastSyncedAt = env.updatedAt;
    this.state.lastMessage = 'Kept this device save and updated private cloud backup.';
    this.emit();
    return { ok: true, message: this.state.lastMessage };
  }
}
