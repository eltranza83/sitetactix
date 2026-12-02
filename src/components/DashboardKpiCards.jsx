import React from 'react';
import { Wallet } from 'lucide-react';
import { formatMoney } from '../services/money.js';

const safeFormat = (val) => formatMoney(val, { cents: 'auto' });

export default function DashboardKpiCards({ projectInfo = {} }) {
  const gross = Number(projectInfo?.budgetGross) || 0;
  const build = Number(projectInfo?.budgetBuild) || 0;
  const spent = Number(projectInfo?.totalSpent) || 0;
  const owed = Number(projectInfo?.stillOwed) || 0;
  const remaining = Number(projectInfo?.budgetRemaining) || 0;
  const afterSubs = Number(projectInfo?.budgetAfterSubs) || 0;

  const pctRaw = gross > 0 ? (spent / gross) * 100 : 0;
  const pctClamped = Math.max(0, Math.min(100, pctRaw));
  const pctLabel = gross > 0 ? `${Math.round(pctRaw)}% of gross` : 'No gross budget';
  const isOverBudget = gross > 0 && spent > gross;

  return (
    <div className="budget-hero-card">
      <div className="budget-strip-grid">
        <div className="budget-strip-cell">
          <span className="budget-hero-metric-label" style={{ color: 'var(--st-gold)' }}>Spent</span>
          <span className="budget-strip-val" style={{ color: isOverBudget ? 'var(--st-red)' : 'var(--st-text)' }}>
            {safeFormat(spent)}
          </span>
          <span className="budget-hero-metric-sub" style={{ color: isOverBudget ? 'var(--st-red)' : 'var(--st-muted)' }}>
            {pctLabel}
          </span>
        </div>

        <div className="budget-strip-cell">
          <span className="budget-hero-metric-label">Gross budget</span>
          <span className="budget-strip-val">{safeFormat(gross)}</span>
          <span className="budget-hero-metric-sub">Build: {safeFormat(build)}</span>
        </div>

        <div className="budget-strip-cell">
          <span className="budget-hero-metric-label" style={{ color: 'var(--st-gold)' }}>Owed to subs</span>
          <span className="budget-strip-val" style={{ color: 'var(--st-gold)' }}>{safeFormat(owed)}</span>
          <span className="budget-hero-metric-sub">Contract balance</span>
        </div>

        <div className="budget-strip-cell">
          <span className="budget-hero-metric-label" style={{ color: 'var(--st-green)', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
            <Wallet size={12} style={{ flexShrink: 0 }} /> Budget left
          </span>
          <span className="budget-strip-val" style={{ color: remaining < 0 ? 'var(--st-red)' : 'var(--st-green)' }}>
            {safeFormat(remaining)}
          </span>
          <span className="budget-hero-metric-sub">After subs: {safeFormat(afterSubs)}</span>
        </div>
      </div>

      {/* Subtle 3px bottom progress hairline */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          height: '3px',
          backgroundColor: 'var(--st-ring-track)'
        }}
      >
        <div
          style={{
            width: `${pctClamped}%`,
            height: '100%',
            backgroundColor: isOverBudget ? 'var(--st-red)' : 'var(--st-gold)',
            transition: 'width 400ms var(--ease-out)'
          }}
        />
      </div>
    </div>
  );
}
