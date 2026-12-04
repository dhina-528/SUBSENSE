import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_ROOT = path.resolve(__dirname, '..');

function loadTsModule(relativePath, stubs = {}) {
  const fullPath = path.join(FRONTEND_ROOT, relativePath);
  const source = fs.readFileSync(fullPath, 'utf-8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
    fileName: fullPath,
  });

  const mod = { exports: {} };
  const localRequire = (specifier) => {
    if (stubs[specifier]) return stubs[specifier];
    if (specifier === '@/lib/formatters') return loadTsModule('src/lib/formatters.ts');
    if (specifier === '@/lib/calculator') return loadTsModule('src/lib/calculator.ts');
    if (specifier === '@/types') return {};
    throw new Error(`Unexpected require inside unit test: ${specifier}`);
  };

  const fn = new vm.Script(
    `(function(exports, require, module, __filename, __dirname) {\n${transpiled.outputText}\n})`,
    { filename: fullPath }
  ).runInThisContext();

  fn(mod.exports, localRequire, mod, fullPath, path.dirname(fullPath));
  return mod.exports;
}

test('validatePasswordPolicy enforces strictly > 8 chars and complexity', () => {
  const { validatePasswordPolicy } = loadTsModule('src/lib/validation.ts');

  // Exactly 8 chars must fail per spec (> 8 chars required)
  const eightChars = validatePasswordPolicy('Abcd12!@');
  assert.equal(eightChars.minLength, false);
  assert.equal(eightChars.isValid, false);

  // Missing special character
  const noSpecial = validatePasswordPolicy('Abcdefg12');
  assert.equal(noSpecial.hasSpecialChar, false);
  assert.equal(noSpecial.isValid, false);

  // 9+ chars with upper, lower, special passes
  const strong = validatePasswordPolicy('Admin#2026!');
  assert.equal(strong.minLength, true);
  assert.equal(strong.hasUppercase, true);
  assert.equal(strong.hasLowercase, true);
  assert.equal(strong.hasSpecialChar, true);
  assert.equal(strong.isValid, true);
});

test('RBAC helper guards enforce ADMIN vs STAFF vs CUSTOMER permissions', () => {
  const {
    canConfigureTaxesAndDiscounts,
    canCreateStaffAccounts,
    canManageQuotations,
    canTriggerBillingRun,
  } = loadTsModule('src/lib/validation.ts');

  assert.equal(canConfigureTaxesAndDiscounts('ADMIN'), true);
  assert.equal(canConfigureTaxesAndDiscounts('STAFF'), false);
  assert.equal(canConfigureTaxesAndDiscounts('CUSTOMER'), false);

  assert.equal(canCreateStaffAccounts('ADMIN'), true);
  assert.equal(canCreateStaffAccounts('STAFF'), false);

  assert.equal(canManageQuotations('ADMIN'), true);
  assert.equal(canManageQuotations('STAFF'), true);
  assert.equal(canManageQuotations('CUSTOMER'), false);

  assert.equal(canTriggerBillingRun('STAFF'), true);
  assert.equal(canTriggerBillingRun('CUSTOMER'), false);
});

test('calculateLineTotal and duplicate billing period idempotency key behave accurately', () => {
  const { calculateLineTotal, isDuplicateInvoicePeriod } = loadTsModule('src/lib/calculator.ts');

  const calc = calculateLineTotal(250, 2, 10, 50);
  // 250 * 2 = 500; minus 50 discount = 450; 10% tax = 45; total = 495
  assert.equal(calc.subtotal, 500);
  assert.equal(calc.discountAmount, 50);
  assert.equal(calc.taxAmount, 45);
  assert.equal(calc.lineTotal, 495);

  const existing = [
    {
      subscriptionId: 'sub-1',
      periodStart: '2026-01-01',
      periodEnd: '2026-02-01',
      status: 'CONFIRMED',
    },
    {
      subscriptionId: 'sub-1',
      periodStart: '2026-02-01',
      periodEnd: '2026-03-01',
      status: 'CANCELLED',
    },
  ];

  assert.equal(isDuplicateInvoicePeriod(existing, 'sub-1', '2026-01-01', '2026-02-01'), true);
  assert.equal(isDuplicateInvoicePeriod(existing, 'sub-1', '2026-02-01', '2026-03-01'), false);
  assert.equal(isDuplicateInvoicePeriod(existing, 'sub-1', '2026-03-01', '2026-04-01'), false);
});

test('exportRevenueReportCsv neutralizes CSV formula injection payloads', () => {
  let capturedCsv = '';
  globalThis.window = globalThis;
  globalThis.Blob = class MockBlob {
    constructor(parts) {
      capturedCsv = parts.join('');
    }
  };
  globalThis.URL = {
    createObjectURL: () => 'blob:mock',
    revokeObjectURL: () => {},
  };
  const mockLink = { href: '', download: '', setAttribute: () => {}, click: () => {} };
  globalThis.document = {
    createElement: () => mockLink,
    body: { appendChild: () => {}, removeChild: () => {} },
  };

  const { exportRevenueReportCsv } = loadTsModule('src/lib/exportCsv.ts');
  const count = exportRevenueReportCsv({
    period: 'year',
    subscriptions: [
      {
        id: 's1',
        subscriptionNumber: 'SUB-001',
        customerName: '=CMD|calc',
        planName: '+Enterprise',
        status: 'ACTIVE',
        startDate: '2026-01-01',
        expiryDate: '2026-12-31',
        grandTotal: 1200,
      },
    ],
    invoices: [],
    payments: [],
  });

  assert.equal(count, 1);
  assert.ok(capturedCsv.includes('"\'=CMD|calc"'));
  assert.ok(capturedCsv.includes('"\'+Enterprise"'));
});

test('formatCurrency supports INR and paise conversion matches backend server integer paise', () => {
  const { formatCurrency } = loadTsModule('src/lib/formatters.ts');
  const { formatPaiseToInr } = loadTsModule('src/lib/razorpay.ts', {
    '@/lib/api': { apiRequest: async () => ({}) },
  });

  const inrFormatted = formatCurrency(550, 'INR');
  assert.ok(inrFormatted.includes('550.00'));
  assert.ok(inrFormatted.includes('₹'));

  const paiseFormatted = formatPaiseToInr(55000);
  assert.ok(paiseFormatted.includes('550.00'));
  assert.ok(paiseFormatted.includes('₹'));
});

test('login page gates dev quick-fill credentials out of production builds', () => {
  const loginSource = fs.readFileSync(path.join(FRONTEND_ROOT, 'src/app/login/page.tsx'), 'utf-8');
  assert.ok(loginSource.includes("process.env.NODE_ENV !== 'production'"));
  assert.ok(loginSource.includes("process.env.NEXT_PUBLIC_APP_ENV !== 'production'"));
});
