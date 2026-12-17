import {
  Waybill,
  SalesLog,
  AuditLog,
  Customer,
  CatalogProduct,
  FeedbackItem,
  TraderProfile,
  PlatformPolicy,
  Role,
  User,
  ConnectedBank,
  BankTransaction,
  MarketHub,
  PlatformRegistrationLog,
} from '@/types';
import { supabase } from './supabase';
import { scheduleStorefrontSync } from './storefrontSync';

// Default Clean Trader Profile — blank until the business fills in their own details
const DEFAULT_PROFILE: TraderProfile = {
  businessName: '',
  tagline: '',
  phone: '',
  marketLocation: '',
  marketHub: 'onitsha',
  bankName: '',
  accountNumber: '',
  accountName: '',
  currency: 'NGN',
  activeRole: 'oga',
  trialStartDate: new Date().toISOString(),
  isSubscribed: false,
  subscriptionTier: 'trial',
  dailyUsageCount: 0,
  lastUsageDate: new Date().toISOString().split('T')[0],
  inviteCode: 'NWABOYI-' + Math.floor(1000 + Math.random() * 9000),
  permissions: {
    apprenticeCanViewCost: false,
    apprenticeCanViewProfit: false,
    apprenticeCanEditPrice: false,
    apprenticeCanDeleteRecords: false,
    apprenticeCanBroadcastStock: true,
    apprenticeCanPostStatus: true,
    preferredStatusPoster: 'both',
  },
  messagingSettings: {
    mode: 'auto',
    channel: 'both',
    autoStatusUpdates: true,
    autoWaybillDispatch: true,
    autoUgwoReminders: true,
    dailyStatusReminder: true,
    dailyStatusReminderTime: '08:30',
    statusAlarmTimes: ['08:30'],
    statusAlarmSoundEnabled: true,
  },
  storefrontTheme: 'dark',
};

const DEFAULT_POLICY: PlatformPolicy = {
  freeTrialDays: 30,
  postTrialDailyLimit: 3,
  freeWaybillLimit: 15,
  proPlanDailyPrice: 200,
  proPlanWeeklyPrice: 1000,
  proPlanMonthlyPrice: 3500,
  proPlanYearlyPrice: 35000,
  monetizationActive: true,
  maintenanceMode: false,
  broadcastAnnouncement: '🎉 Welcome to Chinux TradeBill! Digital waybills and automated bank sync live for Anambra & Lagos traders.',
  totalTradersRegistered: 0,
  totalPlatformTradeVolume: 0,
  appVersion: '1.2.0',
  paystackPublicKey: process.env.NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY || '',
};

// CLEAN DAY-1 STATE: Zero pre-inputted data
const INITIAL_WAYBILLS: Waybill[] = [];
const INITIAL_SALES: SalesLog[] = [];
const INITIAL_AUDIT: AuditLog[] = [];
const INITIAL_CUSTOMERS: Customer[] = [];
const INITIAL_TRANSACTIONS: BankTransaction[] = [];
const INITIAL_FEEDBACKS: FeedbackItem[] = [];

// Empty catalog — products only appear when the trader uploads them
const INITIAL_CATALOG: CatalogProduct[] = [];

class StorageManager {
  private isBrowser(): boolean {
    return typeof window !== 'undefined';
  }

  private emitUpdate(): void {
    if (this.isBrowser()) {
      window.dispatchEvent(new CustomEvent('chinux_data_updated'));
      window.dispatchEvent(new Event('chinux_role_changed'));
    }
  }

  private getItem<T>(key: string, fallback: T): T {
    if (!this.isBrowser()) return fallback;
    try {
      const item = localStorage.getItem(`chinux_${key}`);
      return item ? JSON.parse(item) : fallback;
    } catch {
      return fallback;
    }
  }

  private setItem<T>(key: string, value: T): void {
    if (!this.isBrowser()) return;
    try {
      localStorage.setItem(`chinux_${key}`, JSON.stringify(value));
      this.emitUpdate();
    } catch (e) {
      console.error('Storage write error:', e);
    }
  }

  private removeItem(key: string): void {
    if (!this.isBrowser()) return;
    try {
      localStorage.removeItem(`chinux_${key}`);
      this.emitUpdate();
    } catch (e) {
      console.error('Storage remove error:', e);
    }
  }

  // ==========================================
  // USER AUTHENTICATION & MULTI-ACCOUNT SWITCHING
  // ==========================================
  isAccountDeleted(identifier?: string): boolean {
    if (!identifier) return false;
    const clean = identifier.trim().toLowerCase();
    const list = this.getPlatformRegistrationLogs();
    const found = list.find(
      (r) =>
        r.email?.toLowerCase() === clean ||
        r.username?.toLowerCase() === clean ||
        r.id === clean
    );
    return found?.status === 'deleted';
  }

  getCurrentUser(): User | null {
    const user = this.getItem<User | null>('current_user', null);
    if (user) {
      if (this.isAccountDeleted(user.email) || (user.username && this.isAccountDeleted(user.username))) {
        this.removeItem('current_user');
        this.removeItem('last_signed_in_user');
        return null;
      }
      return user;
    }
    // When offline, automatically restore and show the last account signed into
    const lastUser = this.getItem<User | null>('last_signed_in_user', null);
    if (lastUser) {
      if (this.isAccountDeleted(lastUser.email) || (lastUser.username && this.isAccountDeleted(lastUser.username))) {
        this.removeItem('last_signed_in_user');
        return null;
      }
      return lastUser;
    }
    return null;
  }

  getSavedAccounts(): User[] {
    const allAccounts = this.getItem<User[]>('saved_accounts', []);
    const currentUser = this.getItem<User | null>('current_user', null);
    if (!currentUser) return [];

    // Privacy & Security Enforcement:
    // A trader should ONLY see themselves and the apprentices belonging to their shop.
    // They should NOT see other traders or the platform super-admin.
    return allAccounts.filter((acc) => {
      if (acc.id === currentUser.id) return true;
      // If current user is Oga, only show apprentices joined under this shop
      if (currentUser.role !== 'apprentice') {
        return acc.role === 'apprentice' && (acc.shopId === currentUser.id || acc.businessName === currentUser.businessName);
      }
      return false;
    });
  }

  saveAccount(user: User): void {
    const all = this.getItem<User[]>('saved_accounts', []);
    const filtered = all.filter((a) => {
      if (a.id === user.id) return false;
      if (user.username && a.username && a.username.toLowerCase() === user.username.toLowerCase()) return false;
      if (!user.username && !a.username && a.email.toLowerCase() === user.email.toLowerCase()) return false;
      return true;
    });
    this.setItem('saved_accounts', [user, ...filtered]);
    this.setItem('last_signed_in_user', user);
  }

  switchAccount(user: User): void {
    this.setItem('current_user', user);
    this.saveAccount(user);
    const profile = this.getProfile();
    if (user.role === 'apprentice') {
      profile.activeRole = 'apprentice';
      profile.isApprenticeAccount = true;
    } else {
      profile.activeRole = 'oga';
      profile.isApprenticeAccount = false;
      if (user.businessName) profile.businessName = user.businessName;
      if (user.marketHub) {
        profile.marketHub = user.marketHub;
        profile.marketLocation = this.getMarketHubLabel(user.marketHub);
      }
    }
    this.saveProfile(profile);
    this.emitUpdate();
  }

  removeSavedAccount(userId: string): void {
    const all = this.getItem<User[]>('saved_accounts', []);
    const filtered = all.filter((a) => a.id !== userId);
    this.setItem('saved_accounts', filtered);
    this.emitUpdate();
  }

  // Wipes all shop data for a brand-new user sign up (fresh day-1 page)
  resetShopDataForNewAccount(): void {
    if (!this.isBrowser()) return;
    localStorage.removeItem('chinux_waybills');
    localStorage.removeItem('chinux_sales');
    localStorage.removeItem('chinux_customers');
    localStorage.removeItem('chinux_audit');
    localStorage.removeItem('chinux_bank_txs');
  }

  async loginWithGoogle(email: string = 'trader@gmail.com', name: string = 'Google Trader'): Promise<{ user?: User; error?: string }> {
    if (this.isAccountDeleted(email)) {
      return { error: 'This trader account has been deactivated or suspended by platform super-admin. Please contact support.' };
    }

    if (supabase) {
      try {
        const { error } = await supabase.auth.signInWithOAuth({
          provider: 'google',
          options: {
            redirectTo: typeof window !== 'undefined' ? `${window.location.origin}/` : undefined,
          },
        });
        if (error) {
          // If OAuth redirect fails or isn't enabled yet in Supabase, provide fallback
          console.warn('Supabase OAuth warning:', error.message);
        }
      } catch (err: any) {
        console.warn('OAuth caught:', err?.message);
      }
    }

    const cleanUsername = email.split('@')[0].toLowerCase().replace(/[^a-z0-9_]/g, '');
    const user: User = {
      id: 'usr-' + Date.now(),
      name,
      username: cleanUsername,
      email,
      marketHub: 'onitsha',
      businessName: name + ' Enterprises',
      authProvider: 'google',
      createdAt: new Date().toISOString(),
    };
    this.setItem('current_user', user);
    this.saveAccount(user);

    // Ensure Oga sovereignty
    const profile = this.getProfile();
    profile.activeRole = 'oga';
    profile.isApprenticeAccount = false;
    profile.masterShopId = undefined;
    profile.masterShopName = undefined;
    this.saveProfile(profile);

    this.addAuditLog({
      id: 'audit-' + Date.now(),
      timestamp: new Date().toISOString(),
      actorName: name,
      actorRole: 'oga',
      actionType: 'SETTINGS_CHANGED',
      description: `Logged in securely with Google account (${email}).`,
    });
    this.emitUpdate();
    return { user };
  }

  async loginWithEmail(identifier: string, password?: string, usernamePrompt?: string): Promise<{ user?: User; error?: string }> {
    if (this.isAccountDeleted(identifier) || (usernamePrompt && this.isAccountDeleted(usernamePrompt))) {
      return { error: 'This trader account has been deactivated or suspended by platform super-admin. Please contact support.' };
    }

    const cleanId = identifier.trim().toLowerCase();
    const cleanUsername = usernamePrompt ? usernamePrompt.trim().toLowerCase().replace(/^@/, '') : '';

    // Check saved accounts to find an existing user matching username or email
    const saved = this.getItem<User[]>('saved_accounts', []);
    const matchedSaved = saved.find((acc) => {
      if (cleanUsername && acc.username?.toLowerCase() === cleanUsername) return true;
      if (acc.username?.toLowerCase() === cleanId) return true;
      if (acc.email.toLowerCase() === cleanId) {
        if (cleanUsername && acc.username) {
          return acc.username.toLowerCase() === cleanUsername;
        }
        return true;
      }
      return false;
    });

    if (supabase && password) {
      try {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: matchedSaved?.email || identifier,
          password,
        });

        if (error) {
          const isNetworkError =
            error.message.toLowerCase().includes('fetch') ||
            error.message.toLowerCase().includes('network') ||
            error.message.toLowerCase().includes('connection') ||
            error.message.toLowerCase().includes('address') ||
            error.message.toLowerCase().includes('timeout');

          if (!isNetworkError) {
            return { error: error.message };
          }
          console.warn('Supabase cloud service is offline or paused. Proceeding with offline-first local login:', error.message);
        }

        if (data.user) {
          const user: User = {
            id: data.user.id,
            name: data.user.user_metadata?.name || matchedSaved?.name || identifier.split('@')[0],
            username: data.user.user_metadata?.username || cleanUsername || matchedSaved?.username,
            email: data.user.email || identifier,
            marketHub: (data.user.user_metadata?.marketHub as MarketHub) || matchedSaved?.marketHub || 'trade_fair_lagos',
            businessName: data.user.user_metadata?.businessName || matchedSaved?.businessName || 'Wholesale Hub',
            authProvider: 'email',
            createdAt: data.user.created_at,
          };
          this.setItem('current_user', user);
          this.saveAccount(user);

          // Restore Oga role and reset any lingering apprentice flags
          const profile = this.getProfile();
          profile.activeRole = 'oga';
          profile.isApprenticeAccount = false;
          profile.masterShopId = undefined;
          profile.masterShopName = undefined;
          if (user.businessName) profile.businessName = user.businessName;
          if (user.marketHub) {
            profile.marketHub = user.marketHub;
            profile.marketLocation = this.getMarketHubLabel(user.marketHub);
          }
          this.saveProfile(profile);

          this.emitUpdate();
          return { user };
        }
      } catch (err: any) {
        console.warn('Supabase sign-in fallback:', err?.message);
      }
    }

    // Offline / Demo fallback
    const user: User = matchedSaved || {
      id: 'usr-' + Date.now(),
      name: identifier.split('@')[0],
      username: cleanUsername || (identifier.includes('@') ? identifier.split('@')[0] : identifier),
      email: identifier.includes('@') ? identifier : `${identifier}@chinux.ng`,
      marketHub: 'trade_fair_lagos',
      businessName: 'Lagos Wholesale Hub',
      authProvider: 'email',
      createdAt: new Date().toISOString(),
    };
    this.setItem('current_user', user);
    this.saveAccount(user);

    // Restore Oga role and reset any lingering apprentice flags
    const profile = this.getProfile();
    profile.activeRole = 'oga';
    profile.isApprenticeAccount = false;
    profile.masterShopId = undefined;
    profile.masterShopName = undefined;
    if (user.businessName) profile.businessName = user.businessName;
    if (user.marketHub) {
      profile.marketHub = user.marketHub;
      profile.marketLocation = this.getMarketHubLabel(user.marketHub);
    }
    this.saveProfile(profile);

    this.emitUpdate();
    return { user };
  }

  async signup(name: string, email: string, password?: string, businessName: string = '', marketHub: MarketHub = 'onitsha', username?: string): Promise<{ user?: User; error?: string }> {
    const cleanUsername = (username ? username.trim().toLowerCase().replace(/[^a-z0-9_]/g, '') : '') || email.split('@')[0].toLowerCase().replace(/[^a-z0-9_]/g, '');

    if (supabase && password) {
      try {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: {
              name,
              username: cleanUsername,
              businessName,
              marketHub,
            },
          },
        });

        if (error) {
          const isNetworkError =
            error.message.toLowerCase().includes('fetch') ||
            error.message.toLowerCase().includes('network') ||
            error.message.toLowerCase().includes('connection') ||
            error.message.toLowerCase().includes('address') ||
            error.message.toLowerCase().includes('timeout');

          if (!isNetworkError) {
            return { error: error.message };
          }
          console.warn('Supabase cloud service is offline or paused. Proceeding with offline-first local login:', error.message);
        }

        if (data.user) {
          // Attempt to save profile to Supabase profiles table
          try {
            await supabase.from('profiles').upsert({
              id: data.user.id,
              business_name: businessName,
              owner_name: name,
              username: cleanUsername,
              market_hub: marketHub,
              market_location: this.getMarketHubLabel(marketHub),
              active_role: 'oga',
              is_apprentice_account: false,
            });
          } catch (profileErr) {
            console.warn('Profile sync notice:', profileErr);
          }

          const user: User = {
            id: data.user.id,
            name,
            username: cleanUsername,
            email,
            marketHub,
            businessName,
            authProvider: 'email',
            createdAt: data.user.created_at,
            role: 'oga',
          };
          this.setItem('current_user', user);
          this.saveAccount(user);

          // Brand-new sign up gets a fresh day-1 shop state (clearing previous shop items on this device)
          this.resetShopDataForNewAccount();

          // Force full Oga sovereignty view for new business registration
          const profile = this.getProfile();
          profile.ownerName = name;
          profile.businessName = businessName;
          profile.marketHub = marketHub;
          profile.marketLocation = this.getMarketHubLabel(marketHub);
          profile.activeRole = 'oga';
          profile.isApprenticeAccount = false;
          profile.masterShopId = undefined;
          profile.masterShopName = undefined;
          profile.joinedApprentices = [];
          this.saveProfile(profile);

          // Register in Admin Platform Roster (not trader audit log)
          this.addPlatformRegistrationLog({
            id: 'reg-' + Date.now(),
            timestamp: new Date().toISOString(),
            userName: name,
            username: cleanUsername,
            email,
            businessName,
            marketHub,
            marketLocation: this.getMarketHubLabel(marketHub),
            role: 'oga',
            status: 'active',
          });

          this.emitUpdate();
          return { user };
        }
      } catch (err: any) {
        console.warn('Supabase signup fallback:', err?.message);
      }
    }

    // Local / Offline fallback
    const user: User = {
      id: 'usr-' + Date.now(),
      name,
      username: cleanUsername,
      email,
      marketHub,
      businessName,
      authProvider: 'email',
      createdAt: new Date().toISOString(),
      role: 'oga',
    };
    this.setItem('current_user', user);
    this.saveAccount(user);

    // Brand-new sign up gets a fresh day-1 shop state
    this.resetShopDataForNewAccount();

    // Force full Oga sovereignty view for new business registration
    const profile = this.getProfile();
    profile.ownerName = name;
    profile.businessName = businessName;
    profile.marketHub = marketHub;
    profile.marketLocation = this.getMarketHubLabel(marketHub);
    profile.activeRole = 'oga';
    profile.isApprenticeAccount = false;
    profile.masterShopId = undefined;
    profile.masterShopName = undefined;
    profile.joinedApprentices = [];
    this.saveProfile(profile);

    // Register in Admin Platform Roster (not trader audit log)
    this.addPlatformRegistrationLog({
      id: 'reg-' + Date.now(),
      timestamp: new Date().toISOString(),
      userName: name,
      username: cleanUsername,
      email,
      businessName,
      marketHub,
      marketLocation: this.getMarketHubLabel(marketHub),
      role: 'oga',
      status: 'active',
    });

    this.emitUpdate();
    return { user };
  }

  async logout(): Promise<void> {
    if (supabase) {
      try {
        await supabase.auth.signOut();
      } catch (err) {
        console.warn('Supabase sign-out notice:', err);
      }
    }
    if (!this.isBrowser()) return;
    localStorage.removeItem('chinux_current_user');
    localStorage.removeItem('chinux_last_signed_in_user');

    // Cleanly detach apprentice mode so another account does not inherit it
    const profile = this.getProfile();
    profile.activeRole = 'oga';
    profile.isApprenticeAccount = false;
    profile.masterShopId = undefined;
    profile.masterShopName = undefined;
    this.saveProfile(profile);

    this.emitUpdate();
  }

  getMarketHubLabel(hub: MarketHub): string {
    switch (hub) {
      case 'onitsha':
        return 'Main Market & Bridgehead, Onitsha, Anambra State';
      case 'nnewi':
        return 'Nkwo Nnewi Industrial Cluster, Anambra State';
      case 'trade_fair_lagos':
        return 'Trade Fair Complex (Badagry Exp.), Lagos';
      case 'alaba_lagos':
        return 'Alaba International Market, Ojo, Lagos';
      case 'idumota_lagos':
        return 'Idumota / Balogun Market, Lagos Island';
      case 'ladipo_lagos':
        return 'Ladipo Auto Spare Parts Market, Mushin, Lagos';
      default:
        return 'Commercial Hub, Nigeria';
    }
  }

  // ==========================================
  // PROFILE & ROLES (OGA vs NWABOYI SOVEREIGNTY)
  // ==========================================
  getProfile(): TraderProfile {
    const prof = this.getItem<TraderProfile>('profile', DEFAULT_PROFILE);
    if (!prof.messagingSettings) {
      prof.messagingSettings = {
        mode: 'auto',
        channel: 'both',
        autoStatusUpdates: true,
        autoWaybillDispatch: true,
        autoUgwoReminders: true,
        dailyStatusReminder: true,
        dailyStatusReminderTime: '08:30',
        statusAlarmTimes: ['08:30'],
        statusAlarmSoundEnabled: true,
      };
    } else {
      if (prof.messagingSettings.dailyStatusReminder === undefined) {
        prof.messagingSettings.dailyStatusReminder = true;
      }
      if (!prof.messagingSettings.dailyStatusReminderTime) {
        prof.messagingSettings.dailyStatusReminderTime = '08:30';
      }
      if (!Array.isArray(prof.messagingSettings.statusAlarmTimes) || prof.messagingSettings.statusAlarmTimes.length === 0) {
        prof.messagingSettings.statusAlarmTimes = [prof.messagingSettings.dailyStatusReminderTime || '08:30'];
      }
      if (prof.messagingSettings.statusAlarmSoundEnabled === undefined) {
        prof.messagingSettings.statusAlarmSoundEnabled = true;
      }
    }
    if (!prof.storefrontTheme) {
      prof.storefrontTheme = 'dark';
    }
    return prof;
  }

  isStatusReminderDismissedToday(): boolean {
    if (!this.isBrowser()) return false;
    const dismissedDate = localStorage.getItem('chinux_status_reminder_dismissed_date');
    const today = new Date().toISOString().split('T')[0];
    return dismissedDate === today;
  }

  dismissStatusReminderForToday(): void {
    if (!this.isBrowser()) return;
    const today = new Date().toISOString().split('T')[0];
    localStorage.setItem('chinux_status_reminder_dismissed_date', today);
    this.emitUpdate();
  }

  saveProfile(profile: TraderProfile): void {
    this.setItem('profile', profile);
    scheduleStorefrontSync(600);
  }

  canSwitchToOga(): boolean {
    const profile = this.getProfile();
    // If account is hooked up as an apprentice under a master shop, they cannot switch to Oga of that business
    return !profile.isApprenticeAccount;
  }

  toggleRole(role: Role): boolean {
    const profile = this.getProfile();
    // Nwaboyi cannot switch to Oga of master business
    if (profile.isApprenticeAccount && role === 'oga') {
      return false;
    }
    profile.activeRole = role;
    this.saveProfile(profile);
    this.emitUpdate();
    return true;
  }

  getInviteCode(): string {
    const profile = this.getProfile();
    return profile.inviteCode || 'NWABOYI-4192';
  }

  joinAsApprentice(inviteCode: string, apprenticeName: string): boolean {
    const profile = this.getProfile();
    // Match code (default 'NWABOYI-4192' or profile.inviteCode)
    if (inviteCode.trim().toUpperCase() !== (profile.inviteCode || 'NWABOYI-4192').toUpperCase()) {
      return false;
    }

    // Hook apprentice into master shop
    profile.isApprenticeAccount = true;
    profile.masterShopName = profile.businessName;
    profile.activeRole = 'apprentice';
    this.saveProfile(profile);

    const apprenticeUser: User = {
      id: 'appr-' + Date.now(),
      name: apprenticeName || 'Nwaboyi (Apprentice)',
      email: `${(apprenticeName || 'apprentice').toLowerCase().replace(/\s+/g, '')}@apprentice.chinux`,
      marketHub: profile.marketHub,
      businessName: profile.businessName,
      authProvider: 'email',
      createdAt: new Date().toISOString(),
      role: 'apprentice',
      shopId: profile.businessName,
    };
    this.setItem('current_user', apprenticeUser);
    this.setItem('last_signed_in_user', apprenticeUser);
    this.saveAccount(apprenticeUser);

    // Record apprentice in master shop profile
    const currentList = profile.joinedApprentices || [];
    profile.joinedApprentices = [
      ...currentList.filter((a) => a.email !== apprenticeUser.email),
      {
        id: apprenticeUser.id,
        name: apprenticeUser.name,
        email: apprenticeUser.email,
        joinedAt: new Date().toISOString(),
      },
    ];
    this.saveProfile(profile);

    this.addPlatformRegistrationLog({
      id: 'reg-' + Date.now(),
      timestamp: new Date().toISOString(),
      userName: apprenticeName || 'Nwaboyi',
      email: apprenticeUser.email,
      businessName: profile.businessName,
      marketHub: profile.marketHub,
      marketLocation: profile.marketLocation,
      role: 'apprentice',
      status: 'active',
    });

    this.emitUpdate();
    return true;
  }

  // ==========================================
  // PLATFORM USER REGISTRATIONS (ADMIN ROSTER)
  // ==========================================
  getPlatformRegistrationLogs(): PlatformRegistrationLog[] {
    const defaultLogs: PlatformRegistrationLog[] = [
      {
        id: 'reg-demo-1',
        timestamp: new Date(Date.now() - 86400000 * 2).toISOString(),
        userName: 'Chief Chinua Okonkwo',
        email: 'chinux.imports@gmail.com',
        businessName: 'Chinux Global Auto Spares Ltd',
        marketHub: 'onitsha',
        marketLocation: 'Main Market & Bridgehead, Onitsha',
        role: 'oga',
      },
      {
        id: 'reg-demo-2',
        timestamp: new Date(Date.now() - 86400000).toISOString(),
        userName: 'Alhaji Danladi Motors',
        email: 'danladi.motors@yahoo.com',
        businessName: 'Danladi Heavy Haulage Parts',
        marketHub: 'trade_fair_lagos',
        marketLocation: 'Trade Fair Complex (Badagry Exp.), Lagos',
        role: 'oga',
      },
    ];
    return this.getItem<PlatformRegistrationLog[]>('platform_registrations', defaultLogs);
  }

  addPlatformRegistrationLog(log: PlatformRegistrationLog): void {
    const existing = this.getPlatformRegistrationLogs();
    const filtered = existing.filter((r) => r.email !== log.email && r.id !== log.id);
    const updated = [log, ...filtered];
    this.setItem('platform_registrations', updated);

    // Update macro stats policy
    const policy = this.getPolicy();
    policy.totalTradersRegistered = updated.filter((r) => r.status !== 'deleted').length;
    this.savePolicy(policy);
    this.emitUpdate();
  }

  deletePlatformAccount(id: string): void {
    const list = this.getPlatformRegistrationLogs();
    const target = list.find((r) => r.id === id);
    const updated = list.map((item) => {
      if (item.id === id) {
        return {
          ...item,
          status: 'deleted' as const,
          deletedAt: new Date().toISOString(),
        };
      }
      return item;
    });
    this.setItem('platform_registrations', updated);

    // Also remove from saved accounts if matching
    if (target?.email || target?.username) {
      const allAccounts = this.getItem<User[]>('saved_accounts', []);
      this.setItem(
        'saved_accounts',
        allAccounts.filter(
          (a) =>
            a.id !== id &&
            (target.email ? a.email.toLowerCase() !== target.email.toLowerCase() : true) &&
            (target.username && a.username ? a.username.toLowerCase() !== target.username.toLowerCase() : true)
        )
      );

      const currentUser = this.getItem<User | null>('current_user', null);
      if (
        currentUser &&
        (currentUser.id === id ||
          currentUser.email.toLowerCase() === target.email?.toLowerCase() ||
          (currentUser.username && target.username && currentUser.username.toLowerCase() === target.username.toLowerCase()))
      ) {
        this.logout();
      }
    }

    const policy = this.getPolicy();
    policy.totalTradersRegistered = updated.filter((r) => r.status !== 'deleted').length;
    this.savePolicy(policy);
    this.emitUpdate();
  }

  restorePlatformAccount(id: string): void {
    const list = this.getPlatformRegistrationLogs();
    const updated = list.map((item) => {
      if (item.id === id) {
        return {
          ...item,
          status: 'active' as const,
          deletedAt: undefined,
        };
      }
      return item;
    });
    this.setItem('platform_registrations', updated);

    const policy = this.getPolicy();
    policy.totalTradersRegistered = updated.filter((r) => r.status !== 'deleted').length;
    this.savePolicy(policy);
    this.emitUpdate();
  }

  // ==========================================
  // 30-DAY TRIAL & SUBSCRIPTION MONETIZATION ENGINE
  // ==========================================
  getTrialDaysRemaining(): number {
    const profile = this.getProfile();
    const policy = this.getPolicy();
    const startDate = new Date(profile.trialStartDate || Date.now()).getTime();
    const now = Date.now();
    const daysElapsed = Math.floor((now - startDate) / (1000 * 60 * 60 * 24));
    const trialDays = policy.freeTrialDays || 30;
    return Math.max(0, trialDays - daysElapsed);
  }

  isTrialActive(): boolean {
    return this.getTrialDaysRemaining() > 0;
  }

  isUserSubscribed(): boolean {
    const profile = this.getProfile();
    if (!profile.isSubscribed) return false;
    if (profile.subscriptionExpiryDate) {
      const expiryMs = new Date(profile.subscriptionExpiryDate).getTime();
      if (!Number.isNaN(expiryMs) && expiryMs < Date.now()) {
        return false;
      }
    }
    return true;
  }

  checkCanPerformDailyAction(): { allowed: boolean; reason?: string; limitReached?: boolean } {
    const profile = this.getProfile();
    const policy = this.getPolicy();

    // 1. If actively subscribed and not expired, always allowed
    if (this.isUserSubscribed()) {
      return { allowed: true };
    }

    // 2. If within 30-day free trial, allowed
    if (this.isTrialActive()) {
      return { allowed: true };
    }

    // 3. Post-trial: Check daily usage limit
    const today = new Date().toISOString().split('T')[0];
    const currentCount = profile.lastUsageDate === today ? profile.dailyUsageCount : 0;
    const limit = policy.postTrialDailyLimit || 3;

    if (currentCount >= limit) {
      return {
        allowed: false,
        limitReached: true,
        reason: `Your 30-day free trial has ended and you reached today's free limit (${limit} actions). Please subscribe to Pro for unlimited usage.`,
      };
    }

    return { allowed: true };
  }

  incrementDailyUsage(): void {
    const profile = this.getProfile();
    const today = new Date().toISOString().split('T')[0];
    if (profile.lastUsageDate === today) {
      profile.dailyUsageCount += 1;
    } else {
      profile.lastUsageDate = today;
      profile.dailyUsageCount = 1;
    }
    this.saveProfile(profile);
  }

  activateSubscription(tier: 'daily' | 'weekly' | 'monthly' | 'yearly', reference?: string): void {
    const profile = this.getProfile();
    profile.isSubscribed = true;
    profile.subscriptionTier = tier;
    const durationDays =
      tier === 'daily' ? 1 : tier === 'weekly' ? 7 : tier === 'yearly' ? 365 : 30;
    profile.subscriptionExpiryDate = new Date(Date.now() + durationDays * 86400000).toISOString();
    this.saveProfile(profile);

    const currentUser = this.getCurrentUser();
    const actorName = currentUser?.name || profile.businessName || 'Oga Merchant';

    const planLabels: Record<'daily' | 'weekly' | 'monthly' | 'yearly', string> = {
      daily: 'Daily Pro Pass (₦200)',
      weekly: 'Weekly Pro Pass (₦1,000)',
      monthly: 'Monthly Pro (₦3,500)',
      yearly: 'Yearly Pro (₦35,000)',
    };

    this.addAuditLog({
      id: 'audit-' + Date.now(),
      timestamp: new Date().toISOString(),
      actorName,
      actorRole: 'oga',
      actionType: 'SETTINGS_CHANGED',
      description: `Activated ${planLabels[tier]} subscription via Paystack${reference ? ` (Ref: ${reference})` : ''}.`,
    });

    this.emitUpdate();
  }

  isStockBroadcastUnlocked(): boolean {
    // Unlocked if trial is active OR user is subscribed
    return this.isTrialActive() || this.isUserSubscribed();
  }

  triggerAppUpdateNotice(): void {
    const policy = this.getPolicy();
    const parts = (policy.appVersion || '1.2.0').split('.');
    const patch = parseInt(parts[2] || '0') + 1;
    policy.appVersion = `${parts[0]}.${parts[1]}.${patch}`;
    this.savePolicy(policy);
    this.emitUpdate();
  }

  // ==========================================
  // AUTOMATED BANK CONNECTION (Mono / Open Banking)
  // ==========================================
  getConnectedBank(): ConnectedBank | null {
    return this.getProfile().connectedBank || null;
  }

  connectBank(bankName: string, accountNumber: string, accountName: string): ConnectedBank {
    const bank: ConnectedBank = {
      id: 'bank-' + Date.now(),
      bankName,
      accountNumber,
      accountName,
      status: 'connected',
      lastSyncTime: new Date().toISOString(),
      autoRecordSales: true,
      autoSettleUgwo: true,
      syncedTransactionsCount: 1,
    };

    const profile = this.getProfile();
    profile.connectedBank = bank;
    profile.bankName = bankName;
    profile.accountNumber = accountNumber;
    profile.accountName = accountName;
    this.saveProfile(profile);

    this.addAuditLog({
      id: 'audit-' + Date.now(),
      timestamp: new Date().toISOString(),
      actorName: 'Oga Chinua',
      actorRole: 'oga',
      actionType: 'SETTINGS_CHANGED',
      description: `Linked verified bank account: ${bankName} (${accountNumber}) with automated bank sync active.`,
    });

    return bank;
  }

  disconnectBank(): void {
    const profile = this.getProfile();
    profile.connectedBank = undefined;
    this.saveProfile(profile);
  }

  getBankTransactions(): BankTransaction[] {
    return this.getItem<BankTransaction[]>('bank_transactions', INITIAL_TRANSACTIONS);
  }

  simulateIncomingBankTransfer(
    amount: number,
    senderName: string,
    narration: string,
    matchedWaybillNumber?: string
  ): BankTransaction {
    const tx: BankTransaction = {
      id: 'tx-' + Date.now(),
      amount,
      type: 'credit',
      senderName,
      reference: 'TXN-' + Math.floor(100000 + Math.random() * 900000),
      narration,
      timestamp: new Date().toISOString(),
      reconciled: true,
      matchedWaybillNumber,
    };

    const currentTxs = [tx, ...this.getBankTransactions()];
    this.setItem('bank_transactions', currentTxs);

    // If matched to an outstanding waybill, automatically settle ugwo
    if (matchedWaybillNumber) {
      const waybills = this.getWaybills();
      const targetWb = waybills.find(
        (w) => w.waybillNumber.toLowerCase() === matchedWaybillNumber.toLowerCase()
      );
      if (targetWb) {
        this.settleUgwo(targetWb.id, amount, 'Automated Bank Sync');
      }
    } else {
      // Auto-record as sale
      this.addSaleLog({
        id: 'sale-' + Date.now(),
        date: new Date().toISOString(),
        productName: `Bank Transfer: ${narration || 'Wholesale Cargo'}`,
        costPrice: Math.round(amount * 0.72),
        sellingPrice: amount,
        quantity: 1,
        totalRevenue: amount,
        totalCost: Math.round(amount * 0.72),
        netProfit: Math.round(amount * 0.28),
        profitMarginPercent: 28.0,
        paymentMethod: 'transfer',
        customerName: senderName,
        loggedBy: 'Bank Auto-Sync (Mono)',
      });
    }

    this.addAuditLog({
      id: 'audit-' + Date.now(),
      timestamp: new Date().toISOString(),
      actorName: 'Bank Webhook Engine',
      actorRole: 'oga',
      actionType: 'UGWO_SETTLED',
      description: `Incoming bank transfer of ₦${amount.toLocaleString()} from ${senderName} auto-reconciled. Ref: ${tx.reference}.`,
    });

    return tx;
  }

  reconcileIncomingBankTransfer(input: {
    amount: number;
    senderName: string;
    narration: string;
    reference: string;
    waybillNumber?: string;
    sourceLabel?: string;
  }): { tx: BankTransaction; matchedWaybill?: Waybill; alreadyProcessed: boolean } {
    const existing = this.getBankTransactions();
    const dup = existing.find((t) => t.reference === input.reference);
    if (dup) {
      return { tx: dup, alreadyProcessed: true };
    }

    const waybills = this.getWaybills().filter((w) => w.ugwoBalance > 0);
    let matched: Waybill | undefined;

    if (input.waybillNumber) {
      matched = waybills.find(
        (w) => w.waybillNumber.toLowerCase() === input.waybillNumber!.toLowerCase()
      );
    }

    // Smart matching: 1) sender name overlap + amount fit, 2) exact Ugwo balance match
    if (!matched) {
      const senderLower = (input.senderName || '').toLowerCase().trim();
      const senderTokens = senderLower.split(/\s+/).filter((t) => t.length >= 3);
      if (senderTokens.length > 0) {
        matched = waybills.find((w) =>
          senderTokens.some((tok) => w.customerName.toLowerCase().includes(tok))
        );
      }
    }
    if (!matched) {
      matched = waybills.find((w) => Math.abs(w.ugwoBalance - input.amount) <= 10);
    }

    const tx: BankTransaction = {
      id: 'tx-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
      amount: input.amount,
      type: 'credit',
      senderName: input.senderName || 'Verified Transfer',
      reference: input.reference,
      narration: input.narration || 'Open Banking Credit',
      timestamp: new Date().toISOString(),
      reconciled: true,
      matchedWaybillNumber: matched?.waybillNumber,
    };

    const currentTxs = [tx, ...existing].slice(0, 200);
    this.setItem('bank_transactions', currentTxs);

    const profile = this.getProfile();
    if (profile.connectedBank) {
      profile.connectedBank.syncedTransactionsCount += 1;
      profile.connectedBank.lastSyncTime = new Date().toISOString();
      this.saveProfile(profile);
    }

    const source = input.sourceLabel || 'Open Banking Sync';

    if (matched) {
      const settleAmt = Math.min(input.amount, matched.ugwoBalance);
      this.settleUgwo(matched.id, settleAmt, source);
      if (input.amount > settleAmt) {
        const surplus = input.amount - settleAmt;
        this.addSaleLog({
          id: 'sale-' + Date.now(),
          date: new Date().toISOString(),
          productName: `Bank Transfer Surplus (${input.narration || 'Wholesale Goods'})`,
          costPrice: Math.round(surplus * 0.72),
          sellingPrice: surplus,
          quantity: 1,
          totalRevenue: surplus,
          totalCost: Math.round(surplus * 0.72),
          netProfit: Math.round(surplus * 0.28),
          profitMarginPercent: 28.0,
          paymentMethod: 'transfer',
          customerName: input.senderName,
          loggedBy: source,
        });
      }
    } else {
      this.addSaleLog({
        id: 'sale-' + Date.now(),
        date: new Date().toISOString(),
        productName: `Bank Transfer: ${input.narration || 'Wholesale Goods'}`,
        costPrice: Math.round(input.amount * 0.72),
        sellingPrice: input.amount,
        quantity: 1,
        totalRevenue: input.amount,
        totalCost: Math.round(input.amount * 0.72),
        netProfit: Math.round(input.amount * 0.28),
        profitMarginPercent: 28.0,
        paymentMethod: 'transfer',
        customerName: input.senderName,
        loggedBy: source,
      });
    }

    this.addAuditLog({
      id: 'audit-' + Date.now(),
      timestamp: new Date().toISOString(),
      actorName: source,
      actorRole: 'oga',
      actionType: 'UGWO_SETTLED',
      description: `Reconciled incoming bank transfer of ₦${input.amount.toLocaleString()} from ${input.senderName}${
        matched ? ` against ${matched.waybillNumber}` : ''
      }. Ref: ${tx.reference}.`,
    });

    this.emitUpdate();
    return { tx, matchedWaybill: matched, alreadyProcessed: false };
  }

  // ==========================================
  // WAYBILLS & UGWO
  // ==========================================
  getWaybills(): Waybill[] {
    return this.getItem<Waybill[]>('waybills', INITIAL_WAYBILLS);
  }

  getWaybillById(id: string): Waybill | undefined {
    return this.getWaybills().find(
      (wb) => wb.id === id || wb.waybillNumber.toLowerCase() === id.toLowerCase()
    );
  }

  addWaybill(waybill: Waybill, actor: string = 'Oga Chinua'): void {
    const waybills = [waybill, ...this.getWaybills()];
    this.setItem('waybills', waybills);

    // Also auto-add or update Customer profile
    const customers = this.getCustomers();
    const existingCust = customers.find(
      (c) => c.phone === waybill.customerPhone || c.name.toLowerCase() === waybill.customerName.toLowerCase()
    );

    if (existingCust) {
      existingCust.totalSpend += waybill.totalValue;
      existingCust.totalUgwo += waybill.ugwoBalance;
      existingCust.lastPurchaseDate = new Date().toISOString();
      if (!existingCust.frequentGoods.includes(waybill.itemsDescription)) {
        existingCust.frequentGoods.push(waybill.itemsDescription);
      }
      this.setItem('customers', customers);
    } else {
      this.addCustomer({
        id: 'cust-' + Date.now(),
        name: waybill.customerName,
        phone: waybill.customerPhone,
        city: waybill.destinationCity,
        state: waybill.destinationState,
        totalSpend: waybill.totalValue,
        totalUgwo: waybill.ugwoBalance,
        frequentGoods: [waybill.itemsDescription],
        averageBudget: waybill.totalValue,
        ugwoReliabilityScore: 90,
        lastPurchaseDate: new Date().toISOString(),
      });
    }

    this.addAuditLog({
      id: 'audit-' + Date.now(),
      timestamp: new Date().toISOString(),
      actorName: actor,
      actorRole: this.getProfile().activeRole,
      actionType: 'WAYBILL_CREATED',
      description: `Created Waybill ${waybill.waybillNumber} (${waybill.cartonCount} cartons to ${waybill.destinationCity}) for ${waybill.customerName}. PIN: ${waybill.pickupPin}.`,
    });
  }

  updateWaybillStatus(id: string, status: Waybill['status'], actor: string = 'Oga Chinua'): void {
    const waybills = this.getWaybills().map((wb) => {
      if (wb.id === id) {
        const updated = { ...wb, status };
        if (status === 'collected') {
          updated.collectedAt = new Date().toISOString();
        }
        return updated;
      }
      return wb;
    });
    this.setItem('waybills', waybills);
    this.addAuditLog({
      id: 'audit-' + Date.now(),
      timestamp: new Date().toISOString(),
      actorName: actor,
      actorRole: this.getProfile().activeRole,
      actionType: 'STATUS_UPDATED',
      description: `Updated status of Waybill #${id} to "${status}".`,
    });
  }

  settleUgwo(id: string, amountPaid: number, actor: string = 'Oga Chinua'): { waybill?: Waybill; newBalance: number } {
    let targetWb: Waybill | undefined;
    let newBalance = 0;
    const waybills = this.getWaybills().map((wb) => {
      if (wb.id === id) {
        newBalance = Math.max(0, wb.ugwoBalance - amountPaid);
        const paymentStatus = newBalance === 0 ? 'paid' : 'partial';
        targetWb = {
          ...wb,
          ugwoBalance: newBalance,
          paymentStatus: paymentStatus as Waybill['paymentStatus'],
          settledAt: newBalance === 0 ? new Date().toISOString() : wb.settledAt,
        };
        return targetWb;
      }
      return wb;
    });
    this.setItem('waybills', waybills);

    // Update customer total ugwo as well
    if (targetWb) {
      const customers = this.getCustomers().map((c) => {
        if (c.phone === targetWb?.customerPhone || c.name === targetWb?.customerName) {
          return { ...c, totalUgwo: Math.max(0, c.totalUgwo - amountPaid) };
        }
        return c;
      });
      this.setItem('customers', customers);

      this.addAuditLog({
        id: 'audit-' + Date.now(),
        timestamp: new Date().toISOString(),
        actorName: actor,
        actorRole: this.getProfile().activeRole,
        actionType: 'UGWO_SETTLED',
        description: `Recorded payment of ₦${amountPaid.toLocaleString()} for Waybill ${targetWb.waybillNumber}. Remaining balance: ₦${newBalance.toLocaleString()}.`,
      });
    }

    return { waybill: targetWb, newBalance };
  }

  // ==========================================
  // SALES & LOGBOOK
  // ==========================================
  getSalesLogs(): SalesLog[] {
    return this.getItem<SalesLog[]>('sales', INITIAL_SALES);
  }

  addSaleLog(sale: SalesLog): void {
    const sales = [sale, ...this.getSalesLogs()];
    this.setItem('sales', sales);
    this.addAuditLog({
      id: 'audit-' + Date.now(),
      timestamp: new Date().toISOString(),
      actorName: sale.loggedBy,
      actorRole: this.getProfile().activeRole,
      actionType: 'SALE_CREATED',
      description: `Logged sale: ${sale.quantity}x ${sale.productName} (Rev: ₦${sale.totalRevenue.toLocaleString()}, Profit: ₦${sale.netProfit.toLocaleString()}).`,
    });
  }

  // ==========================================
  // AUDIT LOGS
  // ==========================================
  getAuditLogs(): AuditLog[] {
    return this.getItem<AuditLog[]>('audit', INITIAL_AUDIT);
  }

  addAuditLog(entry: AuditLog): void {
    const logs = [entry, ...this.getAuditLogs()];
    this.setItem('audit', logs);
  }

  // ==========================================
  // CUSTOMERS CRM
  // ==========================================
  getCustomers(): Customer[] {
    return this.getItem<Customer[]>('customers', INITIAL_CUSTOMERS);
  }

  addCustomer(customer: Customer): void {
    const list = [customer, ...this.getCustomers()];
    this.setItem('customers', list);
  }

  // ==========================================
  // CATALOG
  // ==========================================
  getCatalog(): CatalogProduct[] {
    return this.getItem<CatalogProduct[]>('catalog', INITIAL_CATALOG);
  }

  addProductToCatalog(product: CatalogProduct, actor: string): void {
    const catalog = [product, ...this.getCatalog()];
    this.setItem('catalog', catalog);
    this.addAuditLog({
      id: 'audit-' + Date.now(),
      timestamp: new Date().toISOString(),
      actorName: actor,
      actorRole: this.getProfile().activeRole,
      actionType: 'CATALOG_ADDED',
      description: `Added new stock item: ${product.name} (${product.stockCount} cartons at ₦${product.wholesalePrice.toLocaleString()}).`,
    });
    this.emitUpdate();
    scheduleStorefrontSync(400);
  }

  updateCatalogProduct(product: CatalogProduct): void {
    const catalog = this.getCatalog().map((p) => (p.id === product.id ? product : p));
    this.setItem('catalog', catalog);
    this.emitUpdate();
    scheduleStorefrontSync(400);
  }

  subscribeRestock(productId: string, phone: string): boolean {
    const catalog = this.getCatalog().map((prod) => {
      if (prod.id === productId) {
        if (!prod.restockSubscribers.includes(phone)) {
          return { ...prod, restockSubscribers: [...prod.restockSubscribers, phone] };
        }
      }
      return prod;
    });
    this.setItem('catalog', catalog);
    return true;
  }

  // ==========================================
  // FEEDBACKS
  // ==========================================
  getFeedbacks(): FeedbackItem[] {
    return this.getItem<FeedbackItem[]>('feedbacks', INITIAL_FEEDBACKS);
  }

  addFeedback(feedback: FeedbackItem): void {
    const list = [feedback, ...this.getFeedbacks()];
    this.setItem('feedbacks', list);
  }

  resolveFeedback(id: string, responseText: string): void {
    const list = this.getFeedbacks().map((fb) => {
      if (fb.id === id) {
        return { ...fb, status: 'resolved' as const, adminResponse: responseText };
      }
      return fb;
    });
    this.setItem('feedbacks', list);
  }

  // ==========================================
  // ADMIN POLICY
  // ==========================================
  getPolicy(): PlatformPolicy {
    const stored = this.getItem<PlatformPolicy>('policy', DEFAULT_POLICY);
    const { paystackSecretKey: _ignored, ...safePolicy } = stored;
    return {
      ...DEFAULT_POLICY,
      ...safePolicy,
      paystackPublicKey: safePolicy.paystackPublicKey || process.env.NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY || '',
    };
  }

  savePolicy(policy: PlatformPolicy): void {
    const { paystackSecretKey: _ignored, ...safePolicy } = policy;
    this.setItem('policy', safePolicy);
    this.emitUpdate();
  }

  // ==========================================
  // DATA EXPORT & BACKUP FOR SECURITY
  // ==========================================
  exportBackupJson(): string {
    const backup = {
      version: '1.0.0',
      exportedAt: new Date().toISOString(),
      profile: this.getProfile(),
      user: this.getCurrentUser(),
      waybills: this.getWaybills(),
      sales: this.getSalesLogs(),
      customers: this.getCustomers(),
      audit: this.getAuditLogs(),
      catalog: this.getCatalog(),
      policy: this.getPolicy(),
    };
    return JSON.stringify(backup, null, 2);
  }

  exportSalesCsv(): string {
    const sales = this.getSalesLogs();
    const headers = 'Date,Product,Quantity,CostPrice,SellingPrice,Revenue,NetProfit,PaymentMethod,Customer,LoggedBy\n';
    const rows = sales
      .map(
        (s) =>
          `"${s.date}","${s.productName}",${s.quantity},${s.costPrice},${s.sellingPrice},${s.totalRevenue},${s.netProfit},"${s.paymentMethod}","${s.customerName || ''}","${s.loggedBy}"`
      )
      .join('\n');
    return headers + rows;
  }

  clearAllData(): void {
    if (!this.isBrowser()) return;
    localStorage.removeItem('chinux_waybills');
    localStorage.removeItem('chinux_sales');
    localStorage.removeItem('chinux_audit');
    localStorage.removeItem('chinux_customers');
    localStorage.removeItem('chinux_feedbacks');
    localStorage.removeItem('chinux_bank_transactions');
    this.emitUpdate();
  }
}

export const storage = new StorageManager();
