import { buildStatementHtml } from '@/src/services/pdfExport';

describe('buildStatementHtml (date-range PDF statement)', () => {
  it('filters transactions inclusively between fromDate and toDate and includes wallets, bills, and goals', () => {
    const res = buildStatementHtml({
      userName: 'Ramesh',
      phone: '9845012345',
      occupation: 'delivery_rider',
      fromDate: '2026-11-10',
      toDate: '2026-11-20',
      wallets: { cashPaise: 300_000, digitalPaise: 700_000 },
      transactions: [
        {
          id: 't1',
          type: 'income',
          amountPaise: 95_000,
          category: 'delivery_payout',
          paymentMode: 'upi',
          note: 'Outside before',
          source: 'manual',
          occurredAt: '2026-11-05T10:00:00Z',
        },
        {
          id: 't2',
          type: 'income',
          amountPaise: 120_000,
          category: 'delivery_payout',
          paymentMode: 'upi',
          note: 'Swiggy payout',
          source: 'voice',
          occurredAt: '2026-11-12T10:00:00Z',
        },
        {
          id: 't3',
          type: 'expense',
          amountPaise: 18_000,
          category: 'fuel',
          paymentMode: 'cash',
          note: 'Petrol',
          source: 'manual',
          occurredAt: '2026-11-20T18:00:00Z',
        },
        {
          id: 't4',
          type: 'expense',
          amountPaise: 50_000,
          category: 'food',
          paymentMode: 'cash',
          note: 'Outside after',
          source: 'manual',
          occurredAt: '2026-11-25T12:00:00Z',
        },
      ],
      bills: [
        {
          id: 'b1',
          title: 'Room Rent',
          amountPaise: 550_000,
          dueDate: '2026-11-15',
          recurrence: 'monthly',
          reservedPaise: 200_000,
          status: 'unpaid',
        },
      ],
      earningGoals: [
        {
          id: 'g1',
          title: 'Weekend Swiggy Target',
          targetPaise: 250_000,
          earnedPaise: 110_000,
          targetDate: '2026-11-18',
          targetTime: '21:00',
          status: 'active',
        },
      ],
    });

    expect(res.matchedTransactions).toBe(2);
    expect(res.totalIncomePaise).toBe(120_000);
    expect(res.totalExpensePaise).toBe(18_000);
    expect(res.html).toContain('2026-11-10 to 2026-11-20');
    expect(res.html).toContain('Swiggy payout');
    expect(res.html).toContain('Petrol');
    expect(res.html).not.toContain('Outside before');
    expect(res.html).not.toContain('Outside after');
    expect(res.html).toContain('Room Rent');
    expect(res.html).toContain('Weekend Swiggy Target');
    expect(res.html).toContain('₹10,000'); // Total wallet balance
  });
});
