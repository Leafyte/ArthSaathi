import { Platform } from 'react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import {
  CoreBill,
  CoreEarningGoal,
  CoreTransaction,
  formatINR,
  getCategoryMeta,
  WalletBalances,
} from '../core';

export interface PdfExportParams {
  userName: string;
  phone: string;
  occupation: string;
  fromDate: string; // YYYY-MM-DD (inclusive)
  toDate: string; // YYYY-MM-DD (inclusive)
  wallets: WalletBalances;
  transactions: CoreTransaction[];
  bills: CoreBill[];
  earningGoals: CoreEarningGoal[];
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildStatementHtml(params: PdfExportParams): {
  html: string;
  matchedTransactions: number;
  totalIncomePaise: number;
  totalExpensePaise: number;
} {
  const { fromDate, toDate } = params;

  const filteredTx = params.transactions
    .filter((tx) => {
      const d = tx.occurredAt.slice(0, 10);
      return d >= fromDate && d <= toDate;
    })
    .sort((a, b) => (a.occurredAt > b.occurredAt ? 1 : -1));

  const filteredBills = params.bills
    .filter((b) => (b.dueDate >= fromDate && b.dueDate <= toDate) || b.status === 'unpaid')
    .sort((a, b) => (a.dueDate > b.dueDate ? 1 : -1));

  const filteredGoals = params.earningGoals
    .filter((g) => (g.targetDate >= fromDate && g.targetDate <= toDate) || g.status === 'active')
    .sort((a, b) =>
      `${a.targetDate} ${a.targetTime}` > `${b.targetDate} ${b.targetTime}` ? 1 : -1,
    );

  let totalIncomePaise = 0;
  let totalExpensePaise = 0;
  const byCategory = new Map<string, { type: string; totalPaise: number; count: number }>();

  for (const tx of filteredTx) {
    if (tx.type === 'income') totalIncomePaise += tx.amountPaise;
    else totalExpensePaise += tx.amountPaise;

    const entry = byCategory.get(tx.category) ?? { type: tx.type, totalPaise: 0, count: 0 };
    entry.totalPaise += tx.amountPaise;
    entry.count += 1;
    byCategory.set(tx.category, entry);
  }

  const netSurplusPaise = totalIncomePaise - totalExpensePaise;
  const totalLiquidPaise = params.wallets.cashPaise + params.wallets.digitalPaise;

  const categoryRowsHtml = Array.from(byCategory.entries())
    .map(([catId, info]) => {
      const meta = getCategoryMeta(catId as CoreTransaction['category']);
      const label = meta.id.replace(/_/g, ' ');
      return `
        <tr>
          <td style="text-transform:capitalize;">${escapeHtml(label)}</td>
          <td>${info.type.toUpperCase()}</td>
          <td>${info.count}</td>
          <td style="text-align:right;font-weight:bold;color:${info.type === 'income' ? '#0E6B47' : '#B91C1C'};">
            ${formatINR(info.totalPaise)}
          </td>
        </tr>
      `;
    })
    .join('');

  const txRowsHtml = filteredTx
    .map((tx) => {
      const dateStr = tx.occurredAt.slice(0, 10);
      const catLabel = tx.category.replace(/_/g, ' ');
      const signAmt = tx.type === 'income' ? tx.amountPaise : -tx.amountPaise;
      return `
        <tr>
          <td>${escapeHtml(dateStr)}</td>
          <td style="text-transform:capitalize;">${escapeHtml(catLabel)}</td>
          <td>${tx.paymentMode.toUpperCase()}</td>
          <td style="text-transform:capitalize;">${escapeHtml(tx.source)}</td>
          <td>${escapeHtml(tx.note || '-')}</td>
          <td style="text-align:right;font-weight:bold;color:${tx.type === 'income' ? '#0E6B47' : '#B91C1C'};">
            ${formatINR(signAmt, { showSign: true })}
          </td>
        </tr>
      `;
    })
    .join('');

  const billRowsHtml = filteredBills
    .map(
      (b) => `
        <tr>
          <td>${escapeHtml(b.title)}</td>
          <td>${escapeHtml(b.dueDate)}</td>
          <td style="text-transform:capitalize;">${escapeHtml(b.status)}</td>
          <td style="text-align:right;">${formatINR(b.reservedPaise)}</td>
          <td style="text-align:right;font-weight:bold;">${formatINR(b.amountPaise)}</td>
        </tr>
      `,
    )
    .join('');

  const goalRowsHtml = filteredGoals
    .map(
      (g) => `
        <tr>
          <td>${escapeHtml(g.title)}</td>
          <td>${escapeHtml(g.targetDate)} ${escapeHtml(g.targetTime)}</td>
          <td style="text-transform:capitalize;">${escapeHtml(g.status)}</td>
          <td style="text-align:right;color:#0E6B47;">${formatINR(g.earnedPaise)}</td>
          <td style="text-align:right;font-weight:bold;">${formatINR(g.targetPaise)}</td>
        </tr>
      `,
    )
    .join('');

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>ArthSaathi Statement (${escapeHtml(fromDate)} to ${escapeHtml(toDate)})</title>
        <style>
          body { font-family: Helvetica, Arial, sans-serif; padding: 24px; color: #111827; font-size: 13px; }
          h1 { color: #0D5C63; margin: 0 0 4px 0; font-size: 22px; }
          h3 { color: #0D5C63; margin: 22px 0 8px 0; font-size: 15px; border-bottom: 1px solid #D1DCE0; padding-bottom: 4px; }
          .sub { color: #4B5563; font-size: 12px; margin-bottom: 16px; line-height: 1.5; }
          .period-badge { display: inline-block; background: #E6F4F5; color: #0D5C63; font-weight: bold; padding: 4px 10px; border-radius: 999px; font-size: 12px; margin-bottom: 14px; }
          .grid { display: flex; gap: 10px; margin-bottom: 12px; flex-wrap: wrap; }
          .box { flex: 1; min-width: 120px; border: 1px solid #D1DCE0; border-radius: 8px; padding: 10px 12px; background: #F9FAFB; }
          .box-label { font-size: 10px; color: #4B5563; text-transform: uppercase; letter-spacing: 0.4px; }
          .box-val { font-size: 18px; font-weight: bold; margin-top: 4px; }
          table { width: 100%; border-collapse: collapse; margin-top: 6px; }
          th, td { border-bottom: 1px solid #E5E7EB; padding: 7px 6px; font-size: 12px; text-align: left; }
          th { background: #F4F7F8; color: #0D5C63; font-weight: bold; }
          .footer { margin-top: 28px; font-size: 11px; color: #6B7280; border-top: 1px solid #E5E7EB; padding-top: 10px; }
        </style>
      </head>
      <body>
        <h1>ArthSaathi — Detailed Financial Statement</h1>
        <div class="period-badge">Period: ${escapeHtml(fromDate)} to ${escapeHtml(toDate)}</div>
        <div class="sub">
          <strong>Name:</strong> ${escapeHtml(params.userName || 'ArthSaathi User')} &nbsp;|&nbsp;
          <strong>Phone:</strong> ${escapeHtml(params.phone || '-')} &nbsp;|&nbsp;
          <strong>Work:</strong> ${escapeHtml(params.occupation.replace(/_/g, ' '))}
        </div>

        <div class="grid">
          <div class="box">
            <div class="box-label">Total Earnings</div>
            <div class="box-val" style="color:#0E6B47;">${formatINR(totalIncomePaise)}</div>
          </div>
          <div class="box">
            <div class="box-label">Total Expenses</div>
            <div class="box-val" style="color:#B91C1C;">${formatINR(totalExpensePaise)}</div>
          </div>
          <div class="box">
            <div class="box-label">Net Surplus</div>
            <div class="box-val" style="color:#0D5C63;">${formatINR(netSurplusPaise, { showSign: true })}</div>
          </div>
        </div>

        <div class="grid">
          <div class="box">
            <div class="box-label">Current Cash Wallet</div>
            <div class="box-val">${formatINR(params.wallets.cashPaise)}</div>
          </div>
          <div class="box">
            <div class="box-label">Current Bank / UPI</div>
            <div class="box-val">${formatINR(params.wallets.digitalPaise)}</div>
          </div>
          <div class="box">
            <div class="box-label">Current Total Balance</div>
            <div class="box-val" style="color:#0D5C63;">${formatINR(totalLiquidPaise)}</div>
          </div>
        </div>

        <h3>Category Summary (${filteredTx.length} entries)</h3>
        <table>
          <thead>
            <tr><th>Category</th><th>Type</th><th>Entries</th><th style="text-align:right;">Total</th></tr>
          </thead>
          <tbody>
            ${categoryRowsHtml || '<tr><td colspan="4">No transactions recorded in this date range.</td></tr>'}
          </tbody>
        </table>

        <h3>Itemized Transaction Ledger</h3>
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Category</th>
              <th>Mode</th>
              <th>Source</th>
              <th>Note</th>
              <th style="text-align:right;">Amount</th>
            </tr>
          </thead>
          <tbody>
            ${txRowsHtml || '<tr><td colspan="6">No transactions recorded between these dates.</td></tr>'}
          </tbody>
        </table>

        <h3>Bills &amp; Reserves (${filteredBills.length})</h3>
        <table>
          <thead>
            <tr>
              <th>Bill</th>
              <th>Due Date</th>
              <th>Status</th>
              <th style="text-align:right;">Reserved</th>
              <th style="text-align:right;">Amount</th>
            </tr>
          </thead>
          <tbody>
            ${billRowsHtml || '<tr><td colspan="5">No bills in this period.</td></tr>'}
          </tbody>
        </table>

        <h3>Earning Goals (${filteredGoals.length})</h3>
        <table>
          <thead>
            <tr>
              <th>Goal</th>
              <th>Target Date &amp; Time</th>
              <th>Status</th>
              <th style="text-align:right;">Earned</th>
              <th style="text-align:right;">Target</th>
            </tr>
          </thead>
          <tbody>
            ${goalRowsHtml || '<tr><td colspan="5">No earning goals in this period.</td></tr>'}
          </tbody>
        </table>

        <div class="footer">
          Generated on ${new Date().toISOString().slice(0, 10)} by ArthSaathi (Offline-First Personal Finance Ledger).
        </div>
      </body>
    </html>
  `;

  return {
    html,
    matchedTransactions: filteredTx.length,
    totalIncomePaise,
    totalExpensePaise,
  };
}

export async function exportIncomeStatementPdf(params: PdfExportParams): Promise<string> {
  const { html } = buildStatementHtml(params);

  if (Platform.OS === 'web') {
    if (typeof document !== 'undefined') {
      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      document.body.appendChild(iframe);
      const doc = iframe.contentWindow?.document;
      if (doc && iframe.contentWindow) {
        doc.open();
        doc.write(html);
        doc.close();
        iframe.contentWindow.focus();
        iframe.contentWindow.print();
        setTimeout(() => {
          iframe.remove();
        }, 1500);
        return 'web-iframe-print';
      }
      iframe.remove();
    }
    await Print.printAsync({ html });
    return 'web-print-async';
  }

  // Android / iOS: try generating a shareable PDF file first, then fall back to native Print / Save-as-PDF
  try {
    const { uri } = await Print.printToFileAsync({ html });
    try {
      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(uri, {
          mimeType: 'application/pdf',
          UTI: '.pdf',
          dialogTitle: `ArthSaathi Statement (${params.fromDate} to ${params.toDate})`,
        });
        return uri;
      }
    } catch {
      // If share sheet fails on Android, open the generated PDF in Android's native Print / Save-as-PDF UI
    }
    await Print.printAsync({ uri });
    return uri;
  } catch {
    // Fallback for Android Expo Go devices where printToFileAsync fails: open native Save-as-PDF dialog directly
    await Print.printAsync({ html });
    return 'native-print-dialog';
  }
}
