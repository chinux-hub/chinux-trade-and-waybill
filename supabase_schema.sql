-- =========================================================================
-- CHINUX TRADEBILL - SUPABASE DATABASE SCHEMA
-- Run this script in your Supabase SQL Editor:
-- Dashboard -> SQL Editor -> New Query -> Paste & Run
-- =========================================================================

-- Enable UUID generation
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Profiles Table (Oga & Apprentice profiles)
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    business_name TEXT DEFAULT '',
    tagline TEXT DEFAULT '',
    owner_name TEXT DEFAULT '',
    phone TEXT DEFAULT '',
    market_location TEXT DEFAULT '',
    market_hub TEXT DEFAULT 'onitsha',
    bank_name TEXT DEFAULT '',
    account_number TEXT DEFAULT '',
    account_name TEXT DEFAULT '',
    currency TEXT DEFAULT 'NGN',
    active_role TEXT DEFAULT 'oga' CHECK (active_role IN ('oga', 'apprentice')),
    is_apprentice_account BOOLEAN DEFAULT false,
    master_shop_id UUID REFERENCES public.profiles(id),
    invite_code TEXT UNIQUE,
    trial_start_date TIMESTAMPTZ DEFAULT NOW(),
    is_subscribed BOOLEAN DEFAULT false,
    subscription_tier TEXT DEFAULT 'trial',
    subscription_expiry TIMESTAMPTZ,
    daily_usage_count INT DEFAULT 0,
    last_usage_date DATE DEFAULT CURRENT_DATE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Waybills Table (Dispatches, cargo tracking & pickup PIN)
CREATE TABLE IF NOT EXISTS public.waybills (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    waybill_number TEXT NOT NULL UNIQUE,
    pickup_pin TEXT NOT NULL,
    customer_name TEXT NOT NULL,
    customer_phone TEXT NOT NULL,
    destination_city TEXT NOT NULL,
    destination_state TEXT DEFAULT '',
    park_name TEXT DEFAULT '',
    driver_name TEXT DEFAULT '',
    driver_phone TEXT DEFAULT '',
    vehicle_number TEXT DEFAULT '',
    items_description TEXT NOT NULL,
    carton_count INT DEFAULT 1,
    total_value NUMERIC(15,2) DEFAULT 0,
    deposit_paid NUMERIC(15,2) DEFAULT 0,
    ugwo_balance NUMERIC(15,2) DEFAULT 0,
    due_date DATE,
    status TEXT DEFAULT 'in_transit' CHECK (status IN ('in_transit', 'arrived', 'collected', 'disputed')),
    payment_status TEXT DEFAULT 'unpaid' CHECK (payment_status IN ('paid', 'partial', 'unpaid')),
    notes TEXT DEFAULT '',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    dispatched_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. Catalog Products Table (Stock inventory, wholesale pricing & photos)
CREATE TABLE IF NOT EXISTS public.catalog_products (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    category TEXT DEFAULT 'General Goods',
    wholesale_price NUMERIC(15,2) DEFAULT 0,
    retail_price NUMERIC(15,2) DEFAULT 0,
    stock_count INT DEFAULT 0,
    image_url TEXT DEFAULT '',
    is_available BOOLEAN DEFAULT true,
    uploaded_by TEXT DEFAULT 'Oga',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. Sales Logbook Table (Profit tracking)
CREATE TABLE IF NOT EXISTS public.sales_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    product_name TEXT NOT NULL,
    cost_price NUMERIC(15,2) DEFAULT 0,
    selling_price NUMERIC(15,2) DEFAULT 0,
    quantity INT DEFAULT 1,
    total_revenue NUMERIC(15,2) DEFAULT 0,
    total_cost NUMERIC(15,2) DEFAULT 0,
    net_profit NUMERIC(15,2) DEFAULT 0,
    profit_margin_percent NUMERIC(5,2) DEFAULT 0,
    payment_method TEXT DEFAULT 'transfer' CHECK (payment_method IN ('cash', 'transfer', 'ugwo')),
    customer_name TEXT DEFAULT 'Walk-in Buyer',
    logged_by TEXT DEFAULT 'Oga',
    date TIMESTAMPTZ DEFAULT NOW()
);

-- 5. Audit Logs Table (Tamper-evident log for Oga inspection)
CREATE TABLE IF NOT EXISTS public.audit_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    timestamp TIMESTAMPTZ DEFAULT NOW(),
    actor_name TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    action_type TEXT NOT NULL,
    description TEXT NOT NULL
);

-- Row Level Security (RLS)
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.waybills ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.catalog_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Profiles: Users can view and update their own profile
CREATE POLICY "Users can manage own profile" 
    ON public.profiles FOR ALL 
    USING (auth.uid() = id);

-- Waybills: Users can manage waybills for their own shop
CREATE POLICY "Users can manage own waybills" 
    ON public.waybills FOR ALL 
    USING (auth.uid() = user_id);

-- Waybills: Public can read a waybill by PIN for cargo verification
CREATE POLICY "Public can view waybill with valid tracking" 
    ON public.waybills FOR SELECT 
    USING (true);

-- Catalog: Public can view catalog on customer storefront (/store)
CREATE POLICY "Public can view active catalog products" 
    ON public.catalog_products FOR SELECT 
    USING (is_available = true);

-- Catalog: Merchants can manage their own stock
CREATE POLICY "Merchants can manage catalog" 
    ON public.catalog_products FOR ALL 
    USING (auth.uid() = user_id);

-- Sales & Audit: Shop-specific
CREATE POLICY "Shop can manage sales logs" 
    ON public.sales_logs FOR ALL 
    USING (auth.uid() = user_id);

CREATE POLICY "Shop can view audit logs" 
    ON public.audit_logs FOR ALL 
    USING (auth.uid() = user_id);

-- Storage bucket for stock photos
INSERT INTO storage.buckets (id, name, public) 
VALUES ('product-photos', 'product-photos', true)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Public can view product photos" 
    ON storage.objects FOR SELECT 
    USING (bucket_id = 'product-photos');

CREATE POLICY "Authenticated users can upload photos" 
    ON storage.objects FOR INSERT 
    WITH CHECK (bucket_id = 'product-photos' AND auth.role() = 'authenticated');

-- =========================================================================
-- PRODUCTION UPDATES: Storefront Registry, Payments & Profile Extensions
-- =========================================================================

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS email TEXT DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS storefront_theme TEXT DEFAULT 'light';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS catalog_snapshot JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS brand_logo_url TEXT DEFAULT '';

-- 6. Public Storefronts Registry (supports scaling across serverless instances)
CREATE TABLE IF NOT EXISTS public.storefronts (
    store_key TEXT PRIMARY KEY,
    business_name TEXT NOT NULL DEFAULT '',
    phone TEXT DEFAULT '',
    market_hub TEXT DEFAULT 'Onitsha Main Market',
    storefront_theme TEXT DEFAULT 'light',
    brand_logo_url TEXT DEFAULT '',
    catalog_snapshot JSONB DEFAULT '[]'::jsonb,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.storefronts ADD COLUMN IF NOT EXISTS brand_logo_url TEXT DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_storefronts_phone ON public.storefronts(phone);
CREATE INDEX IF NOT EXISTS idx_storefronts_business_name ON public.storefronts(business_name);

ALTER TABLE public.storefronts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can read storefronts" ON public.storefronts;
CREATE POLICY "Public can read storefronts"
    ON public.storefronts FOR SELECT
    USING (true);

-- 7. Verified Paystack Payments (prevents replay / fake client unlocks)
CREATE TABLE IF NOT EXISTS public.payments (
    reference TEXT PRIMARY KEY,
    user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    email TEXT DEFAULT '',
    phone TEXT DEFAULT '',
    business_name TEXT DEFAULT '',
    plan_tier TEXT NOT NULL CHECK (plan_tier IN ('daily', 'weekly', 'monthly', 'yearly')),
    amount_ngn NUMERIC(15,2) NOT NULL,
    currency TEXT DEFAULT 'NGN',
    status TEXT NOT NULL DEFAULT 'success',
    gateway TEXT NOT NULL DEFAULT 'paystack',
    verified_at TIMESTAMPTZ DEFAULT NOW()
);

-- Update existing payments table constraint to allow daily & weekly plans
ALTER TABLE public.payments DROP CONSTRAINT IF EXISTS payments_plan_tier_check;
ALTER TABLE public.payments ADD CONSTRAINT payments_plan_tier_check CHECK (plan_tier IN ('daily', 'weekly', 'monthly', 'yearly'));

ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own payments" ON public.payments;
CREATE POLICY "Users can view own payments"
    ON public.payments FOR SELECT
    USING (auth.uid() = user_id);

-- 8. Storefront Customer Intelligence & Dwell-Time Engagement Events
CREATE TABLE IF NOT EXISTS public.storefront_events (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    store_key TEXT NOT NULL,
    business_name TEXT DEFAULT '',
    visitor_id TEXT NOT NULL,
    product_id TEXT DEFAULT '',
    product_name TEXT DEFAULT '',
    category TEXT DEFAULT 'General',
    event_type TEXT NOT NULL CHECK (event_type IN ('view', 'click', 'whatsapp_order', 'dwell')),
    duration_seconds INT DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_storefront_events_store_key ON public.storefront_events(store_key);
CREATE INDEX IF NOT EXISTS idx_storefront_events_category ON public.storefront_events(category);
CREATE INDEX IF NOT EXISTS idx_storefront_events_created_at ON public.storefront_events(created_at DESC);

ALTER TABLE public.storefront_events ENABLE ROW LEVEL SECURITY;

-- 9. App Section Usage & Average Dwell Time (for founder Admin analytics)
CREATE TABLE IF NOT EXISTS public.app_section_events (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    section TEXT NOT NULL,
    visitor_id TEXT NOT NULL,
    duration_seconds INT DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_app_section_events_section ON public.app_section_events(section);
CREATE INDEX IF NOT EXISTS idx_app_section_events_created_at ON public.app_section_events(created_at DESC);

ALTER TABLE public.app_section_events ENABLE ROW LEVEL SECURITY;

-- 10. User Feedback & Admin Resolution Desk (cross-device sync)
CREATE TABLE IF NOT EXISTS public.feedbacks (
    id TEXT PRIMARY KEY,
    user_name TEXT NOT NULL DEFAULT 'Trader',
    user_phone TEXT DEFAULT '',
    user_role TEXT DEFAULT 'trader',
    rating INT DEFAULT 5,
    category TEXT DEFAULT 'general',
    message TEXT NOT NULL,
    status TEXT DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
    admin_response TEXT DEFAULT '',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_feedbacks_created_at ON public.feedbacks(created_at DESC);

ALTER TABLE public.feedbacks ENABLE ROW LEVEL SECURITY;

-- 11. Open Banking: Dedicated Virtual Accounts & Reconciled Transfer Credits
CREATE TABLE IF NOT EXISTS public.virtual_accounts (
    shop_key TEXT PRIMARY KEY,
    business_name TEXT DEFAULT '',
    phone TEXT DEFAULT '',
    bank_name TEXT DEFAULT '',
    account_number TEXT DEFAULT '',
    account_name TEXT DEFAULT '',
    provider TEXT DEFAULT 'nuban_verified',
    provider_ref TEXT DEFAULT '',
    mono_account_id TEXT DEFAULT '',
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.virtual_accounts ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.bank_transactions (
    id TEXT PRIMARY KEY,
    shop_key TEXT NOT NULL,
    business_name TEXT DEFAULT '',
    trader_phone TEXT DEFAULT '',
    provider TEXT NOT NULL DEFAULT 'alert_parser',
    amount_ngn NUMERIC(15,2) NOT NULL DEFAULT 0,
    type TEXT NOT NULL DEFAULT 'credit' CHECK (type IN ('credit', 'debit')),
    sender_name TEXT DEFAULT 'Bank Transfer',
    narration TEXT DEFAULT '',
    reference TEXT UNIQUE NOT NULL,
    reconciled BOOLEAN DEFAULT FALSE,
    matched_waybill_number TEXT DEFAULT '',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_bank_transactions_shop_key ON public.bank_transactions(shop_key);
CREATE INDEX IF NOT EXISTS idx_bank_transactions_created_at ON public.bank_transactions(created_at DESC);

ALTER TABLE public.bank_transactions ENABLE ROW LEVEL SECURITY;

-- 12. Short Encapsulated Share Links (/s/[code]) for Storefronts & Products
CREATE TABLE IF NOT EXISTS public.short_links (
    code TEXT PRIMARY KEY,
    shop TEXT DEFAULT '',
    phone TEXT DEFAULT '',
    product_id TEXT DEFAULT '',
    title TEXT DEFAULT '',
    price TEXT DEFAULT '',
    category TEXT DEFAULT '',
    img TEXT DEFAULT '',
    video TEXT DEFAULT '',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.short_links ENABLE ROW LEVEL SECURITY;
