import { appAlert, useAppAlertStore } from '../../src/utils/appAlert';
import { wipeDatabaseCompletely } from '../../src/db/client.web';
import { dbRepo } from '../../src/db/repositories.web';

jest.mock('expo-crypto', () => {
  let seq = 0;
  return {
    randomUUID: () => `test-uuid-${++seq}`,
  };
});

describe('appAlert & delete flows', () => {
  beforeEach(async () => {
    useAppAlertStore.setState({ current: null, queue: [] });
    await wipeDatabaseCompletely();
  });

  test('appAlert queues and invokes destructive delete callback', () => {
    const onDelete = jest.fn();
    appAlert('Delete entry?', 'This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: onDelete },
    ]);

    const current = useAppAlertStore.getState().current;
    expect(current?.title).toBe('Delete entry?');
    expect(current?.buttons).toHaveLength(2);

    const deleteBtn = current?.buttons[1];
    useAppAlertStore.getState().dismiss();
    deleteBtn?.onPress?.();

    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(useAppAlertStore.getState().current).toBeNull();
  });

  test('softDeleteTransaction removes expense and restores wallet balance', async () => {
    await dbRepo.setWallets({ cashPaise: 100_000, digitalPaise: 50_000 });
    const tx = await dbRepo.createTransaction({
      type: 'expense',
      amountPaise: 25_000,
      category: 'fuel',
      paymentMode: 'cash',
      note: 'Petrol',
      source: 'manual',
    });

    expect((await dbRepo.getWallets()).cashPaise).toBe(75_000);
    expect(await dbRepo.listTransactions()).toHaveLength(1);

    await dbRepo.softDeleteTransaction(tx.id);

    expect(await dbRepo.listTransactions()).toHaveLength(0);
    expect((await dbRepo.getWallets()).cashPaise).toBe(100_000);
  });

  test('softDeleteBill and softDeleteEarningGoal remove items cleanly', async () => {
    const bill = await dbRepo.createBill({
      title: 'Rent',
      amountPaise: 400_000,
      dueDate: '2026-12-10',
      recurrence: 'monthly',
    });
    const goal = await dbRepo.createEarningGoal({
      title: 'Weekend target',
      targetPaise: 150_000,
      targetDate: '2026-12-08',
      targetTime: '20:00',
    });

    expect(await dbRepo.listBills()).toHaveLength(1);
    expect(await dbRepo.listEarningGoals()).toHaveLength(1);

    await dbRepo.softDeleteBill(bill.id);
    await dbRepo.softDeleteEarningGoal(goal.id);

    expect(await dbRepo.listBills()).toHaveLength(0);
    expect(await dbRepo.listEarningGoals()).toHaveLength(0);
  });

  test('wipeDatabaseCompletely erases user, wallets, transactions, bills, goals, and resets settings', async () => {
    await dbRepo.upsertUser({
      phone: '9845012345',
      name: 'Ramesh',
      occupation: 'delivery_rider',
      payoutFrequency: 'weekly',
      language: 'kn',
    });
    await dbRepo.setWallets({ cashPaise: 50_000, digitalPaise: 80_000 });
    await dbRepo.createTransaction({
      type: 'income',
      amountPaise: 30_000,
      category: 'daily_earning',
      paymentMode: 'upi',
      source: 'manual',
    });
    await dbRepo.updateSettings({ language: 'kn', onboardingDone: 1, emergencyGoalPaise: 500_000 });

    await wipeDatabaseCompletely();

    expect(await dbRepo.getUser()).toBeNull();
    expect(await dbRepo.getWallets()).toEqual({ cashPaise: 0, digitalPaise: 0 });
    expect(await dbRepo.listTransactions()).toHaveLength(0);
    const settings = await dbRepo.getSettings();
    expect(settings.onboardingDone).toBe(0);
    expect(settings.language).toBe('en');
    expect(settings.emergencyGoalPaise).toBe(200_000);
  });
});
