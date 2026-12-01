import { wipeDatabaseCompletely } from './client';
import { dbRepo } from './repositories';

function isoDaysOffset(daysOffset: number, hour = 14): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  d.setHours(hour, 15, 0, 0);
  return d.toISOString();
}

function dateIsoOffset(daysOffset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export type DemoPersona = 'ramesh' | 'lakshmi';

/**
 * Seeds realistic Karnataka gig-worker data for Ramesh (27, delivery rider)
 * or Lakshmi (42, flower vendor, Kannada default).
 */
export async function seedDemoPersona(persona: DemoPersona): Promise<void> {
  await wipeDatabaseCompletely();

  if (persona === 'ramesh') {
    await dbRepo.upsertUser({
      phone: '9845012345',
      name: 'Ramesh',
      occupation: 'delivery_rider',
      payoutFrequency: 'weekly',
      language: 'en',
    });

    await dbRepo.updateSettings({
      language: 'en',
      emergencyGoalPaise: 200_000, // Rs 2,000
      lookaheadDays: 14,
      onboardingDone: 1,
      micConsent: 1,
      smsConsent: 1,
    });

    // 24 days of Swiggy/Zomato delivery payouts + petrol + food
    const dailyEarnings = [
      950, 1100, 820, 780, 1250, 1400, 1320, 900, 860, 1050, 740, 1180, 1360, 1290, 920, 880, 990,
      810, 1220, 1390, 1310, 960, 890, 1080,
    ];
    for (let i = 0; i < dailyEarnings.length; i++) {
      const daysAgo = dailyEarnings.length - i;
      const earnRs = dailyEarnings[i];
      await dbRepo.createTransaction({
        type: 'income',
        amountPaise: earnRs * 100,
        category: 'delivery_payout',
        paymentMode: i % 3 === 0 ? 'cash' : 'upi',
        note: i % 2 === 0 ? 'Swiggy payout' : 'Zomato delivery',
        source: i === dailyEarnings.length - 1 ? 'voice' : 'manual',
        occurredAt: isoDaysOffset(-daysAgo, 20),
        skipWalletUpdate: true,
      });

      await dbRepo.createTransaction({
        type: 'expense',
        amountPaise: 18_000, // Rs 180 petrol/day
        category: 'fuel',
        paymentMode: 'cash',
        note: 'Petrol',
        source: 'manual',
        occurredAt: isoDaysOffset(-daysAgo, 10),
        skipWalletUpdate: true,
      });

      if (i % 2 === 0) {
        await dbRepo.createTransaction({
          type: 'expense',
          amountPaise: 11_000, // Rs 110 tiffin/tea
          category: 'food',
          paymentMode: 'upi',
          note: 'Darshini tiffin & tea',
          source: 'manual',
          occurredAt: isoDaysOffset(-daysAgo, 14),
          skipWalletUpdate: true,
        });
      }
    }

    // Current liquid balances for Ramesh: Cash Rs 3,600 + UPI Rs 8,900 = Rs 12,500
    await dbRepo.setWallets({
      cashPaise: 360_000,
      digitalPaise: 890_000,
    });

    // Ramesh's upcoming bills
    await dbRepo.createBill({
      title: 'Room Rent',
      amountPaise: 550_000, // Rs 5,500
      dueDate: dateIsoOffset(6),
      recurrence: 'monthly',
      reservedPaise: 300_000, // Rs 3,000 reserved
    });

    await dbRepo.createBill({
      title: 'Bike EMI',
      amountPaise: 380_000, // Rs 3,800
      dueDate: dateIsoOffset(19),
      recurrence: 'monthly',
      reservedPaise: 100_000, // Rs 1,000 reserved
    });

    await dbRepo.createBill({
      title: 'BESCOM Electricity',
      amountPaise: 65_000, // Rs 650
      dueDate: dateIsoOffset(11),
      recurrence: 'monthly',
      reservedPaise: 20_000,
    });

    await dbRepo.createEarningGoal({
      title: 'Weekend Swiggy Target',
      targetPaise: 250_000, // Rs 2,500
      earnedPaise: 110_000, // Rs 1,100 earned
      targetDate: dateIsoOffset(3),
      targetTime: '21:00',
    });
  } else {
    // Lakshmi (42, flower vendor, prefers Kannada voice)
    await dbRepo.upsertUser({
      phone: '9900154321',
      name: 'ಲಕ್ಷ್ಮಿ',
      occupation: 'street_vendor',
      payoutFrequency: 'daily',
      language: 'kn',
    });

    await dbRepo.updateSettings({
      language: 'kn',
      emergencyGoalPaise: 150_000, // Rs 1,500
      lookaheadDays: 14,
      onboardingDone: 1,
      micConsent: 1,
      smsConsent: 1,
    });

    const lakshmiEarnings = [650, 720, 540, 880, 900, 760, 610, 580, 790, 850, 640, 700, 820, 680];
    for (let i = 0; i < lakshmiEarnings.length; i++) {
      const daysAgo = lakshmiEarnings.length - i;
      await dbRepo.createTransaction({
        type: 'income',
        amountPaise: lakshmiEarnings[i] * 100,
        category: 'daily_earning',
        paymentMode: i % 4 === 0 ? 'upi' : 'cash',
        note: 'ಹೂವಿನ ಮಾರಾಟ',
        source: i === lakshmiEarnings.length - 1 ? 'voice' : 'manual',
        occurredAt: isoDaysOffset(-daysAgo, 18),
        skipWalletUpdate: true,
      });

      await dbRepo.createTransaction({
        type: 'expense',
        amountPaise: 25_000, // Rs 250 morning stock
        category: 'stock',
        paymentMode: 'cash',
        note: 'ಕೆ.ಆರ್. ಮಾರ್ಕೆಟ್ ಹೂವು ಸ್ಟಾಕ್',
        source: 'manual',
        occurredAt: isoDaysOffset(-daysAgo, 6),
        skipWalletUpdate: true,
      });
    }

    await dbRepo.setWallets({
      cashPaise: 420_000, // Rs 4,200
      digitalPaise: 260_000, // Rs 2,600
    });

    await dbRepo.createBill({
      title: 'ಮನೆ ಬಾಡಿಗೆ',
      amountPaise: 400_000, // Rs 4,000
      dueDate: dateIsoOffset(8),
      recurrence: 'monthly',
      reservedPaise: 180_000,
    });

    await dbRepo.createBill({
      title: 'ಮಕ್ಕಳ ಶಾಲೆ ಫೀಸ್',
      amountPaise: 150_000, // Rs 1,500
      dueDate: dateIsoOffset(12),
      recurrence: 'monthly',
      reservedPaise: 50_000,
    });

    await dbRepo.createEarningGoal({
      title: 'ಹಬ್ಬದ ಹೂವಿನ ಸಂಪಾದನೆ ಗುರಿ',
      targetPaise: 180_000, // Rs 1,800
      earnedPaise: 70_000, // Rs 700 earned
      targetDate: dateIsoOffset(2),
      targetTime: '19:00',
    });
  }
}
