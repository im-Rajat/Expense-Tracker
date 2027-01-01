    // 2. INDIAN CURRENCY FORMATTING & MATH EXPRESSION EVALUATOR
    // =========================================================================
    function formatINR(num) {
      const value = Number(num) || 0;
      const isNegative = value < 0;
      const absVal = Math.abs(value);
      const fixed = absVal.toFixed(2);
      const parts = fixed.split('.');
      let integerPart = parts[0];
      const decimalPart = parts[1];

      if (integerPart.length > 3) {
        const lastThree = integerPart.slice(-3);
        const otherNumbers = integerPart.slice(0, -3);
        integerPart = otherNumbers.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + lastThree;
      }
      return `${isNegative ? '-' : ''}₹${integerPart}.${decimalPart}`;
    }

    function evaluateMathExpression(exprStr) {
      if (!exprStr) return 0;
      const cleaned = exprStr.replace(/₹|Rs\.?/gi, '').replace(/,/g, '').trim();
      if (!/^[0-9+\-*/.\s()]+$/.test(cleaned)) {
        const fallback = parseFloat(cleaned);
        return isNaN(fallback) ? 0 : fallback;
      }
      try {
        const result = Function('"use strict"; return (' + cleaned + ')')();
        return typeof result === 'number' && isFinite(result) ? Math.round(result * 100) / 100 : 0;
      } catch (e) {
        return 0;
      }
    }

    // =========================================================================
    // 3. SMART AUTO-CATEGORIZATION ENGINE (RETURNS BLANK "" IF UNKNOWN)
    // =========================================================================
    const BUILTIN_RULES = [
      {
        category: 'Credit Card Bill Payments',
        keywords: ['cc bill', 'credit card bill', 'credit card payment', 'card bill payment']
      },
      {
        category: 'Investments & Savings',
        keywords: ['sip', 'mutual fund', 'ppf', 'nps', 'fixed deposit', 'stocks', 'invest', 'etf']
      },
      {
        category: 'Wallet Credits & Balances',
        keywords: ['credit in food wallet', 'wallet load', 'added to wallet', 'food wallet', 'meal allowance']
      },
      {
        category: 'Household & Rent',
        keywords: ['rent', 'salary', 'maid', 'cook', 'maintenance', 'society', 'cleaning']
      },
      {
        category: 'Medical & Health',
        keywords: ['medicine', 'medicines', 'pharmacy', 'hospital', 'doctor', 'clinic', 'lab test', 'tablet', 'vitamins', 'health']
      },
      {
        category: 'Utilities & Bills',
        keywords: ['electricity', 'mobile bill', 'wifi', 'broadband', 'recharge', 'gas bill', 'water bill', 'dth', 'fastag', 'internet bill', 'bill']
      },
      {
        category: 'Shopping & Personal Care',
        keywords: ['trimmer', 'perfume', 'shampoo', 'soap', 'clothes', 'shirt', 'shoes', 'shopping', 'salon', 'haircut', 'jeans']
      },
      {
        category: 'Travel & Commute',
        keywords: ['cab', 'uber', 'ola', 'rapido', 'auto', 'rickshaw', 'parking', 'hotel', 'stay', 'room', 'ticket', 'railway', 'train', 'metro', 'flight', 'bus', 'petrol', 'diesel', 'cng', 'toll', 'fuel']
      },
      {
        category: 'Food & Dining',
        keywords: ['dinner', 'lunch', 'breakfast', 'chai', 'tea', 'coffee', 'sandwich', 'milk', 'milkshake', 'egg', 'eggs', 'dahi', 'curd', 'snacks', 'water bottle', 'restaurant', 'sweets', 'food', 'grocery', 'groceries', 'vegetables', 'fruits', 'pizza', 'burger']
      }
    ];

    function categorizeTransaction(description) {
      if (!description) return '';
      const descLower = description.toLowerCase().trim();

      // 1. Explicit per-description override (including explicit blank "")
      if (Object.prototype.hasOwnProperty.call(appState.categoryOverrides, descLower)) {
        return appState.categoryOverrides[descLower];
      }

      // 2. User custom keyword rules
      for (const rule of appState.customRules) {
        if (rule.keyword && descLower.includes(rule.keyword.toLowerCase())) {
          return rule.category;
        }
      }

      // 3. Built-in keyword rules
      for (const group of BUILTIN_RULES) {
        for (const kw of group.keywords) {
          if (descLower.includes(kw)) {
            return group.category;
          }
        }
      }

      // 4. CRITICAL RULE: Return blank string if unknown
      return '';
    }

    // =========================================================================
    // 4. DETERMINISTIC RAW NOTE PARSER
    // =========================================================================
    function parseRawNotes(rawText) {
      const lines = rawText.split(/\r?\n/);
      const headerLines = [];
      const sections = [];
      let currentSection = null;
      let hasTotalSection = false;

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const trimmed = line.trim();

        if (trimmed.endsWith('⤵')) {
          const sectionTitle = trimmed.slice(0, -1).trim();
          if (sectionTitle.toLowerCase() === 'total') {
            hasTotalSection = true;
            currentSection = null;
            continue;
          }
          currentSection = {
            name: sectionTitle,
            headerLineIndex: i,
            rawLines: [],
            items: [],
            total: 0,
            refundedTotal: 0,
            creditTotal: 0
          };
          sections.push(currentSection);
          continue;
        }

        if (!currentSection && !hasTotalSection) {
          headerLines.push(line);
          continue;
        }

        if (hasTotalSection && !currentSection) {
          continue;
        }

        if (currentSection) {
          if (/^-\s*Total\s*=/i.test(trimmed)) {
            continue;
          }

          currentSection.rawLines.push(line);

          if (trimmed.startsWith('-')) {
            const contentAfterDash = trimmed.slice(1).trim();
            if (!contentAfterDash) continue;

            let exprPart = '';
            let restPart = '';
            let dateStr = '';
            let descStr = '';
            const pipeIdx = contentAfterDash.indexOf('|');
            const firstParenIdx = contentAfterDash.indexOf('(');
            const firstBracketIdx = contentAfterDash.indexOf('[');
            let firstOpenIdx = -1;
            if (firstParenIdx !== -1 && firstBracketIdx !== -1) firstOpenIdx = Math.min(firstParenIdx, firstBracketIdx);
            else if (firstParenIdx !== -1) firstOpenIdx = firstParenIdx;
            else if (firstBracketIdx !== -1) firstOpenIdx = firstBracketIdx;
            // Only treat as pipe format when '|' appears BEFORE any '(' or '['
            // so '|' inside descriptions like "(6 Dec, Dahi | Home)" stays intact.
            const isPipeFormat = pipeIdx !== -1 && (firstOpenIdx === -1 || pipeIdx < firstOpenIdx);

            if (isPipeFormat) {
              const parts = contentAfterDash.split('|').map(p => p.trim()).filter(p => p !== '');
              exprPart = (parts[0] || '').replace(/\+\s*$/, '').trim();
              restPart = parts.slice(1).join(' | ').trim();

              if (parts.length >= 3) {
                dateStr = parts[1];
                descStr = parts.slice(2).join(' | ');
              } else if (parts.length === 2) {
                const dateCommaMatch = parts[1].match(/^(\d{1,2}\s+[A-Za-z]{3,9})\s*,\s*(.+)$/);
                if (dateCommaMatch) {
                  dateStr = dateCommaMatch[1].trim();
                  descStr = dateCommaMatch[2].trim();
                } else {
                  descStr = parts[1];
                }
              }
              descStr = descStr.replace(/\[[^\]]*\]/g, '').replace(/\+\s*$/, '').trim();
            } else {
              const parenIdx = contentAfterDash.indexOf('(');
              const bracketIdx = contentAfterDash.indexOf('[');
              let splitIdx = -1;
              if (parenIdx !== -1 && bracketIdx !== -1) splitIdx = Math.min(parenIdx, bracketIdx);
              else if (parenIdx !== -1) splitIdx = parenIdx;
              else if (bracketIdx !== -1) splitIdx = bracketIdx;

              exprPart = splitIdx !== -1
                ? contentAfterDash.slice(0, splitIdx).trim()
                : contentAfterDash.replace(/\+\s*$/, '').trim();
              restPart = splitIdx !== -1 ? contentAfterDash.slice(splitIdx).trim() : '';
            }

            const grossAmount = evaluateMathExpression(exprPart);
            const isRefunded = /\[refunded\]/i.test(contentAfterDash);
            const isReturned = /\[returned\]/i.test(contentAfterDash);
            const isCredit = /\[credit\]/i.test(contentAfterDash);

            let cashBackOffset = 0;
            const outsideBrackets = restPart.replace(/\[[^\]]*\]/g, '');
            const paidBackMatch = outsideBrackets.match(/(\d+(?:\.\d+)?)\s*paid\s*back\s*in\s*cash/i);
            if (paidBackMatch) {
              cashBackOffset = parseFloat(paidBackMatch[1]) || 0;
            }

            // Refunded = money received back (excluded from spend)
            // Credit = wallet load / top-up (NOT an expense, tracked separately)
            // Returned = product sent back, refund NOT received yet (still counts in spend)
            const netAmount = (isRefunded || isCredit) ? 0 : Math.max(0, Math.round((grossAmount - cashBackOffset) * 100) / 100);

            if (isRefunded) {
              currentSection.refundedTotal += grossAmount;
            } else if (isCredit) {
              currentSection.creditTotal = Math.round((currentSection.creditTotal + grossAmount) * 100) / 100;
            } else {
              currentSection.total = Math.round((currentSection.total + netAmount) * 100) / 100;
            }

            if (!isPipeFormat) {
              const primaryParenMatch = restPart.match(/\(([^)]+)\)/);
              if (primaryParenMatch) {
                const inside = primaryParenMatch[1].trim();
                const dateCommaMatch = inside.match(/^(\d{1,2}\s+[A-Za-z]{3,9})\s*,\s*(.+)$/);
                if (dateCommaMatch) {
                  dateStr = dateCommaMatch[1].trim();
                  descStr = dateCommaMatch[2].trim();
                } else {
                  descStr = inside;
                }
              } else {
                descStr = restPart || exprPart;
              }
            }

            if (cashBackOffset > 0) {
              descStr = `${descStr} after ${cashBackOffset} cash refund`;
            }

            const category = categorizeTransaction(descStr);

            currentSection.items.push({
              id: `${currentSection.name}-${i}`,
              lineIndex: i,
              section: currentSection.name,
              rawLine: line,
              exprPart,
              grossAmount,
              cashBackOffset,
              netAmount,
              isRefunded,
              isReturned,
              isCredit,
              date: dateStr,
              description: descStr,
              category
            });
          }
        }
      }

      let grandTotal = 0;
      let ccBillPaymentsTotal = 0;
      let investmentsTotal = 0;
      const categoryMap = new Map();

      for (const sec of sections) {
        grandTotal = Math.round((grandTotal + sec.total) * 100) / 100;
        for (const item of sec.items) {
          if (item.isRefunded || item.isCredit) continue;

          const displayCategory = item.category && item.category.trim() !== '' ? item.category.trim() : 'Uncategorized';

          if (displayCategory === 'Credit Card Bill Payments') {
            ccBillPaymentsTotal = Math.round((ccBillPaymentsTotal + item.netAmount) * 100) / 100;
          }
          if (displayCategory === 'Investments & Savings') {
            investmentsTotal = Math.round((investmentsTotal + item.netAmount) * 100) / 100;
          }

          if (!categoryMap.has(displayCategory)) {
            categoryMap.set(displayCategory, {
              name: displayCategory,
              isUncategorized: displayCategory === 'Uncategorized',
              total: 0,
              items: []
            });
          }
          const catEntry = categoryMap.get(displayCategory);
          catEntry.total = Math.round((catEntry.total + item.netAmount) * 100) / 100;
          catEntry.items.push(item);
        }
      }

      const netTotalExclCC = Math.round((grandTotal - ccBillPaymentsTotal) * 100) / 100;
      const livingAndOperatingTotal = Math.round((grandTotal - investmentsTotal - ccBillPaymentsTotal) * 100) / 100;

      const categoriesList = Array.from(categoryMap.values()).sort((a, b) => {
        const specialOrder = {
          'Wallet Credits & Balances': 1,
          'Household & Rent': 2,
          'Investments & Savings': 3,
          'Credit Card Bill Payments': 4,
          'Uncategorized': 5
        };
        const orderA = specialOrder[a.name] || 0;
        const orderB = specialOrder[b.name] || 0;
        if (orderA !== orderB) return orderA - orderB;
        return b.total - a.total;
      });

      return {
        headerLines,
        sections,
        grandTotal,
        ccBillPaymentsTotal,
        netTotalExclCC,
        investmentsTotal,
        livingAndOperatingTotal,
        categoriesList
      };
    }

    // =========================================================================
    // 5. FORMATTED OUTPUT GENERATOR (NORMAL & GOOGLE CALENDAR PLAIN-TEXT)
    // =========================================================================
    function generateFormattedOutput(parsed, isCalendarMode = false, isCompactCalendar = false) {
      const out = [];

      const trimmedHeaders = [...parsed.headerLines];
      while (trimmedHeaders.length > 0 && trimmedHeaders[trimmedHeaders.length - 1].trim() === '') {
        trimmedHeaders.pop();
      }
      for (const hLine of trimmedHeaders) {
        out.push(isCalendarMode ? sanitizeForCalendar(hLine) : hLine);
      }
      if (trimmedHeaders.length > 0) out.push('');

      for (const sec of parsed.sections) {
        out.push(`${sec.name} ⤵`);
        const secLines = [...sec.rawLines];
        while (secLines.length > 0 && secLines[secLines.length - 1].trim() === '') {
          secLines.pop();
        }
        if (secLines.length === 0) {
          out.push('- ');
        } else {
          for (const sl of secLines) {
            out.push(isCalendarMode ? sanitizeForCalendar(sl) : sl);
          }
        }
        let totalLine = `- Total = ${formatINR(sec.total)}`;
        if (sec.refundedTotal > 0) {
          totalLine += ` (Excludes ${formatINR(sec.refundedTotal)} refunded)`;
        }
        if (sec.creditTotal > 0) {
          const remaining = Math.round((sec.creditTotal - sec.total) * 100) / 100;
          totalLine += ` (Credit: ${formatINR(sec.creditTotal)}, Unlogged/Rem: ${formatINR(remaining)})`;
        }
        out.push(totalLine);
        out.push('');
      }

      out.push('Total ⤵');
      for (const sec of parsed.sections) {
        out.push(`- ${sec.name}: ${formatINR(sec.total)}`);
      }
      out.push(`- Grand Total: ${formatINR(parsed.grandTotal)}`);
      if (parsed.ccBillPaymentsTotal > 0) {
        out.push(`- Net Total (excluding CC bill payments): ${formatINR(parsed.netTotalExclCC)}`);
      }
      out.push('');
      out.push('==============================');
      out.push('');
      out.push('Categories ⤵');
      out.push('');

      for (const cat of parsed.categoriesList) {
        if (isCalendarMode) {
          out.push(`${cat.name}: ${formatINR(cat.total)}`);
        } else {
          out.push(`**${cat.name}: ${formatINR(cat.total)}**`);
        }

        if (isCalendarMode && isCompactCalendar) {
          const summaryNames = cat.items.map(it => it.description).join(', ');
          out.push(`- ${cat.items.length} items (${summaryNames}): ${formatINR(cat.total)}`);
        } else {
          for (const item of cat.items) {
            const metaParts = [item.section];
            if (item.date) metaParts.push(item.date);
            if (item.exprPart.includes('+')) metaParts.push(item.exprPart);
            const cleanDesc = isCalendarMode ? sanitizeForCalendar(item.description) : item.description;
            out.push(`- ${cleanDesc} (${metaParts.join(', ')}): ${formatINR(item.netAmount)}`);
          }
        }
        out.push('');
      }

      if (isCalendarMode) {
        out.push('Reconciliation Summary:');
      } else {
        out.push('**Reconciliation Summary:**');
      }
      out.push(`- Living & Operating Expenses: ${formatINR(parsed.livingAndOperatingTotal)}`);
      out.push(`- Investments & Assets: ${formatINR(parsed.investmentsTotal)}`);
      out.push(`- CC Bill Payments: ${formatINR(parsed.ccBillPaymentsTotal)}`);
      out.push(`- Grand Total: ${formatINR(parsed.grandTotal)}`);

      let finalOutput = out.join('\n');
      if (isCalendarMode) {
        finalOutput = sanitizeForCalendar(finalOutput);
      }
      return finalOutput;
    }

    function sanitizeForCalendar(text) {
      return text
        .replace(/—/g, '-')
        .replace(/–/g, '-')
        .replace(/\*\*/g, '');
    }

    // =========================================================================
