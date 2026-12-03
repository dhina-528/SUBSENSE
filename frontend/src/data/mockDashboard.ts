export type DashboardPeriod = '30d' | 'quarter' | 'year' | 'all';

export interface DashboardKpiSnapshot {
  revenue: string;
  revenueChange: string;
  revenueComparison: string;
  activeSubs: string;
  subsChange: string;
  subsComparison: string;
  outstanding: string;
  outstandingChange: string;
  outstandingComparison: string;
  overdue: string;
  overdueBadge: string;
  overdueComparison: string;
}

export interface RevenueSeriesPoint {
  month: string;
  mrr: number;
  collected: number;
  target: number;
}

export interface SubscriptionGrowthPoint {
  month: string;
  active: number;
  newSubs: number;
  churned: number;
}

export interface RevenueBreakdownItem {
  name: string;
  sku: string;
  amount: number;
  share: number;
  growth: string;
  color: string;
  barColor: string;
}

export interface UpcomingRenewalItem {
  id: string;
  subNumber: string;
  customer: string;
  plan: string;
  expiryDate: string;
  daysLeft: number;
  value: number;
  autoRenew: boolean;
}

export interface DashboardActivityItem {
  id: string;
  title: string;
  description: string;
  time: string;
  iconType: 'repeat' | 'receipt' | 'credit-card' | 'alert' | 'tag';
  color: string;
}

export const mockDashboardKpis: Record<DashboardPeriod, DashboardKpiSnapshot> = {
  '30d': {
    revenue: '$22,862.40',
    revenueChange: '+8.2%',
    revenueComparison: '+$1,740 vs last 30d',
    activeSubs: '142 Accounts',
    subsChange: '+3.5%',
    subsComparison: '+5 net activations',
    outstanding: '$22,862.40',
    outstandingChange: '1 Invoice',
    outstandingComparison: 'Due within 15 days',
    overdue: '$6,495.00',
    overdueBadge: 'Critical',
    overdueComparison: '1 draft invoice pending',
  },
  quarter: {
    revenue: '$45,840.00',
    revenueChange: '+14.6%',
    revenueComparison: '+$5,820 vs last quarter',
    activeSubs: '142 Accounts',
    subsChange: '+9.2%',
    subsComparison: '+12 net activations',
    outstanding: '$22,862.40',
    outstandingChange: '-2.1%',
    outstandingComparison: 'Receivables stable',
    overdue: '$6,495.00',
    overdueBadge: 'Action Req',
    overdueComparison: '2 invoices under review',
  },
  year: {
    revenue: '$58,372.40',
    revenueChange: '+18.4%',
    revenueComparison: '+$9,082 vs prior period',
    activeSubs: '142 Accounts',
    subsChange: '+12.5%',
    subsComparison: '+16 net new accounts',
    outstanding: '$22,862.40',
    outstandingChange: '1 Confirmed',
    outstandingComparison: 'Active billing run',
    overdue: '$6,495.00',
    overdueBadge: 'Follow-up',
    overdueComparison: '1 draft awaiting confirm',
  },
  all: {
    revenue: '$148,290.00',
    revenueChange: '+32.1%',
    revenueComparison: 'All-time platform growth',
    activeSubs: '142 Accounts',
    subsChange: '+42.0%',
    subsComparison: 'Portfolio baseline',
    outstanding: '$22,862.40',
    outstandingChange: 'Current',
    outstandingComparison: 'Receivables under review',
    overdue: '$6,495.00',
    overdueBadge: 'Review',
    overdueComparison: 'Historical draft total',
  },
};

export const mockRevenueSeries: Record<DashboardPeriod, RevenueSeriesPoint[]> = {
  '30d': [
    { month: 'Oct 01', mrr: 4200, collected: 3800, target: 4500 },
    { month: 'Oct 08', mrr: 4320, collected: 4100, target: 4500 },
    { month: 'Oct 15', mrr: 4410, collected: 4250, target: 4500 },
    { month: 'Oct 22', mrr: 4450, collected: 4380, target: 4500 },
    { month: 'Oct 31', mrr: 4490, collected: 4420, target: 4500 },
  ],
  quarter: [
    { month: 'Aug 2026', mrr: 3800, collected: 3450, target: 4000 },
    { month: 'Sep 2026', mrr: 4150, collected: 3950, target: 4200 },
    { month: 'Oct 2026', mrr: 4490, collected: 4420, target: 4500 },
  ],
  year: [
    { month: 'Jan', mrr: 2400, collected: 2100, target: 2500 },
    { month: 'Feb', mrr: 2650, collected: 2400, target: 2800 },
    { month: 'Mar', mrr: 2900, collected: 2750, target: 3000 },
    { month: 'Apr', mrr: 3100, collected: 2950, target: 3300 },
    { month: 'May', mrr: 3350, collected: 3100, target: 3500 },
    { month: 'Jun', mrr: 3500, collected: 3400, target: 3800 },
    { month: 'Jul', mrr: 3680, collected: 3550, target: 4000 },
    { month: 'Aug', mrr: 3800, collected: 3700, target: 4200 },
    { month: 'Sep', mrr: 4150, collected: 4000, target: 4300 },
    { month: 'Oct', mrr: 4490, collected: 4420, target: 4500 },
  ],
  all: [
    { month: 'Q1 25', mrr: 1400, collected: 1300, target: 1500 },
    { month: 'Q2 25', mrr: 1800, collected: 1700, target: 2000 },
    { month: 'Q3 25', mrr: 2100, collected: 2000, target: 2200 },
    { month: 'Q4 25', mrr: 2400, collected: 2300, target: 2500 },
    { month: 'Q1 26', mrr: 2900, collected: 2750, target: 3000 },
    { month: 'Q2 26', mrr: 3500, collected: 3400, target: 3800 },
    { month: 'Q3 26', mrr: 4150, collected: 4000, target: 4300 },
    { month: 'Q4 26', mrr: 4490, collected: 4420, target: 4500 },
  ],
};

export const mockSubscriptionGrowth: Record<DashboardPeriod, SubscriptionGrowthPoint[]> = {
  '30d': [
    { month: 'Week 1', active: 132, newSubs: 6, churned: 1 },
    { month: 'Week 2', active: 136, newSubs: 5, churned: 1 },
    { month: 'Week 3', active: 139, newSubs: 4, churned: 1 },
    { month: 'Week 4', active: 142, newSubs: 5, churned: 2 },
  ],
  quarter: [
    { month: 'Aug', active: 125, newSubs: 14, churned: 3 },
    { month: 'Sep', active: 134, newSubs: 16, churned: 4 },
    { month: 'Oct', active: 142, newSubs: 12, churned: 2 },
  ],
  year: [
    { month: 'Jan', active: 92, newSubs: 10, churned: 2 },
    { month: 'Feb', active: 98, newSubs: 8, churned: 2 },
    { month: 'Mar', active: 105, newSubs: 11, churned: 3 },
    { month: 'Apr', active: 110, newSubs: 9, churned: 1 },
    { month: 'May', active: 116, newSubs: 12, churned: 4 },
    { month: 'Jun', active: 120, newSubs: 8, churned: 2 },
    { month: 'Jul', active: 124, newSubs: 9, churned: 3 },
    { month: 'Aug', active: 128, newSubs: 11, churned: 2 },
    { month: 'Sep', active: 135, newSubs: 12, churned: 3 },
    { month: 'Oct', active: 142, newSubs: 14, churned: 2 },
  ],
  all: [
    { month: '2024', active: 65, newSubs: 45, churned: 12 },
    { month: '2025', active: 95, newSubs: 58, churned: 15 },
    { month: '2026', active: 142, newSubs: 64, churned: 11 },
  ],
};

export const mockRevenueBreakdownByPeriod: Record<DashboardPeriod, RevenueBreakdownItem[]> = {
  '30d': [
    {
      name: 'Brightloop Enterprise ERP (Base)',
      sku: 'BL-ERP-STD',
      amount: 10620.0,
      share: 46.5,
      growth: '+7.4%',
      color: 'bg-crimson',
      barColor: 'from-crimson to-crimson-bright',
    },
    {
      name: 'Odoo Ecosystem Variant (+ $560)',
      sku: 'BL-ERP-ODOO-560',
      amount: 8962.4,
      share: 39.2,
      growth: '+12.1%',
      color: 'bg-burgundy',
      barColor: 'from-burgundy to-burgundy-light',
    },
    {
      name: 'Real-Time Revenue Analytics Add-on',
      sku: 'BL-ANL-200',
      amount: 1920.0,
      share: 8.4,
      growth: '+4.5%',
      color: 'bg-stone-grey-dark',
      barColor: 'from-stone-grey-dark to-stone-grey',
    },
    {
      name: '24/7 Priority SLA Support',
      sku: 'BL-SUP-300',
      amount: 1360.0,
      share: 5.9,
      growth: '+2.0%',
      color: 'bg-espresso',
      barColor: 'from-espresso to-espresso-light',
    },
  ],
  quarter: [
    {
      name: 'Brightloop Enterprise ERP (Base)',
      sku: 'BL-ERP-STD',
      amount: 21315.6,
      share: 46.5,
      growth: '+11.8%',
      color: 'bg-crimson',
      barColor: 'from-crimson to-crimson-bright',
    },
    {
      name: 'Odoo Ecosystem Variant (+ $560)',
      sku: 'BL-ERP-ODOO-560',
      amount: 17969.28,
      share: 39.2,
      growth: '+22.4%',
      color: 'bg-burgundy',
      barColor: 'from-burgundy to-burgundy-light',
    },
    {
      name: 'Real-Time Revenue Analytics Add-on',
      sku: 'BL-ANL-200',
      amount: 3850.56,
      share: 8.4,
      growth: '+6.9%',
      color: 'bg-stone-grey-dark',
      barColor: 'from-stone-grey-dark to-stone-grey',
    },
    {
      name: '24/7 Priority SLA Support',
      sku: 'BL-SUP-300',
      amount: 2704.56,
      share: 5.9,
      growth: '+3.2%',
      color: 'bg-espresso',
      barColor: 'from-espresso to-espresso-light',
    },
  ],
  year: [
    {
      name: 'Brightloop Enterprise ERP (Base)',
      sku: 'BL-ERP-STD',
      amount: 27120.0,
      share: 46.5,
      growth: '+14.2%',
      color: 'bg-crimson',
      barColor: 'from-crimson to-crimson-bright',
    },
    {
      name: 'Odoo Ecosystem Variant (+ $560)',
      sku: 'BL-ERP-ODOO-560',
      amount: 22862.4,
      share: 39.2,
      growth: '+28.5%',
      color: 'bg-burgundy',
      barColor: 'from-burgundy to-burgundy-light',
    },
    {
      name: 'Real-Time Revenue Analytics Add-on',
      sku: 'BL-ANL-200',
      amount: 4900.0,
      share: 8.4,
      growth: '+9.1%',
      color: 'bg-stone-grey-dark',
      barColor: 'from-stone-grey-dark to-stone-grey',
    },
    {
      name: '24/7 Priority SLA Support',
      sku: 'BL-SUP-300',
      amount: 3490.0,
      share: 5.9,
      growth: '+4.0%',
      color: 'bg-espresso',
      barColor: 'from-espresso to-espresso-light',
    },
  ],
  all: [
    {
      name: 'Brightloop Enterprise ERP (Base)',
      sku: 'BL-ERP-STD',
      amount: 68954.85,
      share: 46.5,
      growth: '+24.0%',
      color: 'bg-crimson',
      barColor: 'from-crimson to-crimson-bright',
    },
    {
      name: 'Odoo Ecosystem Variant (+ $560)',
      sku: 'BL-ERP-ODOO-560',
      amount: 58129.68,
      share: 39.2,
      growth: '+41.2%',
      color: 'bg-burgundy',
      barColor: 'from-burgundy to-burgundy-light',
    },
    {
      name: 'Real-Time Revenue Analytics Add-on',
      sku: 'BL-ANL-200',
      amount: 12456.36,
      share: 8.4,
      growth: '+16.8%',
      color: 'bg-stone-grey-dark',
      barColor: 'from-stone-grey-dark to-stone-grey',
    },
    {
      name: '24/7 Priority SLA Support',
      sku: 'BL-SUP-300',
      amount: 8749.11,
      share: 5.9,
      growth: '+11.5%',
      color: 'bg-espresso',
      barColor: 'from-espresso to-espresso-light',
    },
  ],
};

export const mockUpcomingRenewals: UpcomingRenewalItem[] = [
  {
    id: 'sub-03',
    subNumber: 'SUB-2026-0103',
    customer: 'FinFlow Technologies Ltd',
    plan: 'Enterprise Annual Contract',
    expiryDate: '2026-12-31',
    daysLeft: 61,
    value: 31020.0,
    autoRenew: true,
  },
  {
    id: 'sub-01',
    subNumber: 'SUB-2026-0101',
    customer: 'Apex Logistics Inc.',
    plan: 'Growth Monthly Plan (Odoo Variant)',
    expiryDate: '2027-02-28',
    daysLeft: 120,
    value: 22862.4,
    autoRenew: true,
  },
  {
    id: 'sub-02',
    subNumber: 'SUB-2026-0102',
    customer: 'Lumina Creative Studio',
    plan: 'Growth Monthly Plan (Standard)',
    expiryDate: '2027-10-31',
    daysLeft: 365,
    value: 6495.0,
    autoRenew: false,
  },
];

export const mockDashboardActivities: DashboardActivityItem[] = [
  {
    id: 'act-01',
    title: 'Quotation Converted',
    description: 'QT-2026-0088 converted into confirmed subscription SUB-2026-0102 for Lumina Studio.',
    time: '12 minutes ago',
    iconType: 'repeat',
    color: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  {
    id: 'act-02',
    title: 'Recurring Invoice Generated',
    description: 'INV-2026-0899 drafted with Texas State Sales Tax (8.25%) applied.',
    time: '45 minutes ago',
    iconType: 'receipt',
    color: 'bg-blue-50 text-blue-800 border-blue-200',
  },
  {
    id: 'act-03',
    title: 'ACH Payment Reconciled',
    description: '$22,862.40 settled against invoice INV-2026-0801 for Apex Logistics.',
    time: '2 hours ago',
    iconType: 'credit-card',
    color: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  {
    id: 'act-04',
    title: 'Renewal Friction Detected',
    description: 'AI model flagged overdue invoice risk for Apex Logistics contract review.',
    time: '3 hours ago',
    iconType: 'alert',
    color: 'bg-red-50 text-crimson border-crimson/20',
  },
  {
    id: 'act-05',
    title: 'Odoo Variant Configured',
    description: 'Odoo Ecosystem Connector (+$560) variant added to Enterprise ERP catalog.',
    time: '5 hours ago',
    iconType: 'tag',
    color: 'bg-purple-50 text-purple-800 border-purple-200',
  },
];
