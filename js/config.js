    // =========================================================================
    // 1. GENERIC SAMPLE DATA & STORAGE STATE (NO PERSONAL DATA)
    // =========================================================================
    const SAMPLE_GENERIC_MONTH = `Payments | Sample Month

Primary Credit Card ⤵
- 250 | 1 Dec | Coffee & Sandwich +
- 1,200 | 2 Dec | Electricity Bill +
- 800 | 6 Dec | Pharmacy & Vitamins +
- 1,500 | 7 Dec | Dinner with Friends +

UPI / Digital Wallet ⤵
- 450 + 150 | 3 Dec | Groceries & Fruits
- 350 | 4 Dec | Metro Card Recharge
- 180 | 8 Dec | Auto Rickshaw to Station

Cash ⤵
- 120 | 9 Dec | Fresh Vegetables & Milk
- 60 | 10 Dec | Evening Tea & Snacks

Meal / Food Card ⤵
- 3,000 | Monthly Meal Allowance | Credit in Food Wallet [Credit]

Savings Bank Account ⤵
- 5,000 | 5 Dec | Monthly Mutual Fund SIP
- 8,500 | 10 Dec | House Rent Transfer

Total ⤵
-`;

    const STORAGE_KEY = 'financenotes_public_v2';

    let appState = {
      activeMonth: 'Sample Month',
      months: {
        'Sample Month': SAMPLE_GENERIC_MONTH
      },
      monthUpdatedAt: {},   // key: monthName -> ISO timestamp of last local edit
      monthSyncedAt: {},    // key: monthName -> ISO timestamp of last cloud sync
      monthSyncedText: {},  // key: monthName -> raw_notes snapshot at last sync
      categoryOverrides: {}, // key: normalized description -> category string ("" means explicitly blank)
      customRules: [],
      recycleBin: [],
      splitwise: { activeGroupId: null, groups: [] },
      outputMode: 'normal', // 'normal' | 'calendar'
      theme: 'light'
    };

    let currentParsedData = null;
    let modalAction = null;
    let editingLineIndex = null;
    let quickCatManuallyTouched = false;

    // =========================================================================
