import React, { useState } from 'react';
import { Camera, ChevronDown, ChevronUp, FileText } from 'lucide-react';

import { TRADE_CATEGORIES, categoryRank } from '../config/tradeCategories.js';
import { formatMoney, parseMoney as parseCurrencyNumber } from '../services/money.js';

const safeFormat = (val) => formatMoney(val, { cents: 'auto' });

function getCategoryColor(catName) {
  const norm = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  const target = norm(catName);
  const found = TRADE_CATEGORIES.find(c => norm(c.name) === target || norm(c.key) === target);
  return found?.color || '#8A652A';
}

function hasPhysicalSitePhotos(catName) {
  const norm = String(catName || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  return norm !== 'paperworkpermits' && norm !== 'projectoverheadbills';
}

function PhaseMetricGroup({ sub }) {
  const phaseTotal = sub.totalSpent || (
    parseCurrencyNumber(sub.totalMaterial) +
    parseCurrencyNumber(sub.totalLabor)
  );

  const totalNum = parseCurrencyNumber(phaseTotal);
  const matNum = parseCurrencyNumber(sub.totalMaterial);
  const labNum = parseCurrencyNumber(sub.totalLabor);
  const hasPhaseActivity = totalNum > 0 || matNum > 0 || labNum > 0;

  return (
    <div
      className="tabular-nums"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '10px',
        flexWrap: 'wrap',
        fontSize: 'var(--text-sm)',
        color: 'var(--st-muted)'
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
        <span>
          Mat <strong style={{ color: hasPhaseActivity ? 'var(--st-gold)' : 'var(--st-muted)', fontWeight: 600 }}>{safeFormat(sub.totalMaterial || 0)}</strong>
        </span>
        <span>
          Lab <strong style={{ color: hasPhaseActivity ? 'var(--st-blue)' : 'var(--st-muted)', fontWeight: 600 }}>{safeFormat(sub.totalLabor || 0)}</strong>
        </span>
      </div>
      <strong style={{ color: hasPhaseActivity ? 'var(--st-green)' : 'var(--st-muted)', fontWeight: 700 }}>
        Total {safeFormat(phaseTotal)}
      </strong>
    </div>
  );
}

function TransactionRowItem({ payment, onOpenReceiptPdf, isLast }) {
  const matVal = payment.rawMaterial ?? parseCurrencyNumber(payment.materialCost);
  const labVal = payment.rawLabor ?? parseCurrencyNumber(payment.laborCost);
  const isLabor = labVal !== 0 && matVal === 0;
  const displayAmt = isLabor ? labVal : matVal;

  const paymentMeta = [
    payment.date && payment.date !== 'N/A' ? payment.date : null,
    payment.checkNumber && payment.checkNumber !== 'N/A' ? payment.checkNumber : null
  ].filter(Boolean).join(' · ');

  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: '10px',
        padding: '9px 2px',
        borderBottom: isLast ? 'none' : '1px solid var(--st-line-subtle)',
        width: '100%',
        boxSizing: 'border-box'
      }}
    >
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 600, fontSize: 'var(--text-sm)', color: 'var(--st-text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {payment.vendor}
        </div>
        {payment.description && (
          <div style={{ fontSize: 'var(--text-sm)', color: 'var(--st-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginTop: '1px' }}>
            {payment.description}
          </div>
        )}
        {paymentMeta && (
          <div style={{ fontSize: '0.76rem', color: 'var(--st-muted)', marginTop: '2px' }}>
            {paymentMeta}
          </div>
        )}
      </div>

      <div className="tabular-nums" style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
        <span style={{
          fontSize: '0.76rem',
          fontWeight: 700,
          color: isLabor ? 'var(--st-blue)' : 'var(--st-gold)'
        }}>
          {isLabor ? 'Labor' : 'Mat'}
        </span>
        <span style={{ fontWeight: 700, fontSize: 'var(--text-sm)', color: isLabor ? 'var(--st-blue)' : 'var(--st-text)' }}>
          {formatMoney(displayAmt)}
        </span>
        {payment.receiptUrl && onOpenReceiptPdf && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenReceiptPdf({ link: payment.receiptUrl });
            }}
            className="btn btn-secondary"
            style={{
              width: 'auto',
              padding: '4px 8px',
              fontSize: '0.76rem',
              borderRadius: '8px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px'
            }}
            title="Open scanned receipt PDF"
          >
            <FileText size={12} />
            <span>PDF</span>
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Architectural Trade Sections & Phase Ledger:
 * - Unified alabaster/obsidian surface with crisp 1px hairline dividers (no nested card cages)
 * - Master Category header with colored trade stripe, clean typographic totals, and smooth reveal
 * - Expanding a phase shows the clean hairline Phase Expenses list
 */
export default function DashboardTradeSections({
  categories = [],
  subcontractors = [],
  expandedCategories = {},
  defaultExpandedPhases = {},
  onToggleCategory,
  onSelectSubcontractor,
  onViewPhasePhotos,
  onOpenReceiptPdf
}) {
  const [expandedPhases, setExpandedPhases] = useState(defaultExpandedPhases);

  const togglePhase = (phaseId) => {
    setExpandedPhases(prev => ({ ...prev, [phaseId]: !prev[phaseId] }));
  };

  const safeCategories = Array.isArray(categories) ? categories : [];
  const safeSubcontractors = Array.isArray(subcontractors) ? subcontractors : [];

  const sortedCategories = [...safeCategories].sort((a, b) => {
    const rankA = categoryRank(a.name);
    const rankB = categoryRank(b.name);
    if (rankA !== rankB) return rankA - rankB;
    return (a.name || '').localeCompare(b.name || '');
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
      <h3 style={{ fontFamily: 'var(--font-display)', fontSize: 'var(--text-subhead)', fontWeight: 700, color: 'var(--st-text)', margin: 0 }}>
        Trade Sections &amp; Phase Totals
      </h3>

      <div style={{
        backgroundColor: 'var(--st-panel)',
        border: '1px solid var(--st-line)',
        borderRadius: 'var(--border-radius)',
        boxShadow: 'var(--shadow-sm)',
        overflow: 'hidden'
      }}>
        {sortedCategories.map((cat, catIdx) => {
          const isExpanded = !!expandedCategories[cat.name];
          const catSubs = safeSubcontractors.filter(sub => sub.category === cat.name);
          const catPaid = parseCurrencyNumber(cat.totalPaid);
          const catMat = parseCurrencyNumber(cat.totalMaterial);
          const catLab = parseCurrencyNumber(cat.totalLabor);
          const hasCatActivity = catPaid > 0 || catMat > 0 || catLab > 0;
          const accentColor = getCategoryColor(cat.name);
          const isLastCat = catIdx === sortedCategories.length - 1;

          return (
            <div
              key={cat.name}
              style={{
                borderBottom: isLastCat ? 'none' : '1px solid var(--st-line)',
                borderLeft: hasCatActivity || isExpanded
                  ? `3px solid ${accentColor}`
                  : '3px solid transparent',
                transition: 'border-color 180ms var(--ease-out)'
              }}
            >
              {/* Master Category Header */}
              <div
                onClick={() => onToggleCategory(cat.name)}
                style={{
                  padding: '15px 18px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '5px',
                  cursor: 'pointer',
                  userSelect: 'none',
                  background: isExpanded ? 'var(--st-gold-bg)' : 'transparent',
                  borderBottom: isExpanded ? '1px solid var(--st-line)' : 'none',
                  transition: 'background-color 160ms var(--ease-out)'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
                  <span style={{
                    fontFamily: 'var(--font-display)',
                    fontSize: 'var(--text-body)',
                    fontWeight: 700,
                    color: hasCatActivity || isExpanded ? 'var(--st-text)' : 'var(--st-muted)',
                    lineHeight: 1.25,
                    minWidth: 0,
                    flex: 1
                  }}>
                    {cat.name}
                  </span>

                  <div className="tabular-nums" style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                    <span style={{
                      fontSize: 'var(--text-body)',
                      fontWeight: 700,
                      color: hasCatActivity ? 'var(--st-green)' : 'var(--st-muted)',
                      whiteSpace: 'nowrap'
                    }}>
                      {safeFormat(cat.totalPaid || 0)}
                    </span>
                    {isExpanded
                      ? <ChevronUp size={16} style={{ color: 'var(--st-gold)' }} />
                      : <ChevronDown size={16} style={{ color: 'var(--st-muted)' }} />}
                  </div>
                </div>

                <div className="tabular-nums" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap', fontSize: 'var(--text-sm)', color: 'var(--st-muted)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
                    <span>
                      Mat <strong style={{ color: hasCatActivity ? 'var(--st-gold)' : 'var(--st-muted)', fontWeight: 600 }}>{safeFormat(cat.totalMaterial || 0)}</strong>
                    </span>
                    <span>
                      Lab <strong style={{ color: hasCatActivity ? 'var(--st-blue)' : 'var(--st-muted)', fontWeight: 600 }}>{safeFormat(cat.totalLabor || 0)}</strong>
                    </span>
                  </div>

                  <span style={{ fontWeight: 500, color: 'var(--st-muted)' }}>
                    {cat.phasesCount} {cat.phasesCount === 1 ? 'phase' : 'phases'}
                  </span>
                </div>
              </div>

              {/* Clean Hairline Phases Ledger */}
              {isExpanded && (
                <div style={{
                  padding: '4px 18px 8px 22px',
                  backgroundColor: 'var(--st-surface-well)'
                }}>
                  {catSubs.map((sub, subIdx) => {
                    const cleanPayee = String(sub.payee || '').trim();
                    const cleanPhase = String(sub.phase || '').trim();
                    const hasV2Contracts = Array.isArray(sub.contracts) && sub.contracts.length > 0;
                    const hasLegacyContract = !Array.isArray(sub.contracts) && Boolean(
                      cleanPayee &&
                      cleanPayee.toLowerCase() !== cleanPhase.toLowerCase() &&
                      !cleanPayee.toLowerCase().endsWith('payee') &&
                      cleanPayee.toLowerCase() !== `${cleanPhase.toLowerCase()} payee` &&
                      parseCurrencyNumber(sub.originalQuote) > 0
                    );
                    const hasContract = hasV2Contracts || hasLegacyContract;
                    const displayPayee = hasContract ? cleanPayee : null;
                    const isPhaseOpen = !!expandedPhases[sub.id];
                    const allPhasePayments = Array.isArray(sub.payments) ? [...sub.payments].reverse() : [];

                    const phaseMat = parseCurrencyNumber(sub.totalMaterial);
                    const phaseLab = parseCurrencyNumber(sub.totalLabor);
                    const phaseTotal = parseCurrencyNumber(sub.totalSpent || (phaseMat + phaseLab));
                    const isPhaseActive = hasContract || phaseTotal > 0 || phaseMat > 0 || phaseLab > 0;
                    const isLastSub = subIdx === catSubs.length - 1;

                    return (
                      <div
                        key={sub.id}
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          borderBottom: isLastSub ? 'none' : '1px solid var(--st-line)'
                        }}
                      >
                        {/* Phase Row */}
                        <div
                          onClick={() => togglePhase(sub.id)}
                          className="project-profile-row"
                          style={{
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '5px',
                            padding: isPhaseActive ? '12px 4px' : '10px 4px',
                            cursor: 'pointer'
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', width: '100%' }}>
                            <span style={{
                              fontWeight: isPhaseActive ? 600 : 500,
                              color: isPhaseActive ? 'var(--st-text)' : 'var(--st-muted)',
                              fontSize: 'var(--text-sm)',
                              minWidth: 0,
                              flex: 1,
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap'
                            }}>
                              {sub.phase}
                            </span>

                            <div className="tabular-nums" style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                              {!isPhaseActive && (
                                <span style={{ fontSize: 'var(--text-sm)', color: 'var(--st-muted)' }}>$0</span>
                              )}
                              {allPhasePayments.length > 0 && (
                                <span style={{ fontSize: '0.78rem', color: 'var(--st-muted)', fontWeight: 600 }}>
                                  ({allPhasePayments.length})
                                </span>
                              )}
                              {isPhaseOpen
                                ? <ChevronUp size={15} style={{ color: 'var(--st-gold)' }} />
                                : <ChevronDown size={15} style={{ color: 'var(--st-muted)' }} />}
                            </div>
                          </div>

                          {displayPayee && (
                            <div style={{ display: 'flex', alignItems: 'center' }}>
                              {onSelectSubcontractor ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onSelectSubcontractor(sub);
                                  }}
                                  style={{
                                    background: 'transparent',
                                    border: 'none',
                                    color: 'var(--st-gold)',
                                    padding: '2px 0',
                                    fontSize: 'var(--text-sm)',
                                    fontWeight: 600,
                                    cursor: 'pointer',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '4px',
                                    maxWidth: '100%'
                                  }}
                                  title="Open Contract Balance above"
                                >
                                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textDecoration: 'underline', textDecorationColor: 'var(--st-gold-border)', textUnderlineOffset: '3px' }}>
                                    {displayPayee}
                                  </span>
                                  <span style={{ fontWeight: 700, flexShrink: 0 }}>↗</span>
                                </button>
                              ) : (
                                <span style={{ fontSize: 'var(--text-sm)', fontWeight: 600, color: 'var(--st-gold)' }}>
                                  {displayPayee}
                                </span>
                              )}
                            </div>
                          )}

                          {isPhaseActive && <PhaseMetricGroup sub={sub} />}
                        </div>

                        {/* Phase Expenses List */}
                        {isPhaseOpen && (
                          <div style={{
                            borderTop: '1px solid var(--st-line-subtle)',
                            padding: '10px 4px 12px 12px',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '6px'
                          }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                              <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--st-gold)' }}>
                                Phase expenses ({allPhasePayments.length})
                              </span>
                              {onViewPhasePhotos && hasPhysicalSitePhotos(sub.category) && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onViewPhasePhotos({ category: sub.category, phase: sub.phase });
                                  }}
                                  style={{
                                    background: 'var(--st-panel)',
                                    border: '1px solid var(--st-gold-border)',
                                    color: 'var(--st-gold)',
                                    borderRadius: '999px',
                                    padding: '4px 10px',
                                    fontSize: '0.76rem',
                                    fontWeight: 600,
                                    cursor: 'pointer',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '4px'
                                  }}
                                >
                                  <Camera size={12} />
                                  <span>Photos</span>
                                </button>
                              )}
                            </div>

                            {allPhasePayments.length === 0 ? (
                              <div style={{ fontSize: 'var(--text-sm)', color: 'var(--st-muted)', fontStyle: 'italic', padding: '4px 0' }}>
                                No receipts or checks recorded in this phase yet.
                              </div>
                            ) : (
                              <div style={{ display: 'flex', flexDirection: 'column', maxHeight: '260px', overflowY: 'auto', width: '100%' }}>
                                {allPhasePayments.map((p, idx) => (
                                  <TransactionRowItem
                                    key={`tx_${p.rowNumber || idx}_${p.vendor}`}
                                    payment={p}
                                    onOpenReceiptPdf={onOpenReceiptPdf}
                                    isLast={idx === allPhasePayments.length - 1}
                                  />
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
